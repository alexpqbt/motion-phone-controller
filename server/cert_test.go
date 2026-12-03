package main

import (
	"crypto/ecdsa"
	"net"
	"slices"
	"testing"
	"time"
)

func containsIP(list []net.IP, ip net.IP) bool {
	for _, x := range list {
		if x.Equal(ip) {
			return true
		}
	}
	return false
}

func TestGenerateCertSANs(t *testing.T) {
	ip := net.ParseIP("192.168.1.14")
	_, leaf, err := GenerateCert([]net.IP{ip}, 13*24*time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if !containsIP(leaf.IPAddresses, ip) || !containsIP(leaf.IPAddresses, net.ParseIP("127.0.0.1")) {
		t.Fatalf("IP SANs = %v", leaf.IPAddresses)
	}
	if !slices.Contains(leaf.DNSNames, "localhost") {
		t.Fatalf("DNS SANs = %v", leaf.DNSNames)
	}
	if _, ok := leaf.PublicKey.(*ecdsa.PublicKey); !ok {
		t.Fatal("not ECDSA")
	}
	if d := leaf.NotAfter.Sub(leaf.NotBefore); d > 14*24*time.Hour {
		t.Fatalf("validity %v > 14d", d)
	}
}

func TestGenerateCertNoLANIPs(t *testing.T) {
	_, leaf, err := GenerateCert(nil, 13*24*time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if !containsIP(leaf.IPAddresses, net.ParseIP("127.0.0.1")) {
		t.Fatal("missing loopback SAN")
	}
}

func TestLocalIPv4sExcludesLoopback(t *testing.T) {
	for _, ip := range LocalIPv4s() {
		if ip.IsLoopback() || ip.To4() == nil {
			t.Fatalf("bad ip %v", ip)
		}
	}
}
