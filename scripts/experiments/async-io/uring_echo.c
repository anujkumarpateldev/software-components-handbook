/*
 * A TCP echo server on io_uring, written the modern way (Linux 6.0+):
 *   - multishot accept: one SQE keeps producing a CQE for every new connection
 *   - multishot recv with a provided buffer ring: one SQE per connection keeps producing CQEs;
 *     the kernel picks a buffer from a ring we share with it, so idle connections hold no buffer
 *   - send from that buffer, then give the buffer back to the ring
 *   - SINGLE_ISSUER + DEFER_TASKRUN: completions are processed when we wait, in our thread
 * Compare with ../event-loop/echo_epoll.c, using the same ../event-loop/loadgen.
 *
 *   gcc -O2 -o uring_echo uring_echo.c -luring && ./uring_echo 9000
 */
#include <errno.h>
#include <liburing.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define NBUFS 2048          /* buffers in the provided-buffer ring, shared by all connections */
#define BUFSZ 16384
#define SENDQ 64            /* received buffers waiting to be echoed, per connection */
#define BGID 1

enum { ACCEPT = 1, RECV = 2, SEND = 3 };
/* user_data carries what the completion is about: type in the top byte, fd and buffer id below */
static unsigned long long ud(int type, int fd, int bid) { return ((unsigned long long)type << 56) | ((unsigned long long)bid << 32) | (unsigned)fd; }

static struct io_uring ring;
static struct io_uring_buf_ring *br;
static char *bufbase;

/* Sends on one socket must go out in order, and io_uring does not order independent SQEs.
 * So each connection keeps at most one send in flight and queues the rest. Allocated on first data. */
struct conn { int sending, qh, qt; struct { int bid, len; } q[SENDQ]; };
static struct conn *conns[65536];

static void send_next(int fd) {
  struct conn *c = conns[fd];
  if (c->sending || c->qh == c->qt) return;
  int bid = c->q[c->qh % SENDQ].bid, len = c->q[c->qh % SENDQ].len;
  c->qh++; c->sending = 1;
  struct io_uring_sqe *sqe = io_uring_get_sqe(&ring);
  io_uring_prep_send(sqe, fd, bufbase + (size_t)bid * BUFSZ, len, MSG_NOSIGNAL | MSG_WAITALL);  /* WAITALL: no short sends */
  io_uring_sqe_set_data64(sqe, ud(SEND, fd, bid));
}

static void add_recv(int fd) {
  struct io_uring_sqe *sqe = io_uring_get_sqe(&ring);
  io_uring_prep_recv_multishot(sqe, fd, NULL, 0, 0);
  sqe->flags |= IOSQE_BUFFER_SELECT;           /* "pick a buffer from group BGID when data arrives" */
  sqe->buf_group = BGID;
  io_uring_sqe_set_data64(sqe, ud(RECV, fd, 0));
}

static void recycle(int bid) {                  /* give a buffer back to the kernel */
  io_uring_buf_ring_add(br, bufbase + (size_t)bid * BUFSZ, BUFSZ, bid, io_uring_buf_ring_mask(NBUFS), 0);
  io_uring_buf_ring_advance(br, 1);
}

int main(int argc, char **argv) {
  int port = argc > 1 ? atoi(argv[1]) : 9000;

  struct io_uring_params p;
  memset(&p, 0, sizeof p);
  p.flags = IORING_SETUP_SINGLE_ISSUER | IORING_SETUP_DEFER_TASKRUN | IORING_SETUP_CQSIZE;
  p.cq_entries = 16384;
  if (io_uring_queue_init_params(4096, &ring, &p) < 0) { perror("io_uring_queue_init"); return 1; }

  int ret;
  br = io_uring_setup_buf_ring(&ring, NBUFS, BGID, 0, &ret);    /* io_uring_register(IORING_REGISTER_PBUF_RING) */
  bufbase = aligned_alloc(4096, (size_t)NBUFS * BUFSZ);
  for (int i = 0; i < NBUFS; i++) io_uring_buf_ring_add(br, bufbase + (size_t)i * BUFSZ, BUFSZ, i, io_uring_buf_ring_mask(NBUFS), i);
  io_uring_buf_ring_advance(br, NBUFS);

  int lfd = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(INADDR_ANY)};
  if (bind(lfd, (struct sockaddr *)&a, sizeof a) < 0) { perror("bind"); return 1; }
  listen(lfd, 4096);

  struct io_uring_sqe *sqe = io_uring_get_sqe(&ring);
  io_uring_prep_multishot_accept(sqe, lfd, NULL, NULL, 0);
  io_uring_sqe_set_data64(sqe, ud(ACCEPT, lfd, 0));

  for (;;) {
    io_uring_submit_and_wait(&ring, 1);              /* the only system call in the loop */
    struct io_uring_cqe *cqe;
    unsigned head, seen = 0;
    io_uring_for_each_cqe(&ring, head, cqe) {
      seen++;
      unsigned long long d = cqe->user_data;
      int type = d >> 56, fd = (int)(d & 0xffffffff), bid = (d >> 32) & 0xffffff;
      if (type == ACCEPT) {
        if (cqe->res >= 0) {
          setsockopt(cqe->res, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
          add_recv(cqe->res);
        }
        if (!(cqe->flags & IORING_CQE_F_MORE)) {           /* multishot ended (rare): re-arm */
          sqe = io_uring_get_sqe(&ring);
          io_uring_prep_multishot_accept(sqe, lfd, NULL, NULL, 0);
          io_uring_sqe_set_data64(sqe, ud(ACCEPT, lfd, 0));
        }
      } else if (type == RECV) {
        if (cqe->res <= 0) {                                /* 0 = peer closed, <0 = error (ENOBUFS: ring empty) */
          if (cqe->res == -ENOBUFS) add_recv(fd);
          else if (!conns[fd] || !conns[fd]->sending) { close(fd); free(conns[fd]); conns[fd] = NULL; }
          else conns[fd]->sending = -1;                     /* close after the send in flight completes */
          continue;
        }
        int b = cqe->flags >> IORING_CQE_BUFFER_SHIFT;      /* which buffer the kernel filled */
        if (!conns[fd]) conns[fd] = calloc(1, sizeof(struct conn));
        struct conn *c = conns[fd];
        if (c->qt - c->qh == SENDQ) { recycle(b); continue; } /* client not reading: drop (real code: stop recv) */
        c->q[c->qt % SENDQ].bid = b; c->q[c->qt % SENDQ].len = cqe->res; c->qt++;
        send_next(fd);
        if (!(cqe->flags & IORING_CQE_F_MORE)) add_recv(fd); /* multishot stopped: arm it again */
      } else if (type == SEND) {
        recycle(bid);                                       /* echo is out (or failed): buffer is free again */
        struct conn *c = conns[fd];
        int closing = c->sending == -1;
        c->sending = 0;
        if (closing || cqe->res < 0) { close(fd); free(c); conns[fd] = NULL; continue; }
        send_next(fd);
      }
    }
    io_uring_cq_advance(&ring, seen);
  }
}
