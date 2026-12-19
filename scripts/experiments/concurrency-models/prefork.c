/* Prefork echo server: the parent opens the listening socket, forks N workers, and each worker
 * runs a blocking accept/read/write loop, one connection at a time (Apache prefork, Gunicorn sync).
 *   gcc -O2 -o prefork prefork.c && ./prefork 9500 4
 */
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

static void worker(int lfd) {
  char buf[4096];
  for (;;) {
    int c = accept(lfd, NULL, NULL);          /* all workers block here; the kernel wakes one */
    if (c < 0) continue;
    int one = 1; setsockopt(c, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
    ssize_t n;
    while ((n = read(c, buf, sizeof buf)) > 0)  /* this worker serves only this client until it leaves */
      if (write(c, buf, n) != n) break;
    close(c);
  }
}

int main(int argc, char **argv) {
  int port = argc > 1 ? atoi(argv[1]) : 9500, n = argc > 2 ? atoi(argv[2]) : 4;
  int lfd = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  if (bind(lfd, (struct sockaddr *)&a, sizeof a) || listen(lfd, 4096)) { perror("bind/listen"); return 1; }
  for (int i = 0; i < n; i++)
    if (fork() == 0) { worker(lfd); _exit(0); }   /* each child inherits lfd: same socket, same accept queue */
  signal(SIGINT, SIG_IGN);
  for (;;) {                                      /* the parent only supervises: restart workers that die */
    int st; pid_t p = wait(&st);
    if (p > 0 && fork() == 0) { worker(lfd); _exit(0); }
  }
}
