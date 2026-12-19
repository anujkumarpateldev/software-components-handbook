package demo;

import io.netty.bootstrap.ServerBootstrap;
import io.netty.channel.*;
import io.netty.channel.epoll.EpollIoHandler;
import io.netty.channel.epoll.EpollServerSocketChannel;
import io.netty.channel.nio.NioIoHandler;
import io.netty.channel.socket.SocketChannel;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.channel.uring.IoUring;
import io.netty.channel.uring.IoUringIoHandler;
import io.netty.channel.uring.IoUringServerSocketChannel;

/**
 * The same Netty echo server on three transports. Netty 4.2: one event loop group class,
 * the transport is just the IoHandler you plug in.
 *   java -jar target/netty-transports-1.0.jar nio|epoll|io_uring PORT
 */
public class NettyEcho {
  public static void main(String[] args) throws Exception {
    String t = args[0];
    int port = Integer.parseInt(args[1]);
    IoHandlerFactory factory;
    Class<? extends ServerChannel> channel;
    switch (t) {
      case "nio" -> { factory = NioIoHandler.newFactory(); channel = NioServerSocketChannel.class; }
      case "epoll" -> { factory = EpollIoHandler.newFactory(); channel = EpollServerSocketChannel.class; }
      case "io_uring" -> {
        if (!IoUring.isAvailable()) throw IoUring.unavailabilityCause() instanceof Exception e ? e : new RuntimeException(IoUring.unavailabilityCause());
        factory = IoUringIoHandler.newFactory(); channel = IoUringServerSocketChannel.class;
      }
      default -> throw new IllegalArgumentException(t);
    }
    EventLoopGroup group = new MultiThreadIoEventLoopGroup(1, factory);   // one event loop thread
    new ServerBootstrap()
        .group(group)
        .channel(channel)
        .childOption(ChannelOption.TCP_NODELAY, true)
        .childHandler(new ChannelInitializer<SocketChannel>() {
          @Override protected void initChannel(SocketChannel ch) {
            ch.pipeline().addLast(new ChannelInboundHandlerAdapter() {
              @Override public void channelRead(ChannelHandlerContext ctx, Object msg) { ctx.write(msg); }
              @Override public void channelReadComplete(ChannelHandlerContext ctx) { ctx.flush(); }
            });
          }
        })
        .bind(port).sync();
    System.out.println(t + " listening on " + port);
  }
}
