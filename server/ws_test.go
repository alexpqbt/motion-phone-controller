package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func dial(t *testing.T, srv *httptest.Server, role string) *websocket.Conn {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	u := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws?role=" + role
	c, _, err := websocket.Dial(ctx, u, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.CloseNow() })
	return c
}

func read(t *testing.T, c *websocket.Conn) string {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, b, err := c.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func write(t *testing.T, c *websocket.Conn, s string) {
	t.Helper()
	if err := c.Write(context.Background(), websocket.MessageText, []byte(s)); err != nil {
		t.Fatal(err)
	}
}

// readUntil reads until a message equal to want arrives, skipping others.
func readUntil(t *testing.T, c *websocket.Conn, want string) {
	t.Helper()
	for i := 0; i < 10; i++ {
		if read(t, c) == want {
			return
		}
	}
	t.Fatalf("never received %s", want)
}

func newWSServer(t *testing.T) (*Hub, *httptest.Server) {
	h := NewHub()
	mux := http.NewServeMux()
	mux.Handle("/ws", NewWSHandler(h))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return h, srv
}

func TestPhoneSampleReachesDisplay(t *testing.T) {
	_, srv := newWSServer(t)
	phone := dial(t, srv, "phone")
	display := dial(t, srv, "display")
	readUntil(t, display, `{"type":"phone","connected":true}`)
	write(t, phone, `{"type":"sample","seq":1}`)
	readUntil(t, display, `{"type":"sample","seq":1}`)
}

func TestPingPong(t *testing.T) {
	_, srv := newWSServer(t)
	display := dial(t, srv, "display")
	phone := dial(t, srv, "phone")
	readUntil(t, display, `{"type":"phone","connected":true}`)
	write(t, phone, `{"type":"ping","t":42.5}`)
	if got := read(t, phone); got != `{"type":"pong","t":42.5}` {
		t.Fatal(got)
	}
	write(t, phone, `{"type":"sample","seq":2}`)
	if got := read(t, display); got != `{"type":"sample","seq":2}` {
		t.Fatalf("display got %s before sample (ping leaked?)", got)
	}
	write(t, display, `{"type":"ping","t":7}`)
	if got := read(t, display); got != `{"type":"pong","t":7}` {
		t.Fatal(got)
	}
}

func TestPhoneDisconnectStatus(t *testing.T) {
	_, srv := newWSServer(t)
	display := dial(t, srv, "display")
	phone := dial(t, srv, "phone")
	write(t, phone, `{"type":"caps","sensors":{}}`)
	readUntil(t, display, `{"type":"caps","sensors":{}}`)
	phone.Close(websocket.StatusNormalClosure, "")
	readUntil(t, display, `{"type":"phone","connected":false}`)

	late := dial(t, srv, "display")
	if got := read(t, late); got != `{"type":"phone","connected":false}` {
		t.Fatalf("late display got %s", got)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	if _, b, err := late.Read(ctx); err == nil {
		t.Fatalf("unexpected message after disconnect: %s", b)
	}
}

func TestSecondPhoneReplacesFirst(t *testing.T) {
	_, srv := newWSServer(t)
	display := dial(t, srv, "display")
	a := dial(t, srv, "phone")
	readUntil(t, display, `{"type":"phone","connected":true}`)
	b := dial(t, srv, "phone")
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, _, err := a.Read(ctx)
	if websocket.CloseStatus(err) != 4000 {
		t.Fatalf("phone A close status = %v (err %v)", websocket.CloseStatus(err), err)
	}
	write(t, b, `{"type":"sample","seq":9}`)
	readUntil(t, display, `{"type":"sample","seq":9}`)
}

func TestBadRole(t *testing.T) {
	_, srv := newWSServer(t)
	resp, err := http.Get(srv.URL + "/ws?role=x")
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("status %d", resp.StatusCode)
	}
}

// A phone that stops answering (half-open socket after screen lock or Wi-Fi
// loss) must be reported as disconnected without waiting for TCP timeouts.
func TestSilentPhoneDetected(t *testing.T) {
	h := NewHub()
	mux := http.NewServeMux()
	mux.Handle("/ws", newWSHandler(h, 100*time.Millisecond))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	display := dial(t, srv, "display")
	_ = dial(t, srv, "phone") // never Read: coder/websocket clients only answer pings while reading
	readUntil(t, display, `{"type":"phone","connected":true}`)
	readUntil(t, display, `{"type":"phone","connected":false}`)
}
