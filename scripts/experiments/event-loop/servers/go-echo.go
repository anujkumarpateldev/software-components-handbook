package main

import (
	"io"
	"net"
)

func main() {
	l, _ := net.Listen("tcp", "127.0.0.1:9902")
	for {
		c, _ := l.Accept()
		go func() { io.Copy(c, c); c.Close() }() // one goroutine per connection, written as blocking code
	}
}
