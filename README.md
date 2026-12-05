# MAHSR Connect

Local-first passenger journey web application for the **Mumbai–Ahmedabad High-Speed Rail (MAHSR)** corridor (NavUtkarsh × Leo Hackathon PS1). Built with React, TypeScript, Vite, Express, and `sql.js` (pure-JS SQLite — no native build, no API keys, no paid services).

---

## Features

- **12-Station Corridor & Multilingual UI**: Full Mumbai BKC (`M`) → Sabarmati (`SBR`) 12-station corridor with `EN / HI / MR / GU` UI translations and Web Speech TTS (`en-IN` / `hi-IN` / `mr-IN` / `gu-IN`). Bookable demo segments cover `BSR` (Boisar), `SRT` (Surat), and `ADI` (Ahmedabad), with all other pairs marked **Planning only**.
- **Multi-Class Seat Selection (`EC` / `CC`)**: Executive Chair Car (`E1–E2`, 2×2 rows 1–5, 2.0× fare) and Chair Car (`C1–C8`, 2×2 rows 11–18, 1.0× base fare) with atomic multi-leg holds and idempotent booking.
- **HMAC-SHA256 QR Verification**: Ticket QR encodes `{ bookingId, hmac, iat }` JSON signed with `MAHSR_QR_SECRET` and verified via `GET /api/tickets/:id/verify`.
- **Journey Mode Telemetry & Vertical Timeline**: Live speed (`300 km/h` cruise / `320 km/h` max), distance remaining (`508 km` corridor), and 12-station vertical timeline with `prefers-reduced-motion` support.
- **Appearance and accessibility**: Light is the default theme. Settings includes Dark and System themes, text size (`16px` / `20px` / `24px`), and reduced motion. The header includes a Step-Free routing toggle. Preferences are saved in `localStorage`.

---

## Architecture (100% Offline, Zero External Dependencies)

```mermaid
flowchart LR
  subgraph Client["React 18 + TypeScript + Vite 6 (Offline SPA)"]
    UI["Search / Results / SeatSelection / Review"]
    Trip["Ticket (QR) / MyTrip / StationBoarding / Onboard / Arrival"]
    Ctx["AppContext (Revision Sync, A11y, i18n, TTS)"]
    UI --> Ctx
    Trip --> Ctx
  end

  subgraph Server["Node + Express Single-Origin Server (:3000)"]
    API["REST API (/api/search, /seats, /holds, /bookings, /tickets/:id/verify, /trips/:id)"]
    Sim["Shared Simulation Clock + Dijkstra Station Graph + HMAC-SHA256"]
    Prov["data/provider.js (Deterministic Fixtures)"]
    API --> Sim
    API --> Prov
  end

  subgraph Storage["In-Process Persistence"]
    WASM["sql.js (WASM SQLite)"]
    Disk[("data/mahsr.sqlite")]
    JSON[("data/scenario.json")]
    WASM <--> Disk
    Prov --> JSON
  end

  Ctx <-->|"JSON / HTTP (localhost:3000)"| API
  Sim <-->|"Atomic Transactions"| WASM
```

---

## Launch Steps

> **Tested environment**: Node.js `v24.18.0`, npm `11.16.0` (Windows PowerShell).

```bash
npm ci
npm run check:type
npm start
```

- **Production server**: `npm start` builds `dist/` and serves both the UI and `/api/*` from **http://localhost:3000**.
- **Development mode**: `npm run dev` runs Express (`:3000`) and Vite (`:5173`, proxying `/api` to `:3000`) on a single origin.
- **Tests**: `npm test` runs `tests/run.js` (isolated temporary DB via `MAHSR_DB_PATH` so `data/mahsr.sqlite` is preserved). `npm run qr:test` runs the independent QR decoder check.

---

## Demo Date & Scenario Reset

- **Golden path replay**: once a trip exists, open `/ticket/<bookingId>?demo=full` to auto-advance the full `08:00 → 11:05` event sequence. A **🎬 Demo Mode** badge appears whenever a sample trip is active.
- **Default demo date**: `2027-01-29` (`Asia/Kolkata` / IST), starting clock `07:35`.
- **Available dates**: `2027-01-28` (H1 sold out), `2027-01-29` (default), `2027-01-30`.
- **Resetting the demo world**:
  - **UI**: Open the **Demo** drawer (collapsed at top) and click **Reset** (calls `POST /api/demo/reset` after confirmation).
  - **CLI**: Run `npm run reset` to remove `data/mahsr.sqlite` (`-wal`/`-shm`), then `npm start` to re-seed from `data/scenario.json`.

### Deployment Storage Limitations

`render.yaml` deploys as a Node web service (`npm ci && npm run build`, `npm start`). Because persistence uses a local SQLite file (`data/mahsr.sqlite` via `sql.js`), **storage on Render and similar container platforms is ephemeral**: bookings, holds, and demo state reset whenever the container restarts or redeploys unless a persistent disk is attached and `MAHSR_DB_PATH` points to it.

#### Vercel (static client + serverless API)

Vercel serves the Vite build from `dist/` and routes `/api/*` to `api/handler.js`, which runs the same Express app from `server.js` as a serverless function. `vercel.json` also adds the SPA fallback so deep links work. Two constraints apply:

