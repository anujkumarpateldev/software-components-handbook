package demo;

import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisFuture;
import io.lettuce.core.api.StatefulRedisConnection;
import io.lettuce.core.api.async.RedisAsyncCommands;
import io.lettuce.core.api.sync.RedisCommands;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.LongAdder;
import org.apache.commons.pool2.impl.GenericObjectPoolConfig;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.JedisPool;
import redis.clients.jedis.Pipeline;

/**
 * GET throughput of Java Redis clients against one Redis on one core.
 * Usage: java -jar redis-java-bench-1.0.jar [port]. Pin with taskset so Redis and the JVM use different cores.
 */
public class ClientBench {
  static final int KEYS = 10_000;
  static final int SECONDS = 10;
  static String port;

  interface Op { void run() throws Exception; }

  static String key() { return "key:" + ThreadLocalRandom.current().nextInt(KEYS); }

  /** Runs op on n threads for warm-up then SECONDS; returns ops per second. opsPerCall = keys per call. */
  static long measure(String name, int threads, int opsPerCall, Op op) throws Exception {
    LongAdder count = new LongAdder();
    long[] window = new long[2];
    List<Thread> ts = new ArrayList<>();
    volatile_stop = false;
    for (int i = 0; i < threads; i++) {
      Thread t = new Thread(() -> {
        try { while (!volatile_stop) { op.run(); count.add(opsPerCall); } } catch (Exception e) { throw new RuntimeException(e); }
      });
      t.start();
      ts.add(t);
    }
    Thread.sleep(5000); // warm-up
    window[0] = count.sum();
    long t0 = System.nanoTime();
    Thread.sleep(SECONDS * 1000L);
    window[1] = count.sum();
    long ops = (long) ((window[1] - window[0]) / ((System.nanoTime() - t0) / 1e9));
    volatile_stop = true;
    for (Thread t : ts) t.join();
    System.out.printf("%-58s %,10d GET/s%n", name, ops);
    return ops;
  }

  static volatile boolean volatile_stop;

  public static void main(String[] args) throws Exception {
    port = args.length > 0 ? args[0] : "6400";
    int p = Integer.parseInt(port);
    try (Jedis j = new Jedis("127.0.0.1", p)) {
      String v = "x".repeat(100);
      Pipeline pl = j.pipelined();
      for (int i = 0; i < KEYS; i++) pl.set("key:" + i, v);
      pl.sync();
    }
    System.out.println("Java " + System.getProperty("java.version") + ", Jedis 8.0.2, Lettuce 7.8.0, " + Runtime.getRuntime().availableProcessors() + " CPUs visible");

    // Jedis: one connection per thread, borrowed from a pool
    try (Jedis j = new Jedis("127.0.0.1", p)) {
      measure("Jedis, 1 thread, one GET per round trip", 1, 1, () -> j.get(key()));
    }
    try (JedisPool pool = new JedisPool("127.0.0.1", p)) {
      measure("Jedis pool (default max 8 connections), 64 threads", 64, 1, () -> {
        try (Jedis j = pool.getResource()) { j.get(key()); }
      });
    }
    GenericObjectPoolConfig<Jedis> cfg = new GenericObjectPoolConfig<>();
    cfg.setMaxTotal(64);
    cfg.setMaxIdle(64);
    try (JedisPool pool = new JedisPool(cfg, "127.0.0.1", p)) {
      measure("Jedis pool (max 64 connections), 64 threads", 64, 1, () -> {
        try (Jedis j = pool.getResource()) { j.get(key()); }
      });
    }
    try (Jedis j = new Jedis("127.0.0.1", p)) {
      measure("Jedis, 1 thread, pipeline of 100 GETs", 1, 100, () -> {
        Pipeline pl = j.pipelined();
        for (int i = 0; i < 100; i++) pl.get(key());
        pl.sync();
      });
    }

    // Lettuce: one shared, thread-safe connection on Netty
    RedisClient client = RedisClient.create("redis://127.0.0.1:" + port);
    try (StatefulRedisConnection<String, String> conn = client.connect()) {
      RedisCommands<String, String> sync = conn.sync();
      measure("Lettuce sync, 1 thread", 1, 1, () -> sync.get(key()));
      measure("Lettuce sync, 64 threads sharing ONE connection", 64, 1, () -> sync.get(key()));
      RedisAsyncCommands<String, String> async = conn.async();
      measure("Lettuce async, 1 thread, 100 GETs in flight", 1, 100, () -> {
        List<RedisFuture<String>> fs = new ArrayList<>(100);
        for (int i = 0; i < 100; i++) fs.add(async.get(key()));
        for (RedisFuture<String> f : fs) f.get();
      });
    }
    client.shutdown();
  }
}
