/* Cost of a context switch: two threads (or two processes) ping-pong one byte over a pair of pipes.
 * Each round trip = 2 switches. Run pinned to one CPU (pure switch) and to two CPUs (cross-core wakeup).
 *   gcc -O2 -o ctxswitch ctxswitch.c -lpthread && ./ctxswitch
 */
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#define N 200000
static int a[2], b[2];
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static void pin(int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); sched_setaffinity(0, sizeof s, &s); }
static void echo_loop(void) { char c; for (int i = 0; i < N; i++) { if (read(a[0], &c, 1) != 1) exit(1); if (write(b[1], &c, 1) != 1) exit(1); } }
static int peer_cpu;
static void *peer(void *x) { pin(peer_cpu); echo_loop(); return x; }
static double run(int process, int cpu1, int cpu2) {
  pipe(a); pipe(b); peer_cpu = cpu2; pthread_t t; pid_t p = 0;
  if (process) { p = fork(); if (p == 0) { pin(cpu2); echo_loop(); _exit(0); } }
  else pthread_create(&t, NULL, peer, NULL);
  pin(cpu1); char c = 'x';
  double t0 = now();
  for (int i = 0; i < N; i++) { write(a[1], &c, 1); read(b[0], &c, 1); }
  double ns = (now() - t0) / N;
  if (process) waitpid(p, NULL, 0); else pthread_join(t, NULL);
  close(a[0]); close(a[1]); close(b[0]); close(b[1]);
  return ns;
}
int main(void) {
  /* baseline: write+read on a pipe in one thread, no switch */
  if (pipe(a)) return 1; char c = 'x'; pin(1); double t0 = now();
  for (int i = 0; i < N; i++) { write(a[1], &c, 1); read(a[0], &c, 1); }
  double base = (now() - t0) / N; close(a[0]); close(a[1]);
  printf("no switch (write+read same thread):   %6.0f ns per round\n", base);
  double t1 = run(0, 1, 1), p1 = run(1, 1, 1), t2 = run(0, 1, 2), p2 = run(1, 1, 2);
  printf("threads,   same CPU:   %6.0f ns per round trip -> %4.0f ns per switch (minus pipe work)\n", t1, (t1 - 2 * base) / 2);
  printf("processes, same CPU:   %6.0f ns per round trip -> %4.0f ns per switch\n", p1, (p1 - 2 * base) / 2);
  printf("threads,   two CPUs:   %6.0f ns per round trip (cross-core wakeup)\n", t2);
  printf("processes, two CPUs:   %6.0f ns per round trip\n", p2);
  return 0;
}
