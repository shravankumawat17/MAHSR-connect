const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.MAHSR_DB_PATH = path.join(os.tmpdir(), 'mahsr-test-bk-' + process.pid + '.sqlite');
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

    const mkSeat = (serviceId, segmentIndex, coach, s, from, to, dep, arr) => ({ serviceId, segmentIndex, coach, seat: s, from, to, dep, arr });

    const legsOf = (j) => j.legs.map((l) => l.serviceId).join('->');

    let r = await req('/api/search?from=BSR&to=ADI&mode=bullet&party=1', 'GET');
    check('search ok', r.status === 200);
    const bullet = JSON.parse(r.body).journeys;
    check('H1 direct present', bullet.some((j) => legsOf(j) === 'H1'), JSON.stringify(bullet.map(legsOf)));
    check('infeasible H2->H1 removed', !bullet.some((j) => legsOf(j) === 'H2->H1'), JSON.stringify(bullet.map(legsOf)));
    check('journeys carry capacity', bullet.every((j) => typeof j.capacity === 'number'), JSON.stringify(bullet.map((j) => j.capacity)));

    r = await req('/api/search?from=BSR&to=ADI&mode=both&party=1', 'GET');
    const both = JSON.parse(r.body).journeys;
    check('H2->H3 connecting present', both.some((j) => legsOf(j) === 'H2->H3'), JSON.stringify(both.map(legsOf)));
    const h2h3 = both.find((j) => legsOf(j) === 'H2->H3');
    check('H2->H3 interchange 20 min', h2h3 && h2h3.interchange === 20, h2h3 ? String(h2h3.interchange) : '-');
    check('H2->H3 total 980', h2h3 && h2h3.fare === 980, h2h3 ? String(h2h3.fare) : '-');

    const svcSeats = await req('/api/runs/H1/seats?from=BSR&to=ADI', 'GET');
    const avail = JSON.parse(svcSeats.body).availability;
    const allSeats = [];
    avail.forEach((c) => c.seats.forEach((s) => { if (s.free) allSeats.push(mkSeat('H1', 0, c.coach, s.label, 'BSR', 'SRT', '08:30', '09:40')); }));
    check('block seats available', allSeats.length > 0, String(allSeats.length));
    const c2seg0 = allSeats.filter((s) => s.coach === 'C2');
    const h = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'blocker', seats: c2seg0 });
    check('blocker hold created', h.status === 200, h.body.slice(0, 80));
    r = await req('/api/search?from=BSR&to=ADI&mode=bullet&party=1', 'GET');
    const after = JSON.parse(r.body).journeys;
    const h1 = after.find((j) => legsOf(j) === 'H1');
    check('H1 capacity dropped after block', h1 && h1.capacity < 8, String(h1 && h1.capacity));

    const journeySeats = [
      mkSeat('H1', 0, 'C1', '11A', 'BSR', 'SRT', '08:30', '09:40'),
      mkSeat('H1', 1, 'C1', '11A', 'SRT', 'ADI', '09:43', '11:00'),
    ];
    const hold = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'sess-c1', seats: journeySeats, idempotencyKey: 'idem-c1-1' });
    check('hold C1/11A created', hold.status === 200, hold.body.slice(0, 80));
    const holdId = JSON.parse(hold.body).holdId;
    const b = await req('/api/bookings', 'POST', { holdId, ownerSession: 'sess-c1', passengers: [{ name: 'Aravind Mehta' }], idempotencyKey: 'bk-c1-1' });
    check('booking C1/11A created', b.status === 200, b.body.slice(0, 80));
    const bid = JSON.parse(b.body).bookingId;
    const t = await req('/api/trips/' + bid, 'GET');
    const trip = JSON.parse(t.body);
    check('trip snapshot ok', t.status === 200);
    check('seat 11A on C1 retained', trip.legs.every((l) => l.coach === 'C1' && l.seat === '11A'), JSON.stringify(trip.legs));
    check('zone C for C1 on platform 1', trip.zone === 'C', trip.zone);
    check('server-priced fares 500 and 700', trip.legs[0].fare === 500 && trip.legs[1].fare === 700, JSON.stringify(trip.legs.map((l) => l.fare)));
    check('total fare 1200', trip.legs.reduce((a, l) => a + l.fare, 0) === 1200);

    const h2 = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'sess-c2', seats: journeySeats });
    check('race hold rejected 409', h2.status === 409, h2.body.slice(0, 80));
    const b2 = await req('/api/bookings', 'POST', { holdId, ownerSession: 'sess-c1', passengers: [{ name: 'Aravind Mehta' }], idempotencyKey: 'bk-c1-1' });
    check('idempotent retry returns same booking', b2.status === 200 && JSON.parse(b2.body).retried === true && JSON.parse(b2.body).bookingId === bid, b2.body.slice(0, 100));

    const ev = await req('/api/demo/events', 'POST', { tripId: bid, type: 'platform_change', current: '2', previous: '1', serviceTime: '08:10' });
    check('platform change accepted', ev.status === 200, JSON.stringify(ev.body));
    const rev = JSON.parse(ev.body).revision;
    check('revision incremented', rev === 2, String(rev));
    const t1 = await req('/api/trips/' + bid, 'GET');
    const t1j = JSON.parse(t1.body);
    check('platform 2', t1j.platform === 2, JSON.stringify(t1j.platform));
    check('zone A for C1 on platform 2', t1j.zone === 'A', t1j.zone);
    check('seat still 11A', t1j.legs.every((l) => l.seat === '11A'), JSON.stringify(t1j.legs));
    const g = await req('/api/guide', 'POST', { intent: 'Which platform?', tripId: bid });
    const spoken = JSON.parse(g.body).spoken;
    check('voice reports platform 2', spoken.includes('Platform 2'), spoken);
    check('voice reports zone A', spoken.includes('Zone A'), spoken);
    const gs = await req('/api/guide', 'POST', { intent: 'Where is my seat?', tripId: bid });
    const spokenSeat = JSON.parse(gs.body).spoken;
    check('voice reports seat 11A', spokenSeat.includes('seat 11A'), spokenSeat);

    const d = await req('/api/demo/events', 'POST', { tripId: bid, type: 'delay_minutes', current: '5', serviceTime: '09:30' });
    check('delay event accepted', d.status === 200, JSON.stringify(d.body));
    const t2 = await req('/api/trips/' + bid, 'GET');
    const t2j = JSON.parse(t2.body);
    check('delayMinutes persisted', t2j.delayMinutes === 5, JSON.stringify(t2j.delayMinutes));

    const expHold = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'sess-exp', seats: [mkSeat('H1', 0, 'C3', '14D', 'BSR', 'SRT', '08:30', '09:40')], ttlMinutes: 0 });
    const expId = JSON.parse(expHold.body).holdId;
    const expB = await req('/api/bookings', 'POST', { holdId: expId, ownerSession: 'sess-exp', passengers: [{ name: 'X' }], idempotencyKey: 'bk-exp-1' });
    check('expired hold rejected', expB.status === 409, expB.body.slice(0, 80));
    const freeAgain = await req('/api/search?from=BSR&to=ADI&mode=bullet&party=1', 'GET');
    const h1b = JSON.parse(freeAgain.body).journeys.find((j) => legsOf(j) === 'H1');
    check('capacity recovers after expiry', h1b && h1b.capacity === 2, String(h1b && h1b.capacity));

    // soft budget target ₹1,000: H1 (₹1,200) over target → exception info; H2→H3 (₹980) within budget → no exception
    const soft = await req('/api/search?from=BSR&to=ADI&mode=bullet&party=1&budgetTarget=1000', 'GET');
    const softJourneys = JSON.parse(soft.body).journeys;
    const h1Soft = softJourneys.find((j) => legsOf(j) === 'H1');
    const h2h3Soft = softJourneys.find((j) => legsOf(j) === 'H2->H3');
    check('soft target: H1 over target has exception info', h1Soft && !!h1Soft.exception, JSON.stringify(h1Soft && h1Soft.exception));
    check('soft target: H1 exception extraCost ₹200', h1Soft && h1Soft.exception && h1Soft.exception.extraCost === 200, h1Soft && h1Soft.exception ? String(h1Soft.exception.extraCost) : '-');
    check('soft target: H1 exception timeSaved 75 min', h1Soft && h1Soft.exception && h1Soft.exception.timeSaved === 75, h1Soft && h1Soft.exception ? String(h1Soft.exception.timeSaved) : '-');
    check('soft target: H2→H3 within budget, no exception', h2h3Soft && !h2h3Soft.exception, h2h3Soft ? String(!!h2h3Soft.exception) : '-');

    // strict budget ceiling ₹1,000: H1 (₹1,200) excluded; H2→H3 (₹980) present
    const strict = await req('/api/search?from=BSR&to=ADI&mode=bullet&party=1&budget=1000', 'GET');
    const strictJourneys = JSON.parse(strict.body).journeys;
    check('strict ceiling: H1 excluded', !strictJourneys.find((j) => legsOf(j) === 'H1'), JSON.stringify(strictJourneys.map(legsOf)));
    check('strict ceiling: H2→H3 present', !!strictJourneys.find((j) => legsOf(j) === 'H2->H3'), JSON.stringify(strictJourneys.map(legsOf)));

    // Multi-class EC + CC test
    const ccSeatsRes = await req('/api/runs/H1/seats?from=BSR&to=ADI&class=CC', 'GET');
    const ccSeats = JSON.parse(ccSeatsRes.body);
    check('CC has 8 coaches C1-C8', ccSeats.formation && ccSeats.formation.length === 8 && ccSeats.formation[0] === 'C1' && ccSeats.formation[7] === 'C8');
    check('CC has 8 rows (11..18)', ccSeats.seatLayout && ccSeats.seatLayout.rows.length === 8);

    const ecSeatsRes = await req('/api/runs/H1/seats?from=BSR&to=ADI&class=EC', 'GET');
    const ecSeats = JSON.parse(ecSeatsRes.body);
    check('EC has 2 coaches E1-E2', ecSeats.formation && ecSeats.formation.length === 2 && ecSeats.formation[0] === 'E1' && ecSeats.formation[1] === 'E2');
    check('EC has 5 rows & A/C/D/F letters', ecSeats.seatLayout && ecSeats.seatLayout.rows.length === 5 && ecSeats.seatLayout.letters.join(',') === 'A,C,D,F');

    const invalidClassRes = await req('/api/runs/H1/seats?from=BSR&to=ADI&class=INVALID', 'GET');
    check('invalid class returns 400', invalidClassRes.status === 400);

    const ecHoldSeats = [
      { serviceId: 'H1', segmentIndex: 0, coach: 'E1', seat: '1A', classId: 'EC', from: 'BSR', to: 'SRT', dep: '08:30', arr: '09:40' },
      { serviceId: 'H1', segmentIndex: 1, coach: 'E1', seat: '1A', classId: 'EC', from: 'SRT', to: 'ADI', dep: '09:43', arr: '11:00' },
    ];
    const ecHold = await req('/api/holds', 'POST', { journeyId: 'H1', revision: 1, ownerSession: 'sess-ec', seats: ecHoldSeats, idempotencyKey: 'idem-ec-1' });
    check('EC hold created', ecHold.status === 200, ecHold.body.slice(0, 80));
    const ecHoldId = JSON.parse(ecHold.body).holdId;
    const ecBook = await req('/api/bookings', 'POST', { holdId: ecHoldId, ownerSession: 'sess-ec', passengers: [{ name: 'EC Traveler' }], idempotencyKey: 'bk-ec-1' });
    check('EC booking created', ecBook.status === 200, ecBook.body.slice(0, 80));
    const ecTrip = JSON.parse((await req('/api/trips/' + JSON.parse(ecBook.body).bookingId, 'GET')).body);
    check('EC booking stores classId EC', ecTrip.legs.every((l) => l.classId === 'EC'), JSON.stringify(ecTrip.legs));
    check('EC booking computes 2x fare (2400)', ecTrip.legs.reduce((a, l) => a + l.fare, 0) === 2400, String(ecTrip.legs.reduce((a, l) => a + l.fare, 0)));

    console.log(fails === 0 ? '\nALL BOOKING BACKBONE TESTS PASS' : '\n' + fails + ' BOOKING BACKBONE TESTS FAILED');
    process.exit(fails === 0 ? 0 : 1);
  })().catch(e => { console.error(e); process.exit(1); });
}, 1500);
