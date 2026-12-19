/* Memory cost of N idle threads (blocked on a barrier... then a pipe read): process RSS, virtual size,
 * and kernel memory (KernelStack, PageTables, Slab from /proc/meminfo) before and after.
 *   gcc -O2 -o threadmem threadmem.c -lpthread && ./threadmem 10000 [stack_kb]
 */
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
static int fds[2];
static void *idle(void *x) { char c; if (read(fds[0], &c, 1) < 0) perror("read"); return x; }
static long meminfo(const char *k) {
  FILE *f = fopen("/proc/meminfo", "r"); char line[256]; long v = -1;
  while (fgets(line, sizeof line, f)) if (!strncmp(line, k, strlen(k))) { sscanf(line + strlen(k) + 1, "%ld", &v); break; }
  fclose(f); return v;
}
static void status(long *rss, long *vsz) {
  FILE *f = fopen("/proc/self/status", "r"); char line[256];
  while (fgets(line, sizeof line, f)) { if (!strncmp(line, "VmRSS:", 6)) sscanf(line + 6, "%ld", rss); if (!strncmp(line, "VmSize:", 7)) sscanf(line + 7, "%ld", vsz); }
  fclose(f);
}
int main(int argc, char **argv) {
  int n = argc > 1 ? atoi(argv[1]) : 10000; long stack_kb = argc > 2 ? atol(argv[2]) : 0;
  if (pipe(fds)) return 1;
  long r0, v0, r1, v1; status(&r0, &v0);
  long ks0 = meminfo("KernelStack"), pt0 = meminfo("PageTables"), sl0 = meminfo("Slab");
  pthread_attr_t at; pthread_attr_init(&at); if (stack_kb) pthread_attr_setstacksize(&at, stack_kb * 1024);
  pthread_t *t = malloc(sizeof(pthread_t) * n); int made = 0;
  for (; made < n; made++) if (pthread_create(&t[made], &at, idle, NULL)) { perror("pthread_create"); break; }
  sleep(1); status(&r1, &v1);
  long ks1 = meminfo("KernelStack"), pt1 = meminfo("PageTables"), sl1 = meminfo("Slab");
  printf("threads %d (stack %s)\n", made, stack_kb ? argv[2] : "default 8 MB");
  printf("  process RSS   +%7ld KB  = %5.1f KB per thread\n", r1 - r0, (double)(r1 - r0) / made);
  printf("  virtual size  +%7ld MB  = %5.1f MB per thread\n", (v1 - v0) / 1024, (double)(v1 - v0) / 1024 / made);
  printf("  KernelStack   +%7ld KB  = %5.1f KB per thread\n", ks1 - ks0, (double)(ks1 - ks0) / made);
  printf("  PageTables    +%7ld KB  = %5.1f KB per thread\n", pt1 - pt0, (double)(pt1 - pt0) / made);
  printf("  Slab          +%7ld KB  = %5.1f KB per thread\n", sl1 - sl0, (double)(sl1 - sl0) / made);
  printf("  total         about %.1f KB per idle thread\n", (double)((r1 - r0) + (ks1 - ks0) + (pt1 - pt0) + (sl1 - sl0)) / made);
  return 0;
}
