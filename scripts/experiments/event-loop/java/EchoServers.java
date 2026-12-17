// Three Java echo servers for the same load generator as the C ones.
//   java EchoServers.java nio 9700         one thread, java.nio Selector (epoll underneath on Linux)
//   java EchoServers.java platform 9701    one platform thread per connection, blocking I/O
//   java EchoServers.java virtual 9702     one virtual thread per connection, blocking I/O (JDK 21+)
import java.io.*;
import java.net.*;
import java.nio.ByteBuffer;
import java.nio.channels.*;
import java.util.Iterator;
import java.util.concurrent.*;

public class EchoServers {
  public static void main(String[] args) throws Exception {
    int port = Integer.parseInt(args[1]);
    switch (args[0]) {
      case "nio" -> nio(port);
      case "platform" -> blocking(port, Executors.newCachedThreadPool());
      case "virtual" -> blocking(port, Executors.newVirtualThreadPerTaskExecutor());
      default -> throw new IllegalArgumentException(args[0]);
    }
  }

  // The event loop, Java style: Selector.open() -> epoll_create, register() -> epoll_ctl, select() -> epoll_wait
  static void nio(int port) throws IOException {
    Selector sel = Selector.open();
    ServerSocketChannel server = ServerSocketChannel.open();
    server.bind(new InetSocketAddress(port), 4096);
    server.configureBlocking(false);
    server.register(sel, SelectionKey.OP_ACCEPT);
    ByteBuffer buf = ByteBuffer.allocateDirect(16384);   // direct: the kernel can copy straight into it
    while (true) {
      sel.select();
      Iterator<SelectionKey> it = sel.selectedKeys().iterator();
      while (it.hasNext()) {
        SelectionKey k = it.next();
        it.remove();                                      // forgetting this is the classic NIO bug
        if (k.isAcceptable()) {
          SocketChannel c;
          while ((c = server.accept()) != null) {
            c.configureBlocking(false);
            c.setOption(StandardSocketOptions.TCP_NODELAY, true);
            c.register(sel, SelectionKey.OP_READ);
          }
        } else if (k.isReadable()) {
          SocketChannel c = (SocketChannel) k.channel();
          buf.clear();
          int n;
          try { n = c.read(buf); } catch (IOException e) { n = -1; }
          if (n < 0) { k.cancel(); c.close(); continue; }
          buf.flip();
          while (buf.hasRemaining()) c.write(buf);        // fine for 64-byte echoes; real code registers OP_WRITE
        }
      }
    }
  }

  static void blocking(int port, ExecutorService pool) throws IOException {
    try (ServerSocket server = new ServerSocket(port, 4096)) {
      while (true) {
        Socket s = server.accept();
        s.setTcpNoDelay(true);
        pool.submit(() -> {
          try (s; InputStream in = s.getInputStream(); OutputStream out = s.getOutputStream()) {
            byte[] b = new byte[16384];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);   // a virtual thread parks here, its carrier moves on
          } catch (IOException ignored) { }
          return null;
        });
      }
    }
  }
}
