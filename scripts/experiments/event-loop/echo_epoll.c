/*
 * A small but correct event loop: a TCP echo server on epoll.
 * This is the "Build it yourself" code of the event-loop topic.
 *
 *   gcc -O2 -o echo_epoll echo_epoll.c
 *   ./echo_epoll 9000            # one loop, level-triggered
 *   ./echo_epoll 9000 -e         # edge-triggered (must drain until EAGAIN)
 *   ./echo_epoll 9000 -w 4       # 4 processes, one loop each, SO_REUSEPORT
 *   ./echo_epoll 9000 -s 50      # handlers "work" 50 ms (blocks the loop, on purpose)
 */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define MAX_EVENTS 128
#define BUF 16384

struct conn {               /* per-connection state lives in user space, not on a thread stack */
  int fd;
  char *out;                /* bytes we owe the client but the socket would not take yet. */
  size_t out_len;           /* Allocated only when a write is partial: idle connections cost ~32 bytes */
  int want_out;             /* is EPOLLOUT armed? Only change the interest list when this flips */
};

static int edge = 0, sleep_ms = 0;

static void die(const char *m) { perror(m); exit(1); }


static int listen_on(int port, int reuseport) {
  int fd = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK, 0), one = 1;
  setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  if (reuseport) setsockopt(fd, SOL_SOCKET, SO_REUSEPORT, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(INADDR_ANY)};
  if (bind(fd, (struct sockaddr *)&a, sizeof a) < 0) die("bind");
  if (listen(fd, 4096) < 0) die("listen");
  return fd;
}

static char rbuf[BUF];      /* one read buffer shared by every connection on this loop */

static void close_conn(int ep, struct conn *c) {
  epoll_ctl(ep, EPOLL_CTL_DEL, c->fd, NULL);   /* close() would also remove it */
  close(c->fd);
  free(c->out);
  free(c);
}

/* Try to send what we owe. Returns 0 when everything went out. */
static int flush_out(int ep, struct conn *c) {
  while (c->out_len > 0) {
    ssize_t n = write(c->fd, c->out, c->out_len);
    if (n > 0) { memmove(c->out, c->out + n, c->out_len - n); c->out_len -= n; continue; }
    if (n < 0 && errno == EAGAIN) {          /* socket send buffer full: wait for EPOLLOUT */
      if (!c->want_out) {
        struct epoll_event ev = {.events = EPOLLIN | EPOLLOUT | (edge ? EPOLLET : 0), .data.ptr = c};
        epoll_ctl(ep, EPOLL_CTL_MOD, c->fd, &ev);
        c->want_out = 1;
      }
      return 1;
    }
    return -1;
  }
  free(c->out); c->out = NULL;
  if (c->want_out) {                         /* all sent: stop asking for EPOLLOUT, or level-triggered mode spins */
    struct epoll_event ev = {.events = EPOLLIN | (edge ? EPOLLET : 0), .data.ptr = c};
    epoll_ctl(ep, EPOLL_CTL_MOD, c->fd, &ev);
    c->want_out = 0;
  }
  return 0;
}

static void on_readable(int ep, struct conn *c) {
  for (;;) {
    if (c->out_len > 0) return;              /* backpressure: client is not reading, stop reading from it */
    ssize_t n = read(c->fd, rbuf, BUF);
    if (n > 0) {
      if (sleep_ms) { struct timespec t = {0, sleep_ms * 1000000L}; nanosleep(&t, NULL); }
      ssize_t w = write(c->fd, rbuf, n);       /* the common case: the reply goes out at once */
      if (w < 0 && errno != EAGAIN) { close_conn(ep, c); return; }
      if (w < n) {                             /* partial write: keep the rest, wait for EPOLLOUT */
        if (w < 0) w = 0;
        c->out = malloc(BUF);
        memcpy(c->out, rbuf + w, n - w);
        c->out_len = n - w;
        if (flush_out(ep, c) < 0) { close_conn(ep, c); return; }
        return;
      }
      if (!edge) return;                     /* level-triggered: epoll will tell us again if more is left */
      continue;                              /* edge-triggered: we must drain until EAGAIN */
    }
    if (n == 0) { close_conn(ep, c); return; }            /* peer closed */
    if (errno == EAGAIN || errno == EINTR) return;
    close_conn(ep, c); return;
  }
}

static void run_loop(int lfd) {
  int ep = epoll_create1(EPOLL_CLOEXEC);                 /* 1. create the interest list */
  if (ep < 0) die("epoll_create1");
  struct epoll_event ev = {.events = EPOLLIN, .data.ptr = NULL};   /* NULL marks the listening socket */
  epoll_ctl(ep, EPOLL_CTL_ADD, lfd, &ev);                 /* 2. watch the listening socket */

  struct epoll_event events[MAX_EVENTS];
  for (;;) {                                             /* 3. the loop */
    int n = epoll_wait(ep, events, MAX_EVENTS, -1);      /*    sleep until something is ready */
    if (n < 0) { if (errno == EINTR) continue; die("epoll_wait"); }
    for (int i = 0; i < n; i++) {
      struct conn *c = events[i].data.ptr;
      if (c == NULL) {                                   /* new connections: accept all that are queued */
        int cfd;
        while ((cfd = accept4(lfd, NULL, NULL, SOCK_NONBLOCK | SOCK_CLOEXEC)) >= 0) {
          int one = 1;
          setsockopt(cfd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
          struct conn *nc = calloc(1, sizeof *nc);
          nc->fd = cfd;
          struct epoll_event cev = {.events = EPOLLIN | (edge ? EPOLLET : 0), .data.ptr = nc};
          epoll_ctl(ep, EPOLL_CTL_ADD, cfd, &cev);        /*    watch the new client */
        }
        continue;
      }
      if (events[i].events & (EPOLLERR | EPOLLHUP)) { close_conn(ep, c); continue; }
      if (events[i].events & EPOLLOUT) { if (flush_out(ep, c) < 0) { close_conn(ep, c); continue; } }
      /* edge-triggered: after the backlog went out, read again, epoll will not repeat the EPOLLIN edge */
      if ((events[i].events & EPOLLIN) || (edge && (events[i].events & EPOLLOUT))) on_readable(ep, c);
    }
  }
}

int main(int argc, char **argv) {
  if (argc < 2) { fprintf(stderr, "usage: %s port [-e] [-w workers] [-s sleep_ms]\n", argv[0]); return 1; }
  int port = atoi(argv[1]), workers = 1;
  for (int i = 2; i < argc; i++) {
    if (!strcmp(argv[i], "-e")) edge = 1;
    else if (!strcmp(argv[i], "-w")) workers = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-s")) sleep_ms = atoi(argv[++i]);
  }
  if (workers == 1) run_loop(listen_on(port, 0));
  for (int w = 0; w < workers; w++)                      /* one loop per core, like Nginx workers */
    if (fork() == 0) run_loop(listen_on(port, 1));       /* each has its own socket: the kernel spreads connections */
  while (wait(NULL) > 0) {}
  return 0;
}
