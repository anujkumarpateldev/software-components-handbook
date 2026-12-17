/* Thundering herd: 4 worker processes wait in epoll for new connections.
 * Counts, per worker, how often epoll_wait woke it, and how many accept() calls won or found nothing.
 *   gcc -O2 -o herd herd.c
 *   ./herd shared        one listening socket in every worker's epoll (classic Nginx without accept_mutex)
 *   ./herd exclusive     the same, registered with EPOLLEXCLUSIVE (Linux 4.5+)
 *   ./herd reuseport     one listening socket per worker with SO_REUSEPORT (kernel picks the worker) */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/epoll.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define W 4
#define CONNS 2000
struct stats { long wakeups, accepted, empty; };

static int listener(int port, int reuseport) {
  int fd = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK, 0), one = 1;
  setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  if (reuseport) setsockopt(fd, SOL_SOCKET, SO_REUSEPORT, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port)};
  if (bind(fd, (struct sockaddr *)&a, sizeof a) < 0) { perror("bind"); exit(1); }
  listen(fd, 4096);
  return fd;
}

int main(int argc, char **argv) {
  const char *mode = argc > 1 ? argv[1] : "shared";
  int port = 9600 + (mode[0] == 'e') + 2 * (mode[0] == 'r');
  int reuse = !strcmp(mode, "reuseport"), excl = !strcmp(mode, "exclusive");
  struct stats *st = mmap(NULL, W * sizeof *st, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  int shared = reuse ? -1 : listener(port, 0);
  pid_t kids[W];
  for (int w = 0; w < W; w++) {
    if ((kids[w] = fork()) == 0) {
      int lfd = reuse ? listener(port, 1) : shared;
      int ep = epoll_create1(0);
      struct epoll_event ev = {.events = EPOLLIN | (excl ? EPOLLEXCLUSIVE : 0)};
      epoll_ctl(ep, EPOLL_CTL_ADD, lfd, &ev);
      for (;;) {
        struct epoll_event out[8];
        if (epoll_wait(ep, out, 8, -1) <= 0) continue;
        st[w].wakeups++;
        usleep(50);                               /* a little work before accepting, like a busy worker */
        int c = accept4(lfd, NULL, NULL, SOCK_NONBLOCK);
        if (c >= 0) { st[w].accepted++; close(c); } else if (errno == EAGAIN) st[w].empty++;
      }
    }
  }
  usleep(300000);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port)};
  inet_pton(AF_INET, "127.0.0.1", &a.sin_addr);
  for (int i = 0; i < CONNS; i++) {               /* one connection at a time, 1 ms apart */
    int c = socket(AF_INET, SOCK_STREAM, 0);
    connect(c, (struct sockaddr *)&a, sizeof a);
    close(c);
    usleep(1000);
  }
  usleep(300000);
  long wk = 0, ac = 0, em = 0;
  printf("%-10s", mode);
  for (int w = 0; w < W; w++) { printf(" w%d:%ld", w, st[w].accepted); wk += st[w].wakeups; ac += st[w].accepted; em += st[w].empty; kill(kids[w], SIGKILL); }
  printf("  | wakeups %ld for %ld accepts (%.2f per connection), empty accepts %ld\n", wk, ac, (double)wk / ac, em);
  while (wait(NULL) > 0) {}
  return 0;
}
