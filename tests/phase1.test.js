const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.MAHSR_DB_PATH = path.join(os.tmpdir(), 'mahsr-test-p1-' + process.pid + '.sqlite');
['', '-wal', '-shm'].forEach((sfx) => {
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH + sfx); } catch (_) {}
});

require('../server.js');

setTimeout(() => {
  (async () => {
    function req(p, m, b) {
      return new Promise((res, rej) => {
        const r = http.request(
          {
            host: '127.0.0.1',
            port: 3000,
            path: p,
            method: m,
            headers: b ? { 'Content-Type': 'application/json' } : {},
          },
          (s) => {
            let d = '';
            s.on('data', (c) => (d += c));
            s.on('end', () => res({ status: s.statusCode, body: d }));
          }
        );
        r.on('error', rej);
        if (b) r.write(JSON.stringify(b));
        r.end();
      });
    }

    let fails = 0;
    function check(label, cond, extra) {
      console.log((cond ? 'PASS' : 'FAIL') + ' ' + label + (extra ? ' :: ' + extra : ''));
      if (!cond) fails++;
    }

    // 1. Scenario & amenities
    const scen = JSON.parse((await req('/api/scenario', 'GET')).body);
    check('scenario has 3 dates', Array.isArray(scen.dates) && scen.dates.length === 3);
    check('defaultDate is 2027-01-29', scen.defaultDate === '2027-01-29');
    check('lastMile cab has rapido link', scen.lastMile && scen.lastMile.cab && scen.lastMile.cab.externalUrl === 'https://www.rapido.bike/');
    check('stationMap has amenities', scen.stationMap && scen.stationMap.amenities && scen.stationMap.amenities.help && scen.stationMap.amenities.toilet);

    const stations = JSON.parse((await req('/api/stations', 'GET')).body);
    check('12 stations returned', Array.isArray(stations) && stations.length === 12, String(stations && stations.length));
    const bulletServices = (scen.services || []).filter((s) => s.railType === 'bullet');
    const bulletStops = new Set(['M', 'BSR', 'SRT', 'ADI']);
    check(
      'bullet services stop only at BKC, Boisar, Surat and Ahmedabad',
      bulletServices.length > 0 &&
        bulletServices.every((s) => s.stops.every((stop) => bulletStops.has(stop.station))),
      bulletServices.map((s) => s.id + ':' + s.stops.map((x) => x.station).join(',')).join(' | ')
    );
    const localServices = (scen.services || []).filter((s) => s.railType === 'regular');
    check('local services serve the corridor', localServices.length >= 5, String(localServices.length));
    const planOnly = JSON.parse((await req('/api/search?date=2027-01-29&from=M&to=SBR&mode=bullet', 'GET')).body);
    check('M->SBR returns planning_only in excluded', planOnly.journeys.length === 0 && planOnly.excluded.some((e) => e.reason === 'planning_only'));

    // 2. Date-scoped deterministic inventory
    const s28 = JSON.parse((await req('/api/search?date=2027-01-28&from=BSR&to=ADI&mode=bullet', 'GET')).body);
    check('28 Jan H1 sold out', !s28.journeys.some((j) => j.journeyId === 'H1'));
    check('28 Jan excluded lists H1 sold_out', s28.excluded.some((e) => e.journeyId === 'H1' && e.reason === 'sold_out'));

    const s29 = JSON.parse((await req('/api/search?date=2027-01-29&from=BSR&to=ADI&mode=bullet&firstMile=bus&lastMile=bus', 'GET')).body);
    const h1_29 = s29.journeys.find((j) => j.journeyId === 'H1');
    check('29 Jan H1 has 8 seats', h1_29 && h1_29.capacity === 8, String(h1_29 && h1_29.capacity));
    check('29 Jan H1 railFare 1200', h1_29 && h1_29.railFare === 1200);
    check('29 Jan H1 doorTotal 1250', h1_29 && h1_29.doorTotal === 1250);
    check('29 Jan H1 normal lastMile homeArrival 11:31', h1_29 && h1_29.lastMileOption && h1_29.lastMileOption.homeArrival === '11:31');
    check('29 Jan H1 has effortBreakdown & decidingDifference', h1_29 && h1_29.effortBreakdown && typeof h1_29.decidingDifference === 'string');

    const s30 = JSON.parse((await req('/api/search?date=2027-01-30&from=BSR&to=ADI&mode=bullet', 'GET')).body);
    const h1_30 = s30.journeys.find((j) => j.journeyId === 'H1');
    check('30 Jan H1 has 14 seats', h1_30 && h1_30.capacity === 14, String(h1_30 && h1_30.capacity));

    // 3. Budget scope=door & mode=soft/strict & sort=cheapest/effort
    const doorStrict = JSON.parse((await req('/api/search?date=2027-01-29&from=BSR&to=ADI&mode=bullet&budget=1000&budgetMode=strict&budgetScope=door&firstMile=bus&lastMile=bus', 'GET')).body);
    check('door strict 1000 excludes H2->H3 (980+50=1030)', !doorStrict.journeys.some((j) => j.journeyId === 'H2->H3'));

    const cheap = JSON.parse((await req('/api/search?date=2027-01-29&from=BSR&to=ADI&mode=all&sort=cheapest', 'GET')).body);
    check('capped at <= 4 results', cheap.journeys.length <= 4, String(cheap.journeys.length));
    check('cheapest first is R1->R2 (400 rail)', cheap.journeys[0] && cheap.journeys[0].journeyId === 'R1->R2' && cheap.journeys[0].railFare === 400, cheap.journeys[0] && cheap.journeys[0].journeyId);

    const mixed = JSON.parse((await req('/api/search?date=2027-01-29&from=BSR&to=ADI&mode=all', 'GET')).body);
    check(
      'local-to-bullet transfer offered',
      mixed.journeys.some(
        (j) => new Set(j.legs.map((leg) => leg.railType)).size > 1
      ),
      mixed.journeys.map((j) => j.legs.map((leg) => leg.railType).join('+')).join(' | ')
    );

    // 4. Seats endpoint includes active unexpired holds
    const seatsBefore = JSON.parse((await req('/api/runs/H1/seats?from=BSR&to=ADI&date=2027-01-29', 'GET')).body);
    const c2Before = seatsBefore.availability.find((c) => c.coach === 'C2').seats.find((s) => s.label === '12A');
    check('C2/12A initially free on 29 Jan', c2Before && c2Before.free === true);

    const holdRes = JSON.parse((await req('/api/holds', 'POST', {
      date: '2027-01-29',
      journeyId: 'H1',
      revision: 1,
      ownerSession: 'p1-sess',
      seats: [
        { serviceId: 'H1', segmentIndex: 0, coach: 'C2', seat: '12A', from: 'BSR', to: 'SRT', dep: '08:30', arr: '09:40' },
        { serviceId: 'H1', segmentIndex: 1, coach: 'C2', seat: '12A', from: 'SRT', to: 'ADI', dep: '09:43', arr: '11:00' },
      ],
    })).body);
    const seatsDuringHold = JSON.parse((await req('/api/runs/H1/seats?from=BSR&to=ADI&date=2027-01-29', 'GET')).body);
    const c2During = seatsDuringHold.availability.find((c) => c.coach === 'C2').seats.find((s) => s.label === '12A');
    check('C2/12A marked NOT free during active hold', c2During && c2During.free === false);

    // 5. Book & test trip snapshot, Dijkstra, lift closure, delay, disruption, next_event, dedup
    const bkRes = JSON.parse((await req('/api/bookings', 'POST', {
      holdId: holdRes.holdId,
      ownerSession: 'p1-sess',
      passengers: [{ name: 'Test User' }],
      idempotencyKey: 'p1-bk-1',
    })).body);
    const tripId = bkRes.bookingId;
    check('booking created', !!tripId, tripId);

    // next_event 1..3 (08:00, 08:05, 08:10 platform_change -> 2)
    await req('/api/demo/events', 'POST', { tripId, type: 'next_event', eventId: 'ev-1' });
    await req('/api/demo/events', 'POST', { tripId, type: 'next_event', eventId: 'ev-2' });
    const ev3 = JSON.parse((await req('/api/demo/events', 'POST', { tripId, type: 'next_event', eventId: 'ev-3' })).body);
    check('next_event 3 triggers platform_change to 2', ev3.platform === 2 && ev3.zone === 'B' && ev3.clock === '08:10');

    // Deduplication check
    const ev3Dup = JSON.parse((await req('/api/demo/events', 'POST', { tripId, type: 'next_event', eventId: 'ev-3' })).body);
    check('duplicate eventId deduplicated', ev3Dup.deduplicated === true);

    const tripAfterP2 = JSON.parse((await req('/api/trips/' + tripId + '?stepFree=true', 'GET')).body);
    check('previousPlatform is 1', tripAfterP2.previousPlatform === 1);
    check('step-free route to P2 B takes 10 min', tripAfterP2.stationRoute && tripAfterP2.stationRoute.reachable === true && tripAfterP2.stationRoute.totalMinutes === 10, String(tripAfterP2.stationRoute && tripAfterP2.stationRoute.totalMinutes));

    // Close lift -> requiresAssistance
    await req('/api/demo/events', 'POST', { tripId, type: 'close_lift', eventId: 'ev-lift-close' });
    const tripLiftClosed = JSON.parse((await req('/api/trips/' + tripId + '?stepFree=true', 'GET')).body);
    check('lift closed -> stepFree requiresAssistance', tripLiftClosed.stationRoute && tripLiftClosed.stationRoute.reachable === false && tripLiftClosed.stationRoute.requiresAssistance === true);
    await req('/api/demo/events', 'POST', { tripId, type: 'open_lift', eventId: 'ev-lift-open' });

    // Delay +5 -> misses 11:06 Local A2, catches 11:26, homeArrival 11:51
    await req('/api/demo/events', 'POST', { tripId, type: 'delay_minutes', current: '5', eventId: 'ev-delay' });
    const tripDelayed = JSON.parse((await req('/api/trips/' + tripId, 'GET')).body);
    check('delay +5 misses 11:06 and picks 11:26 Local A2', tripDelayed.lastMile && tripDelayed.lastMile.nextDeparture === '11:26' && tripDelayed.lastMile.homeArrival === '11:51', JSON.stringify(tripDelayed.lastMile));
    check('onboardProgress present', tripDelayed.onboardProgress && typeof tripDelayed.onboardProgress.progressPct === 'number');
    check('onboardProgress has 12-station timeline & 508km corridor', tripDelayed.onboardProgress && tripDelayed.onboardProgress.corridorLengthKm === 508 && tripDelayed.onboardProgress.maxSpeedKmh === 320 && Array.isArray(tripDelayed.onboardProgress.stationTimeline) && tripDelayed.onboardProgress.stationTimeline.length === 12);

    // Disruption alternatives (at 07:35 before H2 departs at 09:00)
    await req('/api/demo/events', 'POST', { tripId, type: 'make_connection_unavailable', eventId: 'ev-disrupt' });
    const tripDisrupted = JSON.parse((await req('/api/trips/' + tripId, 'GET')).body);
    check('disruptionAlternatives populated', Array.isArray(tripDisrupted.disruptionAlternatives) && tripDisrupted.disruptionAlternatives.length > 0 && tripDisrupted.disruptionAlternatives[0].planningOnly === true);

    // Board train at 09:00 -> cruising 300 km/h
    await req('/api/demo/events', 'POST', { tripId, type: 'board', clock: '09:00', eventId: 'ev-board-0900' });
    const tripOnboard = JSON.parse((await req('/api/trips/' + tripId, 'GET')).body);
    check('onboard cruising speedKmh is 300', tripOnboard.onboardProgress && tripOnboard.onboardProgress.speedKmh === 300, String(tripOnboard.onboardProgress && tripOnboard.onboardProgress.speedKmh));
    check('onboard distanceRemainingKm < 508', tripOnboard.onboardProgress && tripOnboard.onboardProgress.distanceRemainingKm < 508 && tripOnboard.onboardProgress.distanceTravelledKm > 0);

    // Dynamic revision in /events
    const evList = JSON.parse((await req('/api/trips/' + tripId + '/events', 'GET')).body);
    check('events endpoint has dynamic revision > 1', evList.revision > 1, String(evList.revision));

    // 6. Guide NLP
    const g28 = JSON.parse((await req('/api/guide', 'POST', { query: 'bullet boisar to ahmedabad on 28 jan under 1000 step-free' })).body);
    check('guide parses 28 jan + budget + stepFree', g28.parsedFields && g28.parsedFields.date === '2027-01-28' && g28.parsedFields.budget === 1000 && g28.parsedFields.stepFree === true);
    check('guide suggests 29 Jan followup on 28 Jan', g28.followup && g28.followup.includes('29 Jan'), g28.followup);

    const gMumbai = JSON.parse((await req('/api/guide', 'POST', { query: 'mumbai to ahmedabad' })).body);
    check('guide parses mumbai to ahmedabad (M -> ADI)', gMumbai.parsedFields && gMumbai.parsedFields.from === 'M' && gMumbai.parsedFields.to === 'ADI');

    const gUnknown = JSON.parse((await req('/api/guide', 'POST', { query: 'pune to ahmedabad' })).body);
    check('guide asks clarification for unknown place', gUnknown.spoken && gUnknown.spoken.includes('Pune') && !!gUnknown.followup);

    const gPartyClass = JSON.parse((await req('/api/guide', 'POST', { query: 'boisar to ahmedabad on 29 jan for 2 passengers in executive chair car' })).body);
    check('guide parses party of 2', gPartyClass.parsedFields && gPartyClass.parsedFields.party === 2, JSON.stringify(gPartyClass.parsedFields));
    check('guide parses Executive Chair Car', gPartyClass.parsedFields && gPartyClass.parsedFields.classId === 'EC', JSON.stringify(gPartyClass.parsedFields));

    // 6b. Booking derives leg details when a hold omits from/to (guided + sample seed path)
    const h2seats = JSON.parse((await req('/api/runs/H2/seats?from=BSR&to=SRT&date=2027-01-29', 'GET')).body);
    const h2free = h2seats.availability.flatMap((c) => c.seats.filter((s) => s.free).map((s) => ({ coach: c.coach, seat: s.label })))[0];
    const h2hold = JSON.parse((await req('/api/holds', 'POST', {
      date: '2027-01-29',
      journeyId: 'H2',
      revision: 1,
      ownerSession: 'p1-legless',
      seats: (h2seats.segments.length ? h2seats.segments : [0]).map((segmentIndex) => ({
        serviceId: 'H2',
        segmentIndex,
        coach: h2free.coach,
        seat: h2free.seat,
        classId: 'CC',
      })),
      idempotencyKey: 'p1-legless-hold',
    })).body);
    const h2book = JSON.parse((await req('/api/bookings', 'POST', {
      holdId: h2hold.holdId,
      ownerSession: 'p1-legless',
      passengers: [{ name: 'Legless' }],
      idempotencyKey: 'p1-legless-book',
    })).body);
    check('booking derives leg details when hold omits them', !!h2book.bookingId, JSON.stringify(h2book));
    if (h2book.bookingId) {
      const h2trip = JSON.parse((await req('/api/trips/' + h2book.bookingId, 'GET')).body);
      check(
        'derived leg uses H2 stop stations',
        h2trip.legs && h2trip.legs[0] && h2trip.legs[0].fromStation === 'BSR' && h2trip.legs[0].toStation === 'SRT',
        JSON.stringify(h2trip.legs && h2trip.legs[0])
      );
    }

    // 7. Demo reset
    const resetRes = JSON.parse((await req('/api/demo/reset', 'POST', {})).body);
    check('demo reset ok', resetRes.ok === true && resetRes.clock === '07:35');
    const s29AfterReset = JSON.parse((await req('/api/search?date=2027-01-29&from=BSR&to=ADI&mode=bullet', 'GET')).body);
    const h1AfterReset = s29AfterReset.journeys.find((j) => j.journeyId === 'H1');
    check('H1 capacity restored to 8 after reset', h1AfterReset && h1AfterReset.capacity === 8, String(h1AfterReset && h1AfterReset.capacity));

    console.log(fails === 0 ? '\nALL PHASE 1 BACKEND TESTS PASS' : '\n' + fails + ' PHASE 1 BACKEND TESTS FAILED');
    process.exit(fails === 0 ? 0 : 1);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}, 1500);
