// Goroutines: creation cost, memory per blocked goroutine, and an unbuffered-channel ping-pong
// (a goroutine switch inside the Go scheduler, no kernel involved).
//   cd go && go run . 
package main

import (
	"fmt"
	"runtime"
	"sync"
	"time"
)

func main() {
	runtime.GOMAXPROCS(1)
	// 1. create + finish
	const n = 1_000_000
	var wg sync.WaitGroup
	t0 := time.Now()
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() { wg.Done() }()
	}
	wg.Wait()
	fmt.Printf("go create+run+exit:      %6.0f ns per goroutine (GOMAXPROCS=1)\n", float64(time.Since(t0).Nanoseconds())/n)

	// 2. memory of 100,000 blocked goroutines
	var m0, m1 runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&m0)
	block := make(chan struct{})
	const k = 100_000
	for i := 0; i < k; i++ {
		wg.Add(1)
		go func() { <-block; wg.Done() }()
	}
	time.Sleep(200 * time.Millisecond)
	runtime.ReadMemStats(&m1)
	fmt.Printf("100,000 blocked goroutines: stacks %.2f KB each, total Sys %.2f KB each, OS threads used: %d\n",
		float64(m1.StackInuse-m0.StackInuse)/k/1024, float64(m1.Sys-m0.Sys)/k/1024, threads())
	close(block)
	wg.Wait()

	// 3. ping-pong over unbuffered channels
	ping, pong := make(chan int), make(chan int)
	go func() {
		for v := range ping {
			pong <- v
		}
	}()
	const r = 1_000_000
	t0 = time.Now()
	for i := 0; i < r; i++ {
		ping <- i
		<-pong
	}
	fmt.Printf("channel ping-pong:       %6.0f ns per round trip (2 goroutine switches)\n", float64(time.Since(t0).Nanoseconds())/r)
}

func threads() int {
	n, _ := runtime.ThreadCreateProfile(nil)
	return n
}
