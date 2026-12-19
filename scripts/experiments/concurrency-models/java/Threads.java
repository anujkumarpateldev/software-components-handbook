// Platform threads vs virtual threads on the JDK. Single-file program, run with JDK 21 and JDK 25:
//   java Threads.java start | mem-platform N | mem-virtual N | pingpong | little | pin | pin-lock
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.locks.*;

public class Threads {
    static long rssKb() throws Exception {
        for (String l : Files.readAllLines(Path.of("/proc/self/status")))
            if (l.startsWith("VmRSS:")) return Long.parseLong(l.replaceAll("\\D", ""));
        return -1;
    }
    static int osThreads() throws Exception {
        for (String l : Files.readAllLines(Path.of("/proc/self/status")))
            if (l.startsWith("Threads:")) return Integer.parseInt(l.replaceAll("\\D", ""));
        return -1;
    }
    static long heapUsedKb() { System.gc(); var r = Runtime.getRuntime(); return (r.totalMemory() - r.freeMemory()) / 1024; }

    public static void main(String[] a) throws Exception {
        System.out.println("JDK " + Runtime.version() + ", mode " + String.join(" ", a));
        switch (a[0]) {
            case "start" -> start();
            case "mem-platform" -> mem(false, Integer.parseInt(a[1]));
            case "mem-virtual" -> mem(true, Integer.parseInt(a[1]));
            case "pingpong" -> pingpong();
            case "little" -> little();
            case "pin" -> pin(false);
            case "pin-lock" -> pin(true);
        }
    }

    // Cost to start and join one thread (after warm-up).
    static void start() throws Exception {
        for (int round = 0; round < 3; round++) {
            int n = 20_000;
            long t0 = System.nanoTime();
            for (int i = 0; i < n; i++) { Thread t = Thread.ofPlatform().start(() -> {}); t.join(); }
            long p = (System.nanoTime() - t0) / n;
            n = 200_000;
            t0 = System.nanoTime();
            for (int i = 0; i < n; i++) { Thread t = Thread.ofVirtual().start(() -> {}); t.join(); }
            long v = (System.nanoTime() - t0) / n;
            // the same loop, but the joining thread is itself virtual (no OS-level park/unpark of main)
            final int nn = n; final long[] vv = new long[1];
            Thread.ofVirtual().start(() -> {
                long s = System.nanoTime();
                try { for (int i = 0; i < nn; i++) { Thread t = Thread.ofVirtual().start(() -> {}); t.join(); } } catch (InterruptedException e) {}
                vv[0] = (System.nanoTime() - s) / nn;
            }).join();
            // start only: 1,000,000 virtual threads started, joined at the end
            int m = 1_000_000; List<Thread> ts = new ArrayList<>(m);
            t0 = System.nanoTime();
            for (int i = 0; i < m; i++) ts.add(Thread.ofVirtual().start(() -> {}));
            long startOnly = (System.nanoTime() - t0) / m;
            for (Thread t : ts) t.join();
            if (round == 2) System.out.printf("start+join: platform %,d ns, virtual from main %,d ns, virtual from virtual %,d ns; start only (1M virtual) %,d ns%n", p, v, vv[0], startOnly);
        }
    }

    // Memory for N threads that are all blocked.
    static void mem(boolean virtual, int n) throws Exception {
        long r0 = rssKb(), h0 = heapUsedKb(); int th0 = osThreads();
        CountDownLatch release = new CountDownLatch(1), started = new CountDownLatch(n);
        Runnable body = () -> { started.countDown(); try { release.await(); } catch (InterruptedException e) {} };
        List<Thread> ts = new ArrayList<>(n);
        long t0 = System.nanoTime();
        for (int i = 0; i < n; i++) ts.add(virtual ? Thread.ofVirtual().start(body) : Thread.ofPlatform().start(body));
        started.await();
        long ms = (System.nanoTime() - t0) / 1_000_000;
        Thread.sleep(500);
        long r1 = rssKb(), h1 = heapUsedKb(); int th1 = osThreads();
        System.out.printf("%,d %s threads blocked: started in %,d ms, RSS +%,d KB (%.2f KB each), heap +%,d KB (%.2f KB each), OS threads %d -> %d%n",
                n, virtual ? "virtual" : "platform", ms, r1 - r0, (double) (r1 - r0) / n, h1 - h0, (double) (h1 - h0) / n, th0, th1);
        release.countDown();
        for (Thread t : ts) t.join();
    }

    // Hand a token back and forth between two threads through a SynchronousQueue.
    static void pingpong() throws Exception {
        for (boolean virtual : new boolean[]{false, true, false, true}) {
            SynchronousQueue<Integer> ping = new SynchronousQueue<>(), pong = new SynchronousQueue<>();
            int n = 200_000;
            Runnable echo = () -> { try { for (int i = 0; i < n; i++) pong.put(ping.take()); } catch (InterruptedException e) {} };
            Thread peer = virtual ? Thread.ofVirtual().start(echo) : Thread.ofPlatform().start(echo);
            Callable<Long> driver = () -> {
                long t0 = System.nanoTime();
                for (int i = 0; i < n; i++) { ping.put(i); pong.take(); }
                return (System.nanoTime() - t0) / n;
            };
            FutureTask<Long> f = new FutureTask<>(driver);
            (virtual ? Thread.ofVirtual() : Thread.ofPlatform()).start(f);
            long ns = f.get(); peer.join();
            System.out.printf("ping-pong %-8s: %,d ns per round trip%n", virtual ? "virtual" : "platform", ns);
        }
    }

    // Little's law: 10,000 requests that each wait 100 ms on "I/O" (sleep).
    static void little() throws Exception {
        int n = 10_000;
        for (String kind : List.of("fixed-200", "virtual")) {
            ExecutorService ex = kind.equals("virtual") ? Executors.newVirtualThreadPerTaskExecutor() : Executors.newFixedThreadPool(200);
            long t0 = System.nanoTime();
            try (ex) { for (int i = 0; i < n; i++) ex.submit(() -> { Thread.sleep(100); return null; }); }
            long ms = (System.nanoTime() - t0) / 1_000_000;
            System.out.printf("%,d tasks x 100 ms wait, %-10s: %,d ms total = %,d tasks/s%n", n, kind, ms, n * 1000L / ms);
        }
    }

    // Pinning: virtual threads block (sleep 50 ms) while holding a monitor or a ReentrantLock.
    static void pin(boolean useLock) throws Exception {
        int n = 400;
        long t0 = System.nanoTime();
        try (var ex = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < n; i++) {
                Object mon = new Object(); ReentrantLock lock = new ReentrantLock();
                ex.submit(() -> {
                    if (useLock) { lock.lock(); try { Thread.sleep(50); } finally { lock.unlock(); } }
                    else synchronized (mon) { Thread.sleep(50); }
                    return null;
                });
            }
        }
        long ms = (System.nanoTime() - t0) / 1_000_000;
        System.out.printf("%d virtual threads, sleep 50 ms inside %s, %s carriers: %,d ms (ideal 50 ms; fully pinned %d ms)%n",
                n, useLock ? "ReentrantLock" : "synchronized", System.getProperty("jdk.virtualThreadScheduler.parallelism", "default"), ms,
                n * 50 / Integer.getInteger("jdk.virtualThreadScheduler.parallelism", Runtime.getRuntime().availableProcessors()));
    }
}
