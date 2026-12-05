const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
// Isolated test DB: never touch the demo app DB (data/mahsr.sqlite must survive test runs).
process.env.MAHSR_DB_PATH = path.join(os.tmpdir(), 'mahsr-test-server-' + process.pid + '.sqlite');
['mahsr.sqlite', 'mahsr.sqlite-wal', 'mahsr.sqlite-shm'].forEach((f) => {
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH); } catch (_) {}
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH + '-wal'); } catch (_) {}
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH + '-shm'); } catch (_) {}
});
require('../server.js'); // listens on :3000
setTimeout(() => {
  (async () => {
    function req(path, method, body) {
      return new Promise((resolve, reject) => {
        const r = http.request({
          host: '127.0.0.1', port: 3000, path, method,
          headers: body ? { 'Content-Type': 'application/json' } : {},
        }, (res) => {
          let d = ''; res.on('data', c => d += c); res.on('end', () => resolve({ status: res.statusCode, body: d }));
        }); r.on('error', reject); if (body) r.write(JSON.stringify(body)); r.end();
      });
    }
    let fails = 0;
    function check(label, cond, extra) {
      console.log((cond ? 'PASS' : 'FAIL') + ' ' + label + (extra ? ' :: ' + extra : ''));
      if (!cond) fails++;
    }
    try {
      const s = await req('/api/runs/H1/seats?from=BSR&to=ADI', 'GET');
      check('seats ok', s.status === 200);
      const seats = JSON.parse(s.body);
      check('seats has C2', seats.availability.some((c) => c.coach === 'C2'));
      const c2 = seats.availability.find((c) => c.coach === 'C2');
      const s12a = c2.seats.find((x) => x.label === '12A');
      check('12A free', !!s12a && s12a.free);

      const journeySeats = [
        { serviceId: 'H1', segmentIndex: 0, coach: 'C2', seat: '12A', from: 'BSR', to: 'SRT', dep: '08:30', arr: '09:40', fare: 500 },
        { serviceId: 'H1', segmentIndex: 1, coach: 'C2', seat: '12A', from: 'SRT', to: 'ADI', dep: '09:43', arr: '11:00', fare: 700 },
      ];

      const h = await req('/api/holds', 'POST', {
        journeyId: 'H1', revision: 1, ownerSession: 'sess1', seats: journeySeats,
      });
      check('hold created', h.status === 200, h.body.slice(0, 100));
      const holdId = JSON.parse(h.body).holdId;

      const b = await req('/api/bookings', 'POST', {
        holdId, ownerSession: 'sess1', passengers: [{ name: 'Demo Passenger' }],
        idempotencyKey: 'idem-1',
      });
      check('booking1 created', b.status === 200, b.body.slice(0, 120));
      const bookingId = JSON.parse(b.body).bookingId;
      check('bookingId present', !!bookingId);

      const h2 = await req('/api/holds', 'POST', {
        journeyId: 'H1', revision: 1, ownerSession: 'sess2', seats: journeySeats,
      });
      check('hold2 conflict', h2.status === 409, h2.body.slice(0, 100));

      const b2 = await req('/api/bookings', 'POST', {
        holdId, ownerSession: 'sess1', passengers: [{ name: 'Demo Passenger' }],
        idempotencyKey: 'idem-1',
      });
      check('booking retry same', b2.status === 200 && JSON.parse(b2.body).retried === true, b2.body.slice(0, 120));

      const t = await req('/api/trips/' + bookingId, 'GET');
      check('trip snapshot', t.status === 200, t.body.slice(0, 150));
      const trip = JSON.parse(t.body);
      check('trip seat 12A retained', trip.legs.some((l) => l.seat === '12A' && l.coach === 'C2'));
      check('trip legs present', trip.legs.length === 2);

      const ev = await req('/api/trips/' + bookingId + '/events', 'GET');
      check('events endpoint', ev.status === 200);

      const g = await req('/api/guide', 'POST', { intent: 'Which platform?', tripId: bookingId });
      check('guide platform', g.status === 200, JSON.parse(g.body).spoken.slice(0, 80));
    } catch (e) {
      console.error('ERROR', e.message); fails++;
    }
    console.log(fails === 0 ? '\nALL SERVER TESTS PASS' : '\n' + fails + ' SERVER TESTS FAILED');
    process.exit(fails === 0 ? 0 : 1);
  })().catch(e => { console.error(e); process.exit(1); });
}, 1500);
