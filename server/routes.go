package main

import (
	"encoding/json"
	"io/fs"
	"net/http"

	qrcode "github.com/skip2/go-qrcode"
)

const notBuiltMsg = "frontend not built: run pnpm build in web/"

// NewMux wires pages, assets, the WebSocket endpoint and helper APIs.
func NewMux(h *Hub, phoneURL string, assets fs.FS) *http.ServeMux {
	mux := http.NewServeMux()
	mux.Handle("GET /ws", NewWSHandler(h))

	mux.HandleFunc("GET /api/info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"phoneUrl": phoneURL})
	})

	qr, qrErr := qrcode.Encode(phoneURL, qrcode.Medium, 256)
	mux.HandleFunc("GET /qr.png", func(w http.ResponseWriter, r *http.Request) {
		if qrErr != nil {
			http.Error(w, qrErr.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(qr)
	})

	page := func(name string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			b, err := fs.ReadFile(assets, name)
			if err != nil {
				http.Error(w, notBuiltMsg, http.StatusServiceUnavailable)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-cache")
			_, _ = w.Write(b)
		}
	}
	mux.HandleFunc("GET /{$}", page("index.html"))
	mux.HandleFunc("GET /phone", page("phone.html"))
	mux.Handle("GET /", http.FileServerFS(assets))
	return mux
}
