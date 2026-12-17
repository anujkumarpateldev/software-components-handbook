/* Ping-pong load generator for the echo servers.
 *   gcc -O2 -pthread -o loadgen loadgen.c
 *   ./loadgen -p 9000 -c 50 -t 2 -d 10 -s 64 -i 1000
 *     -c active connections (each sends one message, waits for the echo, repeats)
 *     -t threads (each runs its own epoll loop)   -d seconds   -s message bytes
 *     -i idle connections opened first and kept open, never used
 * Prints requests/s and latency percentiles in microseconds. */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/tcp.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

static int port = 9000, conns = 50, threads = 2, secs = 10, msg = 64, idle = 0;
static volatile int stop;
#define HBUCKETS 200000   /* 1 us buckets up to 200 ms */

struct worker { pthread_t t; int n; long done; long *hist; };
struct c { int fd; size_t got; struct timespec t0; };

static double now_us(struct timespec *t) { return t->tv_sec * 1e6 + t->tv_nsec / 1e3; }

static int dial(void) {
  int fd = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port)};
  inet_pton(AF_INET, "127.0.0.1", &a.sin_addr);
  if (connect(fd, (struct sockaddr *)&a, sizeof a) < 0) { perror("connect"); exit(1); }
  setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
  return fd;
}

static void *run(void *arg) {
  struct worker *w = arg;
  int ep = epoll_create1(0);
  char *buf = malloc(msg), rbuf[65536];
  memset(buf, 'x', msg);
  struct c *cs = calloc(w->n, sizeof *cs);
  for (int i = 0; i < w->n; i++) {
    cs[i].fd = dial();
    struct epoll_event ev = {.events = EPOLLIN, .data.ptr = &cs[i]};
    epoll_ctl(ep, EPOLL_CTL_ADD, cs[i].fd, &ev);
    clock_gettime(CLOCK_MONOTONIC, &cs[i].t0);
    write(cs[i].fd, buf, msg);
  }
  struct epoll_event evs[256];
  while (!stop) {
    int n = epoll_wait(ep, evs, 256, 100);
    for (int i = 0; i < n; i++) {
      struct c *c = evs[i].data.ptr;
      ssize_t r = read(c->fd, rbuf, sizeof rbuf);
      if (r <= 0) continue;
      c->got += r;
      if (c->got < (size_t)msg) continue;
      struct timespec t1; clock_gettime(CLOCK_MONOTONIC, &t1);
      long us = (long)(now_us(&t1) - now_us(&c->t0));
      w->hist[us < HBUCKETS ? us : HBUCKETS - 1]++;
      w->done++;
      c->got = 0; c->t0 = t1;
      write(c->fd, buf, msg);
    }
  }
  return NULL;
}

int main(int argc, char **argv) {
  for (int i = 1; i < argc - 1; i++) {
    if (!strcmp(argv[i], "-p")) port = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-c")) conns = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-t")) threads = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-d")) secs = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-s")) msg = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-i")) idle = atoi(argv[++i]);
  }
  for (int i = 0; i < idle; i++) dial();        /* kept open until exit, never written */
  if (idle) usleep(500000);
  struct worker *ws = calloc(threads, sizeof *ws);
  for (int i = 0; i < threads; i++) {
    ws[i].n = conns / threads + (i < conns % threads);
    ws[i].hist = calloc(HBUCKETS, sizeof(long));
    pthread_create(&ws[i].t, NULL, run, &ws[i]);
  }
  sleep(1);                                     /* warm-up, then reset counters */
  for (int i = 0; i < threads; i++) { ws[i].done = 0; memset(ws[i].hist, 0, HBUCKETS * sizeof(long)); }
  sleep(secs);
  stop = 1;
  long total = 0, *h = calloc(HBUCKETS, sizeof(long));
  for (int i = 0; i < threads; i++) {
    pthread_join(ws[i].t, NULL);
    total += ws[i].done;
    for (int b = 0; b < HBUCKETS; b++) h[b] += ws[i].hist[b];
  }
  double ps[] = {0.5, 0.99, 0.999}; long pv[3] = {0}, acc = 0; int k = 0;
  for (int b = 0; b < HBUCKETS && k < 3; b++) { acc += h[b]; while (k < 3 && acc >= ps[k] * total) pv[k++] = b; }
  printf("req/s %.0f  p50 %ld us  p99 %ld us  p99.9 %ld us  (conns %d, idle %d, msg %d B)\n",
         total / (double)secs, pv[0], pv[1], pv[2], conns, idle, msg);
  return 0;
}
