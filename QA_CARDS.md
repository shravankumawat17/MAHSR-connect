# MAHSR Connect — 7 Technical Q&A Cards for Judges

1. **Q: Why `sql.js` (WASM SQLite) instead of PostgreSQL or a cloud database?**
   **A:** Judging happens on laptops in a 12-hour offline finale. `sql.js` compiles SQLite to WebAssembly with zero native C++ build steps, zero external services, and zero API keys. `npm install && npm start` runs the full transactional database in under 30 seconds on Windows, macOS, or Linux.

2. **Q: How do you prevent two passengers from booking the same seat in a race condition?**
   **A:** Every seat hold (`POST /api/holds`) runs inside an atomic SQLite `BEGIN ... COMMIT` transaction checking `seat_occupancy` per `(date, runId, segmentIndex, coach, seat)`. If any segment is already booked or held by an unexpired `holdId`, the transaction rolls back and returns `409 Conflict`, while booking confirmation (`POST /api/bookings`) uses `idempotencyKey` so retries never double-book.

3. **Q: Why does a platform change (1 → 2) automatically update the boarding zone, map, and voice guide?**
   **A:** All screens read from a single revision-synced `TripSnapshot` (`GET /api/trips/:id`). When `platform_change` fires, the server increments `revision`, recomputes `zone` from the train `formation` and `platformZoneOrder` (keeping the passenger's booked coach/seat unchanged), and recalculates the Dijkstra step-free station path (`east → security → lift → gate → p2B`).

4. **Q: How does segment-based inventory work across intermediate stops?**
   **A:** Each service is split into consecutive track segments (e.g., `H1` has segment `0: BSR→SRT` and `1: SRT→ADI`). A passenger travelling `BSR→ADI` holds both segments atomically, whereas a `BSR→SRT` passenger only occupies segment `0`, allowing segment `1` to be sold separately without double-counting capacity.

5. **Q: How is the ticket QR pass secured offline?**
   **A:** On booking confirmation, the server signs `${bookingId}|${date}|${passengers}|${legs}` with **HMAC-SHA256** using `MAHSR_QR_SECRET` and encodes `{ bookingId, hmac, iat }` as JSON inside the QR code. Gate scanners (and the UI "Verify QR" button) call `GET /api/tickets/:id/verify` to recompute the HMAC and reject tampered payloads.

6. **Q: How do you handle Executive (`EC`) vs Chair Car (`CC`) layouts and fares?**
   **A:** `data/scenario.json` defines `EC` (`E1–E2`, 2+2 rows `1–5`, `A/C/D/F`, `2.0×` multiplier) and `CC` (`C1–C8`, 2+2 rows `11–18`, `A/B/C/D`, `1.0×` base). The server validates the class on `/seats`, `/holds`, and `/bookings`, computes fares server-side (`baseFare × fareMultiplier`), and stores `classId` per leg in `booking_legs`.

7. **Q: How does the app support accessibility and low-bandwidth / offline users?**
   **A:** A persistent header toolbar toggles High Contrast (`>= 7:1`), Font Scale (`16px` / `20px` / `24px`), and Step-Free routing (`localStorage`), while `prefers-reduced-motion` disables pulse and progress animations. All 4 languages (`EN/HI/MR/GU`) and rule-based voice/text planning work 100% offline without any LLM key.
