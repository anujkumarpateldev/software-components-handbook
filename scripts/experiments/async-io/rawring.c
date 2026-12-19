/*
 * io_uring with no library: the three system calls and the shared rings, by hand.
 * Reads a file 4 KB at a time with up to 8 reads in flight.
 *   gcc -O2 -o rawring rawring.c && ./rawring /etc/services
 */
#include <fcntl.h>
#include <linux/io_uring.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <unistd.h>

#define QD 8
#define BS 4096

/* 1. The only three io_uring system calls. glibc has no wrappers, liburing wraps them. */
static int io_uring_setup(unsigned entries, struct io_uring_params *p) { return syscall(__NR_io_uring_setup, entries, p); }
static int io_uring_enter(int fd, unsigned to_submit, unsigned min_complete, unsigned flags) {
  return syscall(__NR_io_uring_enter, fd, to_submit, min_complete, flags, NULL, 0);
}
/* (io_uring_register is the third: fixed files, fixed buffers, buffer rings. Not needed here.) */

/* Pointers into the shared memory. The kernel and we both read and write these. */
static unsigned *sq_head, *sq_tail, *sq_mask, *sq_array, *cq_head, *cq_tail, *cq_mask;
static struct io_uring_sqe *sqes;
static struct io_uring_cqe *cqes;

int main(int argc, char **argv) {
  struct io_uring_params p;
  memset(&p, 0, sizeof p);
  int ring = io_uring_setup(QD, &p);                     /* kernel allocates the rings, returns an fd */
  if (ring < 0) { perror("io_uring_setup"); return 1; }

  /* 2. Map the rings into our address space. Offsets come back in p.sq_off / p.cq_off. */
  size_t sq_sz = p.sq_off.array + p.sq_entries * sizeof(unsigned);
  size_t cq_sz = p.cq_off.cqes + p.cq_entries * sizeof(struct io_uring_cqe);
  if (p.features & IORING_FEAT_SINGLE_MMAP) sq_sz = cq_sz = sq_sz > cq_sz ? sq_sz : cq_sz;
  char *sq = mmap(0, sq_sz, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_POPULATE, ring, IORING_OFF_SQ_RING);
  char *cq = (p.features & IORING_FEAT_SINGLE_MMAP) ? sq
           : mmap(0, cq_sz, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_POPULATE, ring, IORING_OFF_CQ_RING);
  sqes = mmap(0, p.sq_entries * sizeof *sqes, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_POPULATE, ring, IORING_OFF_SQES);
  sq_head = (unsigned *)(sq + p.sq_off.head); sq_tail = (unsigned *)(sq + p.sq_off.tail);
  sq_mask = (unsigned *)(sq + p.sq_off.ring_mask); sq_array = (unsigned *)(sq + p.sq_off.array);
  cq_head = (unsigned *)(cq + p.cq_off.head); cq_tail = (unsigned *)(cq + p.cq_off.tail);
  cq_mask = (unsigned *)(cq + p.cq_off.ring_mask); cqes = (struct io_uring_cqe *)(cq + p.cq_off.cqes);
  printf("ring fd %d: %u SQ entries, %u CQ entries, features 0x%x\n", ring, p.sq_entries, p.cq_entries, p.features);

  int fd = open(argc > 1 ? argv[1] : "/etc/services", O_RDONLY);
  char *bufs = aligned_alloc(BS, QD * BS);
  off_t off = 0; long total = 0; int inflight = 0, eof = 0, enters = 0;

  while (!eof || inflight) {
    /* 3. Producer side of the SQ: fill SQEs, then publish them by moving the tail (release). */
    unsigned tail = *sq_tail, queued = 0;
    while (!eof && inflight < QD) {
      unsigned idx = tail & *sq_mask;
      struct io_uring_sqe *sqe = &sqes[idx];
      memset(sqe, 0, sizeof *sqe);
      sqe->opcode = IORING_OP_READ;
      sqe->fd = fd;
      sqe->addr = (unsigned long)(bufs + idx * BS);
      sqe->len = BS;
      sqe->off = off;
      sqe->user_data = off;                              /* comes back in the CQE: our way to match them */
      sq_array[idx] = idx;
      tail++; queued++; inflight++; off += BS;
    }
    atomic_store_explicit((_Atomic unsigned *)sq_tail, tail, memory_order_release);

    /* 4. One system call: submit everything queued AND wait for at least one completion. */
    if (io_uring_enter(ring, queued, 1, IORING_ENTER_GETEVENTS) < 0) { perror("io_uring_enter"); return 1; }
    enters++;

    /* 5. Consumer side of the CQ: read until head == tail (acquire), then move the head. */
    unsigned head = *cq_head;
    while (head != atomic_load_explicit((_Atomic unsigned *)cq_tail, memory_order_acquire)) {
      struct io_uring_cqe *cqe = &cqes[head & *cq_mask];
      if (cqe->res <= 0) eof = 1; else total += cqe->res;   /* res = bytes read, or -errno */
      head++; inflight--;
    }
    atomic_store_explicit((_Atomic unsigned *)cq_head, head, memory_order_release);
  }
  printf("read %ld bytes with %d io_uring_enter calls\n", total, enters);
  return 0;
}
