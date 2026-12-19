/* What does it cost to start a unit of concurrency? fork+exit+wait, vfork, posix_spawn of /bin/true,
 * pthread_create+join, with a small (4 MB RSS) and a large (1 GB touched) parent.
 *   gcc -O2 -o spawn spawn.c -lpthread && ./spawn
 */
#define _GNU_SOURCE
#include <pthread.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
extern char **environ;
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static void *noop(void *a) { return a; }
static void bench(const char *label, int n) {
  double t0 = now();
  for (int i = 0; i < n; i++) { pid_t p = fork(); if (p == 0) _exit(0); waitpid(p, NULL, 0); }
  double fork_ns = (now() - t0) / n;
  t0 = now();
  for (int i = 0; i < n; i++) { pid_t p = vfork(); if (p == 0) _exit(0); waitpid(p, NULL, 0); }
  double vfork_ns = (now() - t0) / n;
  t0 = now();
  for (int i = 0; i < n; i++) { pid_t p; char *argv[] = {"/bin/true", NULL}; posix_spawn(&p, "/bin/true", NULL, NULL, argv, environ); waitpid(p, NULL, 0); }
  double spawn_ns = (now() - t0) / n;
  t0 = now();
  for (int i = 0; i < n * 10; i++) { pthread_t t; pthread_create(&t, NULL, noop, NULL); pthread_join(t, NULL); }
  double thr_ns = (now() - t0) / (n * 10);
  printf("%-22s fork+exit %8.1f us   vfork+exit %6.1f us   posix_spawn(/bin/true) %7.1f us   pthread_create+join %5.1f us\n",
         label, fork_ns / 1e3, vfork_ns / 1e3, spawn_ns / 1e3, thr_ns / 1e3);
}
int main(void) {
  setvbuf(stdout, NULL, _IOLBF, 0);
  bench("parent RSS ~2 MB", 2000);
  size_t sz = 1UL << 30; char *m = mmap(NULL, sz, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  memset(m, 1, sz);
  bench("parent RSS ~1 GB", 300);
  return 0;
}
