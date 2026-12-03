package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

const testPhoneURL = "https://192.168.1.14:8443/phone"

func get(t *testing.T, mux http.Handler, path string) *http.Response {
	t.Helper()
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	return rec.Result()
}

func body(t *testing.T, r *http.Response) string {
	b, err := io.ReadAll(r.Body)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func testAssets() fstest.MapFS {
	return fstest.MapFS{"index.html": {Data: []byte("D")}, "phone.html": {Data: []byte("P")}}
}

func TestRoutesPages(t *testing.T) {
	mux := NewMux(NewHub(), testPhoneURL, testAssets())
	if b := body(t, get(t, mux, "/")); b != "D" {
		t.Fatalf("/ = %q", b)
	}
	if b := body(t, get(t, mux, "/phone")); b != "P" {
		t.Fatalf("/phone = %q", b)
	}
}

func TestAPIInfo(t *testing.T) {
	r := get(t, NewMux(NewHub(), testPhoneURL, testAssets()), "/api/info")
	var info struct {
		PhoneURL string `json:"phoneUrl"`
	}
	if err := json.NewDecoder(r.Body).Decode(&info); err != nil {
		t.Fatal(err)
	}
	if info.PhoneURL != testPhoneURL {
		t.Fatal(info.PhoneURL)
	}
}

func TestQRPNG(t *testing.T) {
	r := get(t, NewMux(NewHub(), testPhoneURL, testAssets()), "/qr.png")
	if ct := r.Header.Get("Content-Type"); ct != "image/png" {
		t.Fatal(ct)
	}
	if !strings.HasPrefix(body(t, r), "\x89PNG") {
		t.Fatal("not a PNG")
	}
}

func TestNotBuilt(t *testing.T) {
	r := get(t, NewMux(NewHub(), testPhoneURL, fstest.MapFS{}), "/")
	if r.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("status %d", r.StatusCode)
	}
}
