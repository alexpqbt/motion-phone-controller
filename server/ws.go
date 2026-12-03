package main

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
)

const closeReplaced websocket.StatusCode = 4000

var (
	msgPhoneConnected    = []byte(`{"type":"phone","connected":true}`)
	msgPhoneDisconnected = []byte(`{"type":"phone","connected":false}`)
)

const defaultPingInterval = 2 * time.Second

type wsHandler struct {
	hub          *Hub
	pingInterval time.Duration
	mu           sync.Mutex
	phone        *websocket.Conn
}

// NewWSHandler serves /ws?role=phone|display.
func NewWSHandler(h *Hub) http.Handler {
	return newWSHandler(h, defaultPingInterval)
}

func newWSHandler(h *Hub, pingInterval time.Duration) *wsHandler {
	return &wsHandler{hub: h, pingInterval: pingInterval}
}

type envelope struct {
	Type string          `json:"type"`
	T    json.RawMessage `json:"t"`
}

func (w *wsHandler) ServeHTTP(rw http.ResponseWriter, r *http.Request) {
	role := r.URL.Query().Get("role")
	if role != "phone" && role != "display" {
		http.Error(rw, "role must be phone or display", http.StatusBadRequest)
		return
	}
	// Origin check skipped: the Vite dev server (localhost:5173) is a different origin.
	c, err := websocket.Accept(rw, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(64 << 10)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	go w.keepalive(ctx, c)
	if role == "phone" {
		w.servePhone(ctx, c)
	} else {
		w.serveDisplay(ctx, c)
	}
}

// keepalive pings c every pingInterval and kills the connection when a pong
// does not arrive in time. Half-open sockets (screen lock, Wi-Fi loss) send no
// close frame, so without this a dead phone stays "connected" for minutes.
func (w *wsHandler) keepalive(ctx context.Context, c *websocket.Conn) {
	t := time.NewTicker(w.pingInterval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			pctx, cancel := context.WithTimeout(ctx, w.pingInterval)
			err := c.Ping(pctx)
			cancel()
			if err != nil {
				c.CloseNow()
				return
			}
		}
	}
}

// handlePing answers a ping on c and reports whether msg was a ping.
func handlePing(ctx context.Context, c *websocket.Conn, env envelope) bool {
	if env.Type != "ping" {
		return false
	}
	t := env.T
	if len(t) == 0 {
		t = json.RawMessage("null")
	}
	pong := append(append([]byte(`{"type":"pong","t":`), t...), '}')
	_ = c.Write(ctx, websocket.MessageText, pong)
	return true
}

func (w *wsHandler) servePhone(ctx context.Context, c *websocket.Conn) {
	w.mu.Lock()
	old := w.phone
	w.phone = c
	w.mu.Unlock()
	if old != nil {
		go old.Close(closeReplaced, "replaced")
	}
	w.hub.ClearSticky("caps")
	w.hub.Publish(msgPhoneConnected, "phone")

	defer func() {
		w.mu.Lock()
		current := w.phone == c
		if current {
			w.phone = nil
		}
		w.mu.Unlock()
		if current {
			w.hub.ClearSticky("caps")
			w.hub.Publish(msgPhoneDisconnected, "phone")
		}
	}()

	for {
		_, msg, err := c.Read(ctx)
		if err != nil {
			return
		}
		var env envelope
		if json.Unmarshal(msg, &env) != nil {
			continue
		}
		if handlePing(ctx, c, env) {
			continue
		}
		w.mu.Lock()
		current := w.phone == c
		w.mu.Unlock()
		if !current {
			return
		}
		sticky := ""
		if env.Type == "caps" {
			sticky = "caps"
		}
		w.hub.Publish(msg, sticky)
	}
}

func (w *wsHandler) serveDisplay(ctx context.Context, c *websocket.Conn) {
	msgs, remove := w.hub.AddDisplay()
	defer remove()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	go func() {
		defer cancel()
		for {
			_, msg, err := c.Read(ctx)
			if err != nil {
				return
			}
			var env envelope
			if json.Unmarshal(msg, &env) == nil {
				handlePing(ctx, c, env)
			}
		}
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case m, ok := <-msgs:
			if !ok {
				return
			}
			if err := c.Write(ctx, websocket.MessageText, m); err != nil {
				return
			}
		}
	}
}
