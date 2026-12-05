const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.MAHSR_DB_PATH = path.join(os.tmpdir(), 'mahsr-test-grp-' + process.pid + '.sqlite');
['mahsr.sqlite', 'mahsr.sqlite-wal', 'mahsr.sqlite-shm'].forEach((f) => {
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH + (f === 'mahsr.sqlite' ? '' : '-' + f.split('.').pop())); } catch (_) {}
});
require('../server.js');

setTimeout(() => {
  (async () => {
    function req(p, m, b) {
      return new Promise((res, rej) => {
        const r = http.request({ host: '127.0.0.1', port: 3000, path: p, method: m, headers: b ? { 'Content-Type': 'application/json' } : {} }, (s) => { let d = ''; s.on('data', c => d += c); s.on('end', () => res({ status: s.statusCode, body: d })); });
        r.on('error', rej); if (b) r.write(JSON.stringify(b)); r.end();
      });
    }
    let fails = 0;
    function check(label, cond, extra) { console.log((cond ? 'PASS' : 'FAIL') + ' ' + label + (extra ? ' :: ' + extra : '')); if (!cond) fails++; }

    const legsOf = (j) => j.legs.map((l) => l.serviceId).join('->');

    let r = await req('/api/search?from=BSR&to=ADI&mode=bullet&party=3', 'GET');
    check('search party 3 ok', r.status === 200);
    const h1 = JSON.parse(r.body).journeys.find((j) => legsOf(j) === 'H1');
    check('H1 direct present for party 3', !!h1, JSON.stringify(JSON.parse(r.body).journeys.map(legsOf)));
    check('H1 capacity >= 3 for party', h1 && h1.capacity >= 3, String(h1 && h1.capacity));

    const seats = [];
    for (const s of ['11A', '11B', '11C']) {
      seats.push({ serviceId: 'H1', segmentIndex: 0, coach: 'C2', seat: s, from: 'BSR', to: 'SRT', dep: '08:30', arr: '09:40' });
      seats.push({ serviceId: 'H1', segmentIndex: 1, coach: 'C2', seat: s, from: 'SRT', to: 'ADI', dep: '09:43', arr: '11:00' });
    }
    const h = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'grp-1', seats: seats, idempotencyKey: 'idem-grp-1' });
    check('multi-seat hold created', h.status === 200, h.body.slice(0, 80));
    const holdId = JSON.parse(h.body).holdId;

    const b = await req('/api/bookings', 'POST', { holdId, ownerSession: 'grp-1', passengers: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }], idempotencyKey: 'bk-grp-1' });
    check('group booking created', b.status === 200, b.body.slice(0, 80));
    const bid = JSON.parse(b.body).bookingId;

    const t = await req('/api/trips/' + bid, 'GET');
    const trip = JSON.parse(t.body);
    check('trip snapshot ok', t.status === 200);
    check('3 seats per leg', trip.legs.every((l) => l.coach === 'C2' && /^11[ABC]$/.test(l.seat)), JSON.stringify(trip.legs));
    check('6 legs (3 seats x 2 segments)', trip.legs.length === 6, String(trip.legs.length));
    check('server total 1200 per seat, 3600 total', trip.legs.reduce((a, l) => a + l.fare, 0) === 3600, String(trip.legs.reduce((a, l) => a + l.fare, 0)));

    const h2 = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'grp-2', seats: seats });
    check('race hold rejected 409', h2.status === 409, h2.body.slice(0, 80));

    const b2 = await req('/api/bookings', 'POST', { holdId, ownerSession: 'grp-1', passengers: [{ name: 'P1' }, { name: 'P2' }, { name: 'P3' }], idempotencyKey: 'bk-grp-1' });
    check('idempotent retry returns same booking', b2.status === 200 && JSON.parse(b2.body).retried === true && JSON.parse(b2.body).bookingId === bid, b2.body.slice(0, 100));

    console.log(fails === 0 ? '\nALL GROUP HOLD TESTS PASS' : '\n' + fails + ' GROUP HOLD TESTS FAILED');
    process.exit(fails === 0 ? 0 : 1);
  })().catch(e => { console.error(e); process.exit(1); });
}, 1500);
