# Motion Phone Controller

<img width="1600" height="900" alt="image" src="https://github.com/user-attachments/assets/66782ab6-885a-4a5c-ae91-5c0d741dffc2" />

Control a 3D object in a desktop browser with an Android phone's motion
sensors. Nothing is installed on the phone. The desktop page shows a
phone-shaped box that mirrors the phone's orientation, plus live sensor and
latency panels.

## Requirements

- Go 1.27 or later
- pnpm 12 with Node 24
- Phone and PC on the same Wi-Fi network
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
2. Scan the QR code on that page with the phone.
3. Accept the certificate warning on the phone (**Advanced → Proceed**). The
   certificate is self-signed and generated at startup.
4. Tap **Start** on the phone.

### First-run prompts

- **Windows Firewall:** allow the server on **Private networks**.
- **Phone certificate warning:** appears again after every server restart,
  because a new certificate is generated each time.

### Wrong IP in the QR code

If the QR code shows an unreachable address (for example, a virtual network
adapter), use one of the addresses the server prints as `Also reachable at …`
and type it on the phone.

## Controls

- **Align heading** (or **Space**): hold the phone the way you face the
  monitor and press it. The box rotates so the phone's top edge (or its back,
  when held upright) points into the screen. Only the heading changes; tilt
  always reflects the measured value. Alignment also runs automatically when
  the phone connects.
- **Smoothing slider:** 0 disables smoothing. Use 0 when measuring latency.

## Sensors

The phone page captures every motion source Android Chrome exposes:

- `deviceorientation` and `deviceorientationabsolute`
- `devicemotion` (acceleration, acceleration including gravity, rotation rate)
- Generic Sensor API: Accelerometer, LinearAccelerationSensor, GravitySensor,
  Gyroscope, AbsoluteOrientationSensor, RelativeOrientationSensor

Magnetometer and AmbientLightSensor require
`chrome://flags/#enable-generic-sensor-extra-classes` on the phone; without
it they are listed as unavailable.

## Development

```sh
cd server && go test ./...     # server tests
cd web && pnpm test            # frontend tests
cd web && pnpm dev             # desktop page with hot reload at http://localhost:5173
                               # (requires the Go server; the phone still uses :8443)
```

### Layout

- `server/`: Go server (HTTPS for the phone, HTTP for the desktop, WebSocket
  relay, QR code)
- `web/`: Vite + TypeScript frontend
  - `src/phone`: sensor capture
  - `src/desktop`: box and panels
  - `src/shared`: protocol and transport
