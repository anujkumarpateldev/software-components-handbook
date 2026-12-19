/* What does this kernel's io_uring support? Prints feature flags and every supported opcode.
 *   gcc -O2 -o probe probe.c -luring && ./probe */
#include <liburing.h>
#include <stdio.h>
#include <string.h>
#include "opnames.h"

int main(void) {
  struct io_uring ring;
  struct io_uring_params p;
  memset(&p, 0, sizeof p);
  int r = io_uring_queue_init_params(8, &ring, &p);
  if (r < 0) { fprintf(stderr, "io_uring_queue_init: %s (disabled by sysctl or seccomp?)\n", strerror(-r)); return 1; }
  printf("sq_entries=%u cq_entries=%u features=0x%x\n", p.sq_entries, p.cq_entries, p.features);
  struct { unsigned f; const char *n; } feats[] = {
    {IORING_FEAT_SINGLE_MMAP, "SINGLE_MMAP"}, {IORING_FEAT_NODROP, "NODROP"}, {IORING_FEAT_SUBMIT_STABLE, "SUBMIT_STABLE"},
    {IORING_FEAT_RW_CUR_POS, "RW_CUR_POS"}, {IORING_FEAT_CUR_PERSONALITY, "CUR_PERSONALITY"}, {IORING_FEAT_FAST_POLL, "FAST_POLL"},
    {IORING_FEAT_POLL_32BITS, "POLL_32BITS"}, {IORING_FEAT_SQPOLL_NONFIXED, "SQPOLL_NONFIXED"}, {IORING_FEAT_EXT_ARG, "EXT_ARG"},
    {IORING_FEAT_NATIVE_WORKERS, "NATIVE_WORKERS"}, {IORING_FEAT_RSRC_TAGS, "RSRC_TAGS"}, {IORING_FEAT_CQE_SKIP, "CQE_SKIP"},
    {IORING_FEAT_LINKED_FILE, "LINKED_FILE"}, {IORING_FEAT_REG_REG_RING, "REG_REG_RING"}, {IORING_FEAT_RECVSEND_BUNDLE, "RECVSEND_BUNDLE"},
    {IORING_FEAT_MIN_TIMEOUT, "MIN_TIMEOUT"},
  };
  printf("features:");
  for (unsigned i = 0; i < sizeof feats / sizeof feats[0]; i++) if (p.features & feats[i].f) printf(" %s", feats[i].n);
  printf("\n");
  struct io_uring_probe *pr = io_uring_get_probe_ring(&ring);
  int n = 0;
  printf("opcodes:");
  for (int op = 0; op < pr->last_op + 1; op++)
    if (io_uring_opcode_supported(pr, op)) { printf(" %s", (op < (int)(sizeof opnames / sizeof *opnames) ? opnames[op] : "?")); n++; }
  printf("\n%d of %d opcodes supported (last_op %d)\n", n, IORING_OP_LAST, pr->last_op);
  io_uring_free_probe(pr);
  io_uring_queue_exit(&ring);
  return 0;
}
