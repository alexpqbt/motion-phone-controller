package main

import (
	"slices"
	"testing"
	"time"
)

func recv(t *testing.T, ch <-chan []byte) []byte {
	t.Helper()
	select {
	case m, ok := <-ch:
		if !ok {
			t.Fatal("channel closed")
		}
		return m
	case <-time.After(time.Second):
		t.Fatal("timeout waiting for message")
	}
	return nil
}

func TestPublishReachesDisplay(t *testing.T) {
	h := NewHub()
	ch, rm := h.AddDisplay()
	defer rm()
	h.Publish([]byte(`{"type":"sample"}`), "")
	if got := string(recv(t, ch)); got != `{"type":"sample"}` {
		t.Fatal(got)
	}
}

func TestStickyReplayedToLateDisplay(t *testing.T) {
	h := NewHub()
	h.Publish([]byte(`{"type":"caps"}`), "caps")
	h.Publish([]byte(`{"type":"phone","connected":true}`), "phone")
	ch, rm := h.AddDisplay()
	defer rm()
	got := []string{string(recv(t, ch)), string(recv(t, ch))}
	if !slices.Contains(got, `{"type":"caps"}`) || !slices.Contains(got, `{"type":"phone","connected":true}`) {
		t.Fatal(got)
	}
}

func TestClearStickyNotReplayed(t *testing.T) {
	h := NewHub()
	h.Publish([]byte(`{"type":"caps"}`), "caps")
	h.ClearSticky("caps")
	ch, rm := h.AddDisplay()
	defer rm()
	select {
	case m := <-ch:
		t.Fatalf("unexpected %s", m)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestSlowDisplayDoesNotBlock(t *testing.T) {
	h := NewHub()
	_, rm := h.AddDisplay()
	defer rm()
	done := make(chan struct{})
	go func() {
		for i := 0; i < 1000; i++ {
			h.Publish([]byte("x"), "")
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(100 * time.Millisecond):
		t.Fatal("Publish blocked")
	}
}

func TestRemoveClosesChannel(t *testing.T) {
	h := NewHub()
	ch, rm := h.AddDisplay()
	rm()
	if _, ok := <-ch; ok {
		t.Fatal("channel not closed")
	}
}
