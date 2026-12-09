import java.io.InputStream;
import org.apache.catalina.Context;
import org.apache.catalina.connector.Connector;
import org.apache.catalina.startup.Tomcat;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Embedded Tomcat with a small thread pool, for the "slow clients" experiment.
 * args: port maxThreads useVirtualThreads(true|false)
 * /upload reads the whole request body (blocking servlet I/O), /fast answers immediately.
 */
public class SlowClientServer {
    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(args[0]);
        int maxThreads = Integer.parseInt(args[1]);
        boolean virtual = Boolean.parseBoolean(args[2]);

        Tomcat tomcat = new Tomcat();
        tomcat.setBaseDir("/tmp/exp/work-" + port);
        Connector c = new Connector("org.apache.coyote.http11.Http11NioProtocol");
        c.setPort(port);
        c.setProperty("maxThreads", String.valueOf(maxThreads));
        c.setProperty("minSpareThreads", String.valueOf(maxThreads));
        c.setProperty("useVirtualThreads", String.valueOf(virtual));
        c.setProperty("connectionTimeout", "60000");
        tomcat.setConnector(c);

        Context ctx = tomcat.addContext("", null);
        Tomcat.addServlet(ctx, "upload", new HttpServlet() {
            @Override protected void doPost(HttpServletRequest req, HttpServletResponse res) throws java.io.IOException {
                long n = 0; byte[] buf = new byte[8192];
                try (InputStream in = req.getInputStream()) { int r; while ((r = in.read(buf)) > 0) n += r; }
                res.getWriter().print("read " + n);
            }
        });
        ctx.addServletMappingDecoded("/upload", "upload");
        Tomcat.addServlet(ctx, "fast", new HttpServlet() {
            @Override protected void doGet(HttpServletRequest req, HttpServletResponse res) throws java.io.IOException {
                res.getWriter().print("ok");
            }
        });
        ctx.addServletMappingDecoded("/fast", "fast");
        tomcat.start();
        System.out.println("started port=" + port + " maxThreads=" + maxThreads + " virtual=" + virtual);
        tomcat.getServer().await();
    }
}
