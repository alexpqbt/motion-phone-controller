package main

import (
	"slices"
	"sync"
)

const displayBuffer = 16

// Hub relays messages to display clients. Publishing never blocks:
// a display whose buffer is full misses the message.
type Hub struct {
	mu       sync.Mutex
	displays map[chan []byte]struct{}
	sticky   map[string][]byte
}

func NewHub() *Hub {
	return &Hub{displays: map[chan []byte]struct{}{}, sticky: map[string][]byte{}}
}

// Publish sends msg to every display. If sticky is non-empty, msg is stored
// under that key and replayed to displays that connect later.
func (h *Hub) Publish(msg []byte, sticky string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if sticky != "" {
		h.sticky[sticky] = msg
	}
	for ch := range h.displays {
		select {
		case ch <- msg:
		default:
		}
	}
}

// ClearSticky forgets the sticky message stored under key.
func (h *Hub) ClearSticky(key string) {
	h.mu.Lock()
	delete(h.sticky, key)
	h.mu.Unlock()
}

// AddDisplay registers a display. Sticky messages are queued first, in key order.
func (h *Hub) AddDisplay() (<-chan []byte, func()) {
	ch := make(chan []byte, displayBuffer)
	h.mu.Lock()
	keys := make([]string, 0, len(h.sticky))
	for k := range h.sticky {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, k := range keys {
		ch <- h.sticky[k]
	}
	h.displays[ch] = struct{}{}
	h.mu.Unlock()

	var once sync.Once
	remove := func() {
		once.Do(func() {
			h.mu.Lock()
			delete(h.displays, ch)
			h.mu.Unlock()
			close(ch)
		})
	}
	return ch, remove
}
