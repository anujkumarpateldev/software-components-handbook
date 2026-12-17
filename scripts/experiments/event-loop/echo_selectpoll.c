/* The same single-threaded echo loop on select() or poll(), to compare with epoll.
 *   gcc -O2 -o echo_selectpoll echo_selectpoll.c
 *   ./echo_selectpoll 9002 select     ./echo_selectpoll 9003 poll */
#define _GNU_SOURCE
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <unistd.h>

#define MAXFD 65536
static struct pollfd pfds[MAXFD];
static int npfd;

static void echo(int fd, int *closed) {
  char buf[16384];
  ssize_t n = read(fd, buf, sizeof buf);
  if (n <= 0) { close(fd); *closed = 1; return; }
  if (write(fd, buf, n) != n) { close(fd); *closed = 1; }
}

int main(int argc, char **argv) {
  int port = atoi(argv[1]), use_select = !strcmp(argv[2], "select"), one = 1;
  int lfd = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK, 0);
  setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(INADDR_ANY)};
  if (bind(lfd, (struct sockaddr *)&a, sizeof a) < 0) { perror("bind"); return 1; }
  listen(lfd, 4096);
  pfds[npfd++] = (struct pollfd){.fd = lfd, .events = POLLIN};
  for (;;) {
    if (use_select) {
      /* select: rebuild the whole set every time, kernel scans fds 0..maxfd, max fd is FD_SETSIZE (1024) */
      fd_set r; FD_ZERO(&r); int maxfd = 0;
      for (int i = 0; i < npfd; i++) { FD_SET(pfds[i].fd, &r); if (pfds[i].fd > maxfd) maxfd = pfds[i].fd; }
      if (select(maxfd + 1, &r, NULL, NULL, NULL) < 0) continue;
      for (int i = 0; i < npfd; i++) pfds[i].revents = FD_ISSET(pfds[i].fd, &r) ? POLLIN : 0;
    } else {
      /* poll: no fd limit, but the whole array is copied in and scanned on every call */
      if (poll(pfds, npfd, -1) < 0) continue;
    }
    int n0 = npfd;
    for (int i = 0; i < n0; i++) {
      if (!(pfds[i].revents & (POLLIN | POLLHUP | POLLERR))) continue;
      if (pfds[i].fd == lfd) {
        int c;
        while ((c = accept4(lfd, NULL, NULL, 0)) >= 0) {
          if (use_select && c >= FD_SETSIZE) { fprintf(stderr, "fd %d >= FD_SETSIZE, refusing\n", c); close(c); continue; }
          setsockopt(c, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
          pfds[npfd++] = (struct pollfd){.fd = c, .events = POLLIN};
        }
        continue;
      }
      int closed = 0;
      echo(pfds[i].fd, &closed);
      if (closed) pfds[i].fd = -1;
    }
    int j = 0;                                   /* compact closed entries */
    for (int i = 0; i < npfd; i++) if (pfds[i].fd >= 0) pfds[j++] = pfds[i];
    npfd = j;
  }
}
