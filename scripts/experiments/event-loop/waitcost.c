/* Cost of ONE wait call when N file descriptors are watched and exactly one is ready.
 * eventfds stand in for sockets. This isolates the O(n) vs O(ready) difference between select/poll and epoll.
 *   gcc -O2 -o waitcost waitcost.c && ./waitcost 10 100 1000 10000 */
#define _GNU_SOURCE
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/epoll.h>
#include <sys/select.h>
#include <sys/eventfd.h>
#include <time.h>
#include <unistd.h>

static double now_ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }

int main(int argc, char **argv) {
  printf("%8s %12s %12s %12s\n", "fds", "select ns", "poll ns", "epoll ns");
  for (int a = 1; a < argc; a++) {
    int n = atoi(argv[a]);
    int *fds = malloc(n * sizeof(int));
    for (int i = 0; i < n; i++) fds[i] = eventfd(i == n - 1 ? 1 : 0, 0);   /* one fd per watched "connection"; the last one is ready */
    int iters = 2000000 / n + 200;
    /* select (only if every fd fits under FD_SETSIZE) */
    double sel = -1;
    int maxfd = 0; for (int i = 0; i < n; i++) if (fds[i] > maxfd) maxfd = fds[i];
    if (maxfd < FD_SETSIZE) {
      double t0 = now_ns();
      for (int k = 0; k < iters; k++) {
        fd_set r; FD_ZERO(&r); for (int i = 0; i < n; i++) FD_SET(fds[i], &r);   /* rebuilt each call, as real code must */
        struct timeval tv = {0, 0};
        select(maxfd + 1, &r, NULL, NULL, &tv);
      }
      sel = (now_ns() - t0) / iters;
    }
    /* poll */
    struct pollfd *p = malloc(n * sizeof *p);
    for (int i = 0; i < n; i++) p[i] = (struct pollfd){.fd = fds[i], .events = POLLIN};
    double t0 = now_ns();
    for (int k = 0; k < iters; k++) poll(p, n, 0);
    double pl = (now_ns() - t0) / iters;
    /* epoll: register once, then wait */
    int ep = epoll_create1(0);
    for (int i = 0; i < n; i++) { struct epoll_event ev = {.events = EPOLLIN, .data.fd = fds[i]}; epoll_ctl(ep, EPOLL_CTL_ADD, fds[i], &ev); }
    struct epoll_event out[64];
    int its = 2000000;
    t0 = now_ns();
    for (int k = 0; k < its; k++) epoll_wait(ep, out, 64, 0);
    double epw = (now_ns() - t0) / its;
    if (sel < 0) printf("%8d %12s %12.0f %12.0f\n", n, "n/a (>1024)", pl, epw);
    else printf("%8d %12.0f %12.0f %12.0f\n", n, sel, pl, epw);
    for (int i = 0; i < n; i++) close(fds[i]);
    close(ep); free(fds); free(p);
  }
  return 0;
}
