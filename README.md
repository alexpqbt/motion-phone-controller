# Motion Flight Controller

<img width="1600" height="900" alt="image" src="https://github.com/user-attachments/assets/66782ab6-885a-4a5c-ae91-5c0d741dffc2" />

An Android phone's motion sensors control a 3D object in a desktop browser,
with nothing installed on the phone. Milestone 1 shows a phone-shaped box that
mirrors the phone's orientation, along with live sensor and latency panels.

## Requirements

- Go 1.27 or later
- pnpm 12 (with Node 24)
- The phone and the PC on the same Wi-Fi network
- Android Chrome on the phone

## Build and run

```sh
cd web
pnpm install
pnpm build          # writes server/static/dist
cd ../server
go run .
```

The server prints two URLs:

```
Desktop: http://localhost:8080/
Phone:   https://<lan-ip>:8443/phone
```

1. Open the desktop URL in a browser on the PC.
2. Scan the QR code shown on that page with the phone.
3. The phone shows a certificate warning, because the certificate is
   self-signed and generated at startup. Tap **Advanced → Proceed**.
4. Tap **Start** on the phone.

First-run prompts:

- **Windows Firewall** asks to allow the server. Allow it on **Private
  networks**.
- **The phone's certificate warning** comes back after each server restart,
  because the server generates a new certificate every time it starts.

If the QR code shows the wrong IP (for example, a virtual network adapter),
the server prints every other address it found as `Also reachable at …`. Type
one of those on the phone instead.

## Controls

- **Align heading** (or the **Space** key): hold the phone the way you face
  the monitor and press it. The box turns so the phone's top edge (or its
  back, when you hold the phone upright) points into the screen. Tilt is
  always the measured tilt; only the heading is adjusted. Alignment also
  happens automatically when the phone connects.
- **Smoothing slider:** 0 means no smoothing. Set it to 0 when measuring
  latency.

## Sensors

The phone page captures every motion source that Android Chrome exposes:

- `deviceorientation` and `deviceorientationabsolute`
- `devicemotion` (acceleration, acceleration including gravity, rotation rate)
- the Generic Sensor API: Accelerometer, LinearAccelerationSensor,
  GravitySensor, Gyroscope, AbsoluteOrientationSensor and
  RelativeOrientationSensor

Magnetometer and AmbientLightSensor need
`chrome://flags/#enable-generic-sensor-extra-classes` turned on on the phone.
Without that flag they are listed as unavailable.

## Development

```sh
cd server && go test ./...     # server tests
cd web && pnpm test            # frontend tests
cd web && pnpm dev             # desktop page with hot reload at http://localhost:5173
                               # (needs the Go server running; the phone still uses :8443)
```

Layout:

- `server/`: Go server (HTTPS for the phone, HTTP for the desktop, WebSocket
  relay, QR code)
- `web/`: Vite + TypeScript frontend
  - `src/phone`: sensor capture
  - `src/desktop`: cube and panels
  - `src/shared`: protocol and transport

## M2 decision

Pending. This needs the manual phone check:

1. Set smoothing to 0.
2. Read the latency panel.

M2 (moving samples to WebTransport datagrams) is needed if the estimated
transport latency at p95 is above 30 ms, or if the cube visibly lags the
phone.

In the local simulated-phone test over loopback (no Wi-Fi), the maximum round
trip was 1.3 ms.
