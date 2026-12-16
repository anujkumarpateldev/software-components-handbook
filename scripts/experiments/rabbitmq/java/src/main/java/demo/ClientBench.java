package demo;

import com.rabbitmq.client.AMQP;
import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.DefaultConsumer;
import com.rabbitmq.client.Envelope;
import com.rabbitmq.client.MessageProperties;

import java.util.Map;
import java.util.concurrent.ConcurrentSkipListSet;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Java client patterns that decide RabbitMQ throughput, measured with amqp-client (the version Spring Boot 4.2.0 manages).
 * All cases use 1 KB persistent messages on a durable classic queue, the setup most Spring apps run.
 *
 * Usage: java -jar rabbitmq-java-bench-1.0.jar [host] [seconds]. Pin with taskset so RabbitMQ and the JVM use different cores.
 */
public class ClientBench {
  static final byte[] BODY = new byte[1000];
  static ConnectionFactory cf;
  static int seconds;

  public static void main(String[] args) throws Exception {
    cf = new ConnectionFactory();
    cf.setHost(args.length > 0 ? args[0] : "localhost");
    seconds = args.length > 1 ? Integer.parseInt(args[1]) : 10;
    System.out.printf("Java %s, amqp-client %s, %d CPUs visible, 1 KB persistent messages, durable classic queue%n",
        System.getProperty("java.version"), com.rabbitmq.client.impl.ClientVersion.VERSION, Runtime.getRuntime().availableProcessors());

    publishNoConfirm();
    publishConfirmEach();
    publishConfirmBatch(100);
    publishConfirmAsync(1000);
    connectionPerMessage();
    for (int prefetch : new int[] {1, 10, 100, 1000}) consume(prefetch, false);
    consume(0, true);
  }

  static void report(String label, long n, long nanos) {
    System.out.printf("%-58s %,10.0f msg/s%n", label, n * 1e9 / nanos);
  }

  static Channel fresh(Connection c, String q) throws Exception {
    Channel ch = c.createChannel();
    ch.queueDeclare(q, true, false, false, null);
    ch.queuePurge(q);
    return ch;
  }

  static void publishNoConfirm() throws Exception {
    try (Connection c = cf.newConnection()) {
      Channel ch = fresh(c, "bench.pub");
      long n = 0, end = System.nanoTime() + seconds * 1_000_000_000L, t0 = System.nanoTime();
      while (System.nanoTime() < end) { ch.basicPublish("", "bench.pub", MessageProperties.PERSISTENT_BASIC, BODY); n++; }
      report("Publish, no confirms (fire and forget)", n, System.nanoTime() - t0);
      ch.queueDelete("bench.pub");
    }
  }

  static void publishConfirmEach() throws Exception {
    try (Connection c = cf.newConnection()) {
      Channel ch = fresh(c, "bench.pub");
      ch.confirmSelect();
      long n = 0, end = System.nanoTime() + seconds * 1_000_000_000L, t0 = System.nanoTime();
      while (System.nanoTime() < end) {
        ch.basicPublish("", "bench.pub", MessageProperties.PERSISTENT_BASIC, BODY);
        ch.waitForConfirmsOrDie(5000);
        n++;
      }
      report("Publish, waitForConfirms after every message", n, System.nanoTime() - t0);
      ch.queueDelete("bench.pub");
    }
  }

  static void publishConfirmBatch(int batch) throws Exception {
    try (Connection c = cf.newConnection()) {
      Channel ch = fresh(c, "bench.pub");
      ch.confirmSelect();
      long n = 0, end = System.nanoTime() + seconds * 1_000_000_000L, t0 = System.nanoTime();
      while (System.nanoTime() < end) {
        for (int i = 0; i < batch; i++) ch.basicPublish("", "bench.pub", MessageProperties.PERSISTENT_BASIC, BODY);
        ch.waitForConfirmsOrDie(5000);
        n += batch;
      }
      report("Publish, waitForConfirms after each batch of " + batch, n, System.nanoTime() - t0);
      ch.queueDelete("bench.pub");
    }
  }

  static void publishConfirmAsync(int window) throws Exception {
    try (Connection c = cf.newConnection()) {
      Channel ch = fresh(c, "bench.pub");
      ch.confirmSelect();
      Semaphore inFlight = new Semaphore(window);
      ConcurrentSkipListSet<Long> outstanding = new ConcurrentSkipListSet<>();
      ch.addConfirmListener((tag, multiple) -> {
        int k = 0;
        if (multiple) { var head = outstanding.headSet(tag, true); k = head.size(); head.clear(); }
        else if (outstanding.remove(tag)) k = 1;
        inFlight.release(k);
      }, (tag, multiple) -> { throw new IllegalStateException("nack " + tag); });
      long n = 0, end = System.nanoTime() + seconds * 1_000_000_000L, t0 = System.nanoTime();
      while (System.nanoTime() < end) {
        inFlight.acquire();
        outstanding.add(ch.getNextPublishSeqNo());
        ch.basicPublish("", "bench.pub", MessageProperties.PERSISTENT_BASIC, BODY);
        n++;
      }
      inFlight.acquire(window);
      report("Publish, async confirms, up to " + window + " in flight", n, System.nanoTime() - t0);
      ch.queueDelete("bench.pub");
    }
  }

  static void connectionPerMessage() throws Exception {
    try (Connection setup = cf.newConnection()) { fresh(setup, "bench.pub"); }
    long n = 0, end = System.nanoTime() + seconds * 1_000_000_000L, t0 = System.nanoTime();
    while (System.nanoTime() < end) {
      try (Connection c = cf.newConnection(); Channel ch = c.createChannel()) {
        ch.basicPublish("", "bench.pub", MessageProperties.PERSISTENT_BASIC, BODY);
      }
      n++;
    }
    report("New connection + channel for every message (anti-pattern)", n, System.nanoTime() - t0);
    try (Connection c = cf.newConnection()) { c.createChannel().queueDelete("bench.pub"); }
  }

  /** Preload a backlog, then drain it with one consumer: manual acks with a given prefetch, or auto-ack. */
  static void consume(int prefetch, boolean autoAck) throws Exception {
    int total = 300_000;
    try (Connection c = cf.newConnection()) {
      Channel pub = fresh(c, "bench.sub");
      pub.confirmSelect();
      for (int i = 0; i < total; i++) {
        pub.basicPublish("", "bench.sub", MessageProperties.PERSISTENT_BASIC, BODY);
        if (i % 1000 == 999) pub.waitForConfirmsOrDie(10_000);
      }
      pub.waitForConfirmsOrDie(10_000);
      Channel ch = c.createChannel();
      if (!autoAck) ch.basicQos(prefetch);
      CountDownLatch done = new CountDownLatch(1);
      AtomicLong got = new AtomicLong();
      long t0 = System.nanoTime();
      ch.basicConsume("bench.sub", autoAck, new DefaultConsumer(ch) {
        @Override public void handleDelivery(String tag, Envelope env, AMQP.BasicProperties p, byte[] body) throws java.io.IOException {
          if (!autoAck) getChannel().basicAck(env.getDeliveryTag(), false);
          if (got.incrementAndGet() == total) done.countDown();
        }
      });
      done.await(120, TimeUnit.SECONDS);
      report(autoAck ? "Consume, auto-ack (no prefetch limit)" : "Consume, manual ack, prefetch " + prefetch, got.get(), System.nanoTime() - t0);
      ch.close();
      pub.queueDelete("bench.sub");
    }
  }
}
