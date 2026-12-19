/* A fixed thread pool with a bounded queue (mutex + two condition variables): the model behind
 * Java's ThreadPoolExecutor, Tomcat's connector pool and most "worker pool" designs.
 * Demo: 10,000 tasks that each wait 100 ms (like a database call). Compare pool sizes:
 *   gcc -O2 -o pool pool.c -lpthread && ./pool 200 && ./pool 2000 && ./pool 10000
 */
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

#define QCAP 1024
typedef struct { void (*fn)(void *); void *arg; } task_t;
static task_t q[QCAP];
static int head, tail, count, shutting_down;
static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t not_empty = PTHREAD_COND_INITIALIZER, not_full = PTHREAD_COND_INITIALIZER;

static void submit(void (*fn)(void *), void *arg) {
  pthread_mutex_lock(&mu);
  while (count == QCAP) pthread_cond_wait(&not_full, &mu);   /* backpressure: the caller waits */
  q[tail] = (task_t){fn, arg}; tail = (tail + 1) % QCAP; count++;
  pthread_cond_signal(&not_empty);                             /* wake one idle worker (a futex wake) */
  pthread_mutex_unlock(&mu);
}

static void *worker(void *x) {
  for (;;) {
    pthread_mutex_lock(&mu);
    while (count == 0 && !shutting_down) pthread_cond_wait(&not_empty, &mu);  /* sleeps in futex_wait */
    if (count == 0 && shutting_down) { pthread_mutex_unlock(&mu); return x; }
    task_t t = q[head]; head = (head + 1) % QCAP; count--;
    pthread_cond_signal(&not_full);
    pthread_mutex_unlock(&mu);
    t.fn(t.arg);                                               /* run outside the lock */
  }
}

static void io_task(void *arg) { (void)arg; usleep(100 * 1000); }  /* 100 ms of "waiting on I/O" */

int main(int argc, char **argv) {
  int nthreads = argc > 1 ? atoi(argv[1]) : 200, ntasks = 10000;
  struct timespec t0, t1; clock_gettime(CLOCK_MONOTONIC, &t0);
  pthread_attr_t at; pthread_attr_init(&at); pthread_attr_setstacksize(&at, 64 * 1024);
  pthread_t *th = malloc(sizeof(pthread_t) * nthreads);
  for (int i = 0; i < nthreads; i++) pthread_create(&th[i], &at, worker, NULL);
  for (int i = 0; i < ntasks; i++) submit(io_task, NULL);
  pthread_mutex_lock(&mu); shutting_down = 1; pthread_cond_broadcast(&not_empty); pthread_mutex_unlock(&mu);
  for (int i = 0; i < nthreads; i++) pthread_join(th[i], NULL);
  clock_gettime(CLOCK_MONOTONIC, &t1);
  double ms = (t1.tv_sec - t0.tv_sec) * 1e3 + (t1.tv_nsec - t0.tv_nsec) / 1e6;
  printf("pool of %5d threads, %d tasks x 100 ms wait: %7.0f ms = %6.0f tasks/s (Little's law limit %d/s)\n",
         nthreads, ntasks, ms, ntasks / ms * 1e3, nthreads * 10);
  return 0;
}
