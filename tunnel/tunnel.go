// Package tunnel: WireGuard inside one application. No VPN permission, no interface: a proxy on 127.0.0.1 leads to one address of the box, and nowhere else.
package tunnel

import (
	"bufio"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"time"

	"golang.zx2c4.com/wireguard/conn"
	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

// Link is open until Close.
type Link struct {
	dev    *device.Device
	net    *netstack.Net
	ln     net.Listener
	target string
	pass   string
}

func key(s string) (string, error) {
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil || len(b) != 32 {
		return "", errors.New("not a key")
	}
	return hex.EncodeToString(b), nil
}

// Open starts the tunnel. own: private key of the phone; box: public key of the box; endpoint: ip:port; address: the one of the phone; target: ip:port of Hearthold.
func Open(own, box, endpoint, address, target string) (*Link, error) {
	k, err := key(own)
	if err != nil {
		return nil, err
	}
	p, err := key(box)
	if err != nil {
		return nil, err
	}
	me, err := netip.ParseAddr(address)
	if err != nil {
		return nil, err
	}
	to, err := netip.ParseAddrPort(target)
	if err != nil {
		return nil, err
	}
	tun, n, err := netstack.CreateNetTUN([]netip.Addr{me}, nil, 1280)
	if err != nil {
		return nil, err
	}
	dev := device.NewDevice(tun, conn.NewDefaultBind(), device.NewLogger(device.LogLevelError, "tunnel: "))
	// No keepalive: nothing is sent, and the radio sleeps, when nothing is asked.
	if err = dev.IpcSet(fmt.Sprintf("private_key=%s\npublic_key=%s\nendpoint=%s\nallowed_ip=%s/%d\n", k, p, endpoint, to.Addr(), to.Addr().BitLen())); err == nil {
		err = dev.Up()
	}
	if err != nil {
		dev.Close()
		return nil, err
	}
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		dev.Close()
		return nil, err
	}
	b := make([]byte, 24)
	if _, err = rand.Read(b); err != nil {
		dev.Close()
		return nil, err
	}
	t := &Link{dev, n, ln, to.String(), base64.RawURLEncoding.EncodeToString(b)}
	go t.serve()
	return t, nil
}

// Port of the proxy, on 127.0.0.1.
func (t *Link) Port() int { return t.ln.Addr().(*net.TCPAddr).Port }

// Password of the proxy (user « app »): the other applications of the phone can reach 127.0.0.1 too.
func (t *Link) Password() string { return t.pass }

// Close stops everything.
func (t *Link) Close() { t.ln.Close(); t.dev.Close() }

func (t *Link) serve() {
	for {
		c, err := t.ln.Accept()
		if err != nil {
			return
		}
		go t.one(c)
	}
}

func (t *Link) one(c net.Conn) {
	defer c.Close()
	c.SetDeadline(time.Now().Add(20 * time.Second))
	r := bufio.NewReader(io.LimitReader(c, 16<<10))
	req, err := http.ReadRequest(r)
	if err != nil {
		return
	}
	want := "Basic " + base64.StdEncoding.EncodeToString([]byte("app:"+t.pass))
	if subtle.ConstantTimeCompare([]byte(req.Header.Get("Proxy-Authorization")), []byte(want)) != 1 {
		io.WriteString(c, "HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm=\"tunnel\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
		return
	}
	if req.Method != http.MethodConnect || req.Host != t.target {
		io.WriteString(c, "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
		return
	}
	up, err := t.net.DialTCPAddrPort(netip.MustParseAddrPort(t.target))
	if err != nil {
		io.WriteString(c, "HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
		return
	}
	defer up.Close()
	c.SetDeadline(time.Time{})
	io.WriteString(c, "HTTP/1.1 200 Connected\r\n\r\n")
	if n := r.Buffered(); n > 0 {
		b, _ := r.Peek(n)
		up.Write(b)
	}
	go func() { io.Copy(up, c); up.CloseWrite() }()
	io.Copy(c, up)
}
