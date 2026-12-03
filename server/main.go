package main

import (
	"crypto/tls"
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"
)

//go:embed all:static
var embedded embed.FS

func main() {
	httpsAddr := flag.String("https", "0.0.0.0:8443", "HTTPS listen address (phone)")
	httpAddr := flag.String("http", "127.0.0.1:8080", "HTTP listen address (desktop)")
	flag.Parse()

	assets, err := fs.Sub(embedded, "static/dist")
	if err != nil {
		log.Fatal(err)
	}

	ips := LocalIPv4s()
	cert, _, err := GenerateCert(ips, 13*24*time.Hour)
	if err != nil {
		log.Fatal(err)
	}

	port := *httpsAddr
	if i := strings.LastIndex(port, ":"); i >= 0 {
		port = port[i+1:]
	}
	phoneURL := "https://localhost:" + port + "/phone"
	if len(ips) == 0 {
		fmt.Println("warning: no LAN IPv4 found; phone cannot connect")
	} else {
		phoneURL = "https://" + ips[0].String() + ":" + port + "/phone"
		for _, ip := range ips[1:] {
			fmt.Printf("Also reachable at https://%s:%s/phone\n", ip, port)
		}
	}

	mux := NewMux(NewHub(), phoneURL, assets)
	fmt.Printf("Desktop: http://localhost%s/\n", (*httpAddr)[strings.LastIndex(*httpAddr, ":"):])
	fmt.Printf("Phone:   %s\n", phoneURL)

	errs := make(chan error, 2)
	go func() {
		srv := &http.Server{Addr: *httpsAddr, Handler: mux, TLSConfig: &tls.Config{Certificates: []tls.Certificate{cert}}}
		errs <- srv.ListenAndServeTLS("", "")
	}()
	go func() {
		errs <- http.ListenAndServe(*httpAddr, mux)
	}()
	log.Fatal(<-errs)
}
