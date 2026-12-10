package demo;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.lang.management.ThreadMXBean;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.LongAdder;
import javax.management.MBeanServer;
import javax.management.ObjectName;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * A small Spring Boot app on embedded Tomcat with default settings.
 * GET /orders/{id}?dbMs=4 waits dbMs milliseconds (a stand-in for a JDBC call) and returns JSON.
 * A filter records, per request, the worker thread's CPU time and wall time inside the servlet
 * (filters + Spring MVC + controller + JSON). GET /stats reports those averages and Tomcat's own
 * MBeans: connector settings, threads and open connections.
 */
@SpringBootApplication
@RestController
public class App {
  public static void main(String[] args) { SpringApplication.run(App.class, args); }

  record Item(String sku, int qty, long priceCents) {}
  record Order(long id, String status, String customer, Item[] items, long totalCents) {}

  static final ThreadMXBean THREADS = ManagementFactory.getThreadMXBean();
  static final LongAdder COUNT = new LongAdder(), CPU_NS = new LongAdder(), WALL_NS = new LongAdder();

  @GetMapping("/orders/{id}")
  Order order(@PathVariable long id, @RequestParam(defaultValue = "0") int dbMs) throws InterruptedException {
    if (dbMs > 0) Thread.sleep(dbMs); // the thread is held but uses no CPU, like a blocking JDBC call
    Item[] items = { new Item("SKU-1001", 2, 1999), new Item("SKU-2002", 1, 4999) };
    return new Order(id, "PAID", "customer-" + (id % 1000), items, 2 * 1999 + 4999);
  }

  @Bean
  FilterRegistrationBean<Filter> timing() {
    Filter f = (ServletRequest req, ServletResponse res, FilterChain chain) -> {
      long cpu0 = THREADS.getCurrentThreadCpuTime(), wall0 = System.nanoTime();
      try {
        chain.doFilter(req, res);
      } finally {
        CPU_NS.add(THREADS.getCurrentThreadCpuTime() - cpu0);
        WALL_NS.add(System.nanoTime() - wall0);
        COUNT.increment();
      }
    };
    FilterRegistrationBean<Filter> bean = new FilterRegistrationBean<>(f);
    bean.addUrlPatterns("/orders/*");
    bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
    return bean;
  }

  @GetMapping("/stats")
  Map<String, Object> stats(@RequestParam(defaultValue = "false") boolean reset) throws Exception {
    Map<String, Object> m = new LinkedHashMap<>();
    long n = Math.max(1, COUNT.sum());
    m.put("requests", COUNT.sum());
    m.put("servletCpuUsAvg", CPU_NS.sum() / n / 1000.0);
    m.put("servletWallUsAvg", WALL_NS.sum() / n / 1000.0);
    MBeanServer mbs = ManagementFactory.getPlatformMBeanServer();
    for (ObjectName on : mbs.queryNames(new ObjectName("Tomcat:type=ProtocolHandler,*"), null))
      for (String a : new String[] {"maxThreads", "maxConnections", "acceptCount", "connectionTimeout", "keepAliveTimeout", "maxKeepAliveRequests", "maxHttpHeaderSize"})
        m.put(a, mbs.getAttribute(on, a));
    for (ObjectName on : mbs.queryNames(new ObjectName("Tomcat:type=ThreadPool,*"), null))
      for (String a : new String[] {"currentThreadCount", "currentThreadsBusy", "connectionCount", "acceptorThreadCount", "pollerThreadCount"}) {
        try { m.put(a, mbs.getAttribute(on, a)); } catch (Exception e) { m.put(a, "n/a"); }
      }
    m.put("jvmThreads", THREADS.getThreadCount());
    m.put("javaVersion", System.getProperty("java.version"));
    m.put("tomcatVersion", org.apache.catalina.util.ServerInfo.getServerNumber());
    if (reset) { COUNT.reset(); CPU_NS.reset(); WALL_NS.reset(); }
    return m;
  }
}
