const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.MAHSR_DB_PATH = path.join(os.tmpdir(), 'mahsr-test-pc-' + process.pid + '.sqlite');
['mahsr.sqlite', 'mahsr.sqlite-wal', 'mahsr.sqlite-shm'].forEach((f) => {
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH + (f === 'mahsr.sqlite' ? '' : '-' + f.split('.').pop())); } catch (_) {}
});
require('../server.js'); // listens on :3000 after db ready
setTimeout(() => {
function req(p, m, b) {
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port: 3000, path: p, method: m, headers: b ? { 'Content-Type': 'application/json' } : {} }, (s) => { let d = ''; s.on('data', c => d += c); s.on('end', () => res({ status: s.statusCode, body: d })); });
    r.on('error', rej); if (b) r.write(JSON.stringify(b)); r.end();
  });
}
let fails = 0;
function check(label, cond, extra) { console.log((cond ? 'PASS' : 'FAIL') + ' ' + label + (extra ? ' :: ' + extra : '')); if (!cond) fails++; }
(async () => {
  const seats = [
    { serviceId: 'H1', segmentIndex: 0, coach: 'C2', seat: '12A', from: 'BSR', to: 'SRT', dep: '08:30', arr: '09:40', fare: 500 },
    { serviceId: 'H1', segmentIndex: 1, coach: 'C2', seat: '12A', from: 'SRT', to: 'ADI', dep: '09:43', arr: '11:00', fare: 700 },
  ];
  const h = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'sess1', seats, idempotencyKey: 'h-pc-1' });
  check('hold created', h.status === 200);
  const holdId = JSON.parse(h.body).holdId;
  const b = await req('/api/bookings', 'POST', { holdId, ownerSession: 'sess1', passengers: [{ name: 'Demo Passenger' }], idempotencyKey: 'bk-pc-1' });
  const bid = JSON.parse(b.body).bookingId;
  check('booking created', b.status === 200, bid);

  // Initial trip: platform 1, zone D
  const t0 = JSON.parse((await req('/api/trips/' + bid, 'GET')).body);
  check('initial platform 1', t0.platform === 1, JSON.stringify(t0.platform));
  check('initial zone D', t0.zone === 'D', t0.zone);
  check('ticket seat 12A', t0.legs.some((l) => l.seat === '12A' && l.coach === 'C2'));

  // Trigger platform change to platform 2
  const ev = await req('/api/demo/events', 'POST', { tripId: bid, type: 'platform_change', current: '2', previous: '1', serviceTime: '08:10' });
  check('event accepted', ev.status === 200, JSON.stringify(ev.body));
  const rev = JSON.parse(ev.body).revision;
  check('revision incremented', rev === 2, String(rev));

  // Trip after change: platform 2, zone B; seat still 12A
  const t1 = JSON.parse((await req('/api/trips/' + bid, 'GET')).body);
  check('revised platform 2', t1.platform === 2, JSON.stringify(t1.platform));
  check('revised zone B', t1.zone === 'B', t1.zone);
  check('seat still 12A after change', t1.legs.some((l) => l.seat === '12A' && l.coach === 'C2'));
  check('revision increased', t1.revision === 2, String(t1.revision));

  // Voice guide: revised platform
  const g = await req('/api/guide', 'POST', { intent: 'Which platform?', tripId: bid });
  const spoken = JSON.parse(g.body).spoken;
  check('voice reports platform 2', spoken.includes('Platform 2'), spoken);
  check('voice reports zone B', spoken.includes('Zone B'), spoken);

  // Reverse formation: platform 2 zone order => C2 index1 => 'B' still; test remove formation path conceptually via zone unconfirmed not applicable here.

  console.log(fails === 0 ? '\nALL PLATFORM-CHANGE API TESTS PASS' : '\n' + fails + ' FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
}, 1500);