- The SQLite store is written to `/tmp/mahsr.sqlite` (Vercel's filesystem is read-only elsewhere), so it is **per-instance and ephemeral** — a cold start reseeds the demo. This is fine for a walkthrough, but use Render with a persistent disk if bookings must survive.
- Vercel's **Root Directory must be the repository root**, not `client/`, so it can see `api/`, `data/`, `server.js`, and `vercel.json`.


---

## Simulation Boundaries

All data is wholly simulated from `data/scenario.json` via `data/provider.js`:
- **Synthetic timetable & inventory**: 12 corridor stations (`M` Mumbai BKC → `SBR` Sabarmati), 3 playable bookable stations (`BSR` Boisar, `SRT` Surat, `ADI` Ahmedabad; other pairs marked `planning_only`), 61-day calendar window (`2027-01-28`..`2027-03-29`), and fictional bullet/regular services (`H1`–`H9`, `R1`–`R3`).
- **No real payments**: The confirmation dialog displays a simulated UPI QR / Card / NetBanking checkout; **Simulate payment** completes the demo booking. The issued ticket QR encodes signed JSON `{ bookingId, hmac, iat }` verified via `/api/tickets/:id/verify`.
- **No continuous GPS or live operator feed**: Train progress, speed (`300 km/h` cruise), and distance remaining are driven by the shared simulation clock. Indoor position uses selected station landmarks; external cab handoff opens `https://www.rapido.bike/` with estimated fares only.

---

## API Contract

See [contracts.md](contracts.md) for full request/response schemas, units, IST date rules, revision semantics, and `400`/`409` error contracts across `GET /api/scenario`, `/api/stations`, `/api/search`, `/api/runs/:id/seats`, `/api/trips/:id`, `/api/trips/:id/events`, and `POST /api/holds`, `/api/bookings`, `/api/guide`, `/api/demo/events`, `/api/demo/reset`.

---

## Comparison with Existing Systems

Based on `submission.md` references:
- **DB Navigator** ([reference](https://int.bahn.de/en/booking-information/db-navigator)) documents coach sequences, journey notifications, and alternative travel options.
- **Google Maps** ([reference](https://support.google.com/maps/answer/6396990?hl=en)) documents accessible public-transport routing.
- **MAHSR Connect** demonstrates a unified, single-trip state loop in the MAHSR scenario: contextual door-to-door planning, atomic segment inventory, booked coach/seat, step-free station wayfinding (recomputing Platform 1 Zone D → Platform 2 Zone B on platform change), and scripted journey alerts all update from one persisted trip revision.

---

## PS1 A–G Implementation Checklist

| Group | PS1 Requirement | Status | Observed Implementation |
|---|---|---|---|
| **A** | Journey Planner | Implemented | Direct & 1-change Surat routes (`H1`–`H3`, `R1`–`R2`), 12-min interchange, soft/strict budget (`rail`/`door`), fastest/cheapest/effort sort, first/last-mile feeders, rule-based `HelpMePlan`. |
| **B** | Ticket & Seat Booking | Implemented | Per-segment seat availability (`/api/runs/:id/seats`), atomic SQLite holds (10-min TTL), idempotent confirmation, simulated payment dialog, independent QR ticket (`Ticket.tsx`). |
| **C** | Live Train Status | Implemented | Simulated scenario clock, SVG route progress (`RouteMap.tsx`), current section, next stop, ETA, and `+5` min delay persistence. |
| **D** | Platform & Boarding | Implemented | Coach-to-zone mapping from `formation` and `platformZoneOrder` (`StationBoarding.tsx`), platform change 1→2 shifting `C2` from Zone `D` to `B`, boarding open/close window. |
| **E** | Station Navigation | Implemented | Dijkstra shortest-path station graph (`East entrance → Security → Lift/Stairs → Gate → Zone → Coach → Seat`), step-free toggle, lift-closed assistance fallback, POI nodes. |
| **F** | Journey Mode | Implemented | Explicit `board` transition (`Onboard.tsx`), live section/ETA, arrival guidance to `Exit 2, Bay B` (`Arrival.tsx`), onward bus/cab handoff, planning-only disruption alternatives. |
| **G** | Smart Notifications | Implemented | Scripted `Next event` progression (`08:00` reminder, `08:05` boarding, `08:10` platform change, `10:55` approaching, `11:05` arrival) deduplicated by `eventId` and `revision` (`Alerts.tsx`). |

---

## Verification

- **Type-check (`npm run check:type`)**: Passed (`0` TypeScript errors)
- **Production build (`npm run build`)**: Passed (`vite build` succeeded)
- **Automated tests (`npm test`)**: Passed (`6/6` test files passed, `0` failed)
- **QR HMAC-SHA256 verification (`npm run qr:test`)**: Passed (validates JSON QR payload, `/api/tickets/:id/verify` `valid: true`, tampered HMAC `valid: false`, and `404` for unknown booking)
- **Live HTTP verification (`http://localhost:3000`)**: Verified `/api/health`, 12 stations, `M->SBR` `planning_only`, and `BSR->ADI` bookable journeys.
- **Technical Q&A**: See [QA_CARDS.md](QA_CARDS.md) for 7 judge-ready technical Q&A cards.
