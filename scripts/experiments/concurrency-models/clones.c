/* One fork, one pthread_create, one vfork: run under strace -f to see the clone flags that make
 * a "process" or a "thread" in Linux (both are tasks).
 *   gcc -O2 -o clones clones.c -lpthread && strace -f -e trace=clone,clone3,vfork,fork,exit_group,exit ./clones
 */
#include <pthread.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>
static void *f(void *a) { return a; }
int main(void) {
  pid_t p = fork(); if (p == 0) _exit(0); waitpid(p, NULL, 0);
  pthread_t t; pthread_create(&t, NULL, f, NULL); pthread_join(t, NULL);
  p = vfork(); if (p == 0) _exit(0); waitpid(p, NULL, 0);
  return 0;
}
