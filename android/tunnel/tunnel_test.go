package tunnel

import (
	"encoding/base64"
	"io"
	"net"
	"strings"
	"testing"
	"time"
)

// The pair of keys of RFC 7748, section 6.1 (Alice).
const (
	own = "dwdtCnMYpX08FsFyUbJmRd9ML4frwJkqsXf7pR25LCo="
	pub = "hSDwCYkwp1R0i33ctD73Wg2/Og0mOBr066SpjqqbTmo="
)

func TestPublic(t *testing.T) {
	if p, err := Public(own); err != nil || p != pub {
		t.Fatal(p, err)
	}
	for _, bad := range []string{"", "x", base64.StdEncoding.EncodeToString(make([]byte, 31))} {
		if _, err := Public(bad); err == nil {
			t.Fatal("accepted:", bad)
		}
	}
}

func open(t *testing.T) *Link {
	l, err := Open(own, pub, "127.0.0.1:9", "10.77.0.2", "10.77.0.1:8460")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(l.Close)
	return l
}

func ask(t *testing.T, l *Link, what string) string {
	c, err := net.Dial("tcp", l.ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	c.SetDeadline(time.Now().Add(20 * time.Second))
	io.WriteString(c, what)
	b, _ := io.ReadAll(c)
	return string(b)
}

func TestProxy(t *testing.T) {
	l := open(t)
	good := "Proxy-Authorization: Basic " + base64.StdEncoding.EncodeToString([]byte("app:"+l.pass)) + "\r\n"
	for what, code := range map[string]string{
		"CONNECT 10.77.0.1:8460 HTTP/1.1\r\nHost: 10.77.0.1:8460\r\n\r\n":                                        " 407 ",
		"CONNECT 10.77.0.1:8460 HTTP/1.1\r\nHost: 10.77.0.1:8460\r\nProxy-Authorization: Basic YXBwOng=\r\n\r\n": " 407 ",
		"CONNECT 10.77.0.1:22 HTTP/1.1\r\nHost: 10.77.0.1:22\r\n" + good + "\r\n":                                " 403 ",
		"GET http://10.77.0.1:8460/ HTTP/1.1\r\nHost: 10.77.0.1:8460\r\n" + good + "\r\n":                        " 403 ",
		"CONNECT 10.77.0.1:8460 HTTP/1.1\r\nHost: 10.77.0.1:8460\r\n" + good + "\r\n":                            " 502 ", // nobody at the other end
	} {
		if got := ask(t, l, what); !strings.Contains(got, code) {
			t.Errorf("%q: %q instead of %q", what, got, code)
		}
	}
}

func TestMost(t *testing.T) {
	l := open(t)
	var held []net.Conn
	for i := 0; i < most; i++ {
		c, err := net.Dial("tcp", l.ln.Addr().String())
		if err != nil {
			t.Fatal(err)
		}
		held = append(held, c)
	}
	time.Sleep(300 * time.Millisecond)
	if got := ask(t, l, "GET / HTTP/1.1\r\n\r\n"); got != "" {
		t.Fatalf("one too many was answered: %q", got)
	}
	for _, c := range held {
		c.Close()
	}
	time.Sleep(300 * time.Millisecond)
	if got := ask(t, l, "GET / HTTP/1.1\r\nHost: x\r\n\r\n"); !strings.Contains(got, " 407 ") {
		t.Fatalf("not free again: %q", got)
	}
}

func TestPlace(t *testing.T) {
	if at, err := place("localhost:51820"); err != nil || at != "127.0.0.1:51820" {
		t.Fatal(at, err)
	}
	for _, bad := range []string{"", "home", "nobody.invalid:51820"} {
		if _, err := place(bad); err == nil {
			t.Fatal("accepted:", bad)
		}
	}
}
