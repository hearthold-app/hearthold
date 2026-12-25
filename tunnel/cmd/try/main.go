// The phone, without a phone: opens the tunnel and prints the address of the proxy.
package main

import (
	"fmt"
	"os"
	"time"

	"hearthold.org/tunnel"
)

func main() {
	a := os.Args
	t0 := time.Now()
	t, err := tunnel.Open(a[1], a[2], a[3], a[4], a[5])
	if err != nil {
		fmt.Println("refused:", err)
		os.Exit(1)
	}
	fmt.Printf("%d %s\n", t.Port(), t.Password())
	fmt.Fprintln(os.Stderr, "open in", time.Since(t0))
	select {}
}
