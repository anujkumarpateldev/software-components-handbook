/* What does a system call cost, and what does io_uring save by batching or by not calling at all?
 * 4 KB reads at random offsets from a 100 MB file that is already in the page cache (so no disk time).
 *   gcc -O2 -o batch batch.c -luring && ./batch /tmp/f100m 1000000
 * Modes: pread (one syscall per read), uring QD1 (one io_uring_enter per read), uring batch 32,
 *        uring batch 32 with registered file and buffers, SQPOLL (kernel thread polls the SQ, no enter calls),
 *        and NOP versions that measure pure overhead. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <liburing.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/uio.h>
#include <time.h>
#include <unistd.h>

#define BS 4096
#define BATCH 32
static int fd; static long nops; static off_t fsize; static char *bufs;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static off_t roff(unsigned *s) { *s = *s * 1103515245 + 12345; return ((off_t)(*s % (fsize / BS))) * BS; }

static void report(const char *name, double t, long enters) {
  printf("%-34s %8.0f ns/op  %10.0f ops/s  %6.3f syscalls/op\n", name, t * 1e9 / nops, nops / t, enters / (double)nops);
}

static void run_pread(void) {
  unsigned s = 1; double t0 = now();
  for (long i = 0; i < nops; i++) if (pread(fd, bufs, BS, roff(&s)) != BS) abort();
  report("pread, 1 syscall per read", now() - t0, nops);
}

static void run_uring(int batch, int fixed, int nop, int sqpoll) {
  struct io_uring ring; struct io_uring_params p; memset(&p, 0, sizeof p);
  if (sqpoll) { p.flags = IORING_SETUP_SQPOLL | IORING_SETUP_SQ_AFF; p.sq_thread_cpu = 2; p.sq_thread_idle = 2000; }  /* poller on its own core */
  if (io_uring_queue_init_params(256, &ring, &p) < 0) { perror("init"); exit(1); }
  int f = fd;
  if (fixed) {
    io_uring_register_files(&ring, &fd, 1); f = 0;
    struct iovec iov[BATCH]; for (int i = 0; i < BATCH; i++) iov[i] = (struct iovec){bufs + i * BS, BS};
    io_uring_register_buffers(&ring, iov, BATCH);
  }
  unsigned s = 1; long enters = 0, done = 0; double t0 = now();
  while (done < nops) {
    int n = batch;
    for (int i = 0; i < n; i++) {
      struct io_uring_sqe *sqe = io_uring_get_sqe(&ring);
      if (nop) io_uring_prep_nop(sqe);
      else if (fixed) { io_uring_prep_read_fixed(sqe, f, bufs + i * BS, BS, roff(&s), i); sqe->flags |= IOSQE_FIXED_FILE; }
      else io_uring_prep_read(sqe, f, bufs + i * BS, BS, roff(&s));
    }
    if (sqpoll) {
      io_uring_submit(&ring);                     /* only enters the kernel if the SQ thread went to sleep */
      unsigned got = 0;
      while (got < (unsigned)n) {                  /* spin on the CQ: completions appear without a syscall */
        struct io_uring_cqe *cqes[BATCH];
        unsigned k = io_uring_peek_batch_cqe(&ring, cqes, BATCH);
        for (unsigned j = 0; j < k; j++) if (!nop && cqes[j]->res != BS) abort();
        io_uring_cq_advance(&ring, k); got += k;
      }
    } else {
      io_uring_submit_and_wait(&ring, n); enters++;   /* submit n and wait for n: one syscall */
      struct io_uring_cqe *cqes[BATCH];
      unsigned k = io_uring_peek_batch_cqe(&ring, cqes, BATCH);
      for (unsigned j = 0; j < k; j++) if (!nop && cqes[j]->res != BS) abort();
      io_uring_cq_advance(&ring, k);
    }
    done += n;
  }
  double t = now() - t0;
  char name[64];
  snprintf(name, sizeof name, "%s%s, batch %d%s", nop ? "uring NOP" : "uring read", sqpoll ? " SQPOLL" : "", batch, fixed ? ", fixed" : "");
  report(name, t, enters);   /* SQPOLL: 0, the kernel thread picks up SQEs on its own */
  io_uring_queue_exit(&ring);
}

int main(int argc, char **argv) {
  fd = open(argv[1], O_RDONLY); fsize = lseek(fd, 0, SEEK_END);
  nops = argc > 2 ? atol(argv[2]) : 1000000;
  bufs = aligned_alloc(BS, BATCH * BS);
  setvbuf(stdout, NULL, _IOLBF, 0);
  for (off_t o = 0; o < fsize; o += BS) if (pread(fd, bufs, BS, o) < 0) return 1;   /* warm the page cache */
  run_pread();
  run_uring(1, 0, 0, 0);
  run_uring(BATCH, 0, 0, 0);
  run_uring(BATCH, 1, 0, 0);
  run_uring(BATCH, 1, 0, 1);
  run_uring(1, 0, 1, 0);
  run_uring(BATCH, 0, 1, 0);
  return 0;
}
