// MAHSR Connect - server.js
// Node/Express + sql.js (pure-JS SQLite, no native build, no keys).
// Canonical fixture access via data/provider.js. All times Asia/Kolkata.
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

// Lightweight .env loader (never overwrites existing env vars, never logs secrets)
(() => {
  try {
    const envPath = path.join(__dirname, '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (process.env[k] === undefined) process.env[k] = v;
    }
  } catch (_) {}
})();
const crypto = require('crypto');
const SQL = require('sql.js');
const provider = require('./data/provider');

const { hhmmToMinutes, minutesToHhmm } = provider;

// Promisify sql.js init (loads WASM)
const SQL_JS_DIR = path.dirname(require.resolve('sql.js'));
function initSqlJs() {
  const wasmCandidates = [
    path.join(SQL_JS_DIR, 'sql-wasm.wasm'),
    path.join(SQL_JS_DIR, 'dist', 'sql-wasm.wasm'),
    path.join(SQL_JS_DIR, '..', 'dist', 'sql-wasm.wasm'),
  ];
  const wasmPath = wasmCandidates.find((p) => fs.existsSync(p)) || wasmCandidates[0];
  return SQL({
    locateFile: (file) => {
      if (file === 'sql-wasm.wasm') return wasmPath;
      return path.join(SQL_JS_DIR, file);
    },
  });
}

const APP_ROOT = __dirname;
const DATA_DIR = path.join(APP_ROOT, 'data');
// Tests must never touch the demo app DB: MAHSR_DB_PATH overrides the store location.
// On Vercel the deployment filesystem is read-only except /tmp, so keep the
// ephemeral SQLite store there. Locally and on Render the project data dir is used.
const DB_PATH =
  process.env.MAHSR_DB_PATH ||
  (process.env.VERCEL ? '/tmp/mahsr.sqlite' : path.join(DATA_DIR, 'mahsr.sqlite'));
const DEMO_DATE = provider.getDefaultDate(); // '2027-01-29' Asia/Kolkata
const IST_OFFSET_MIN = 5 * 60 + 30; // UTC+5:30

// Base epoch (ms) for demo date 00:00 IST (2027-01-28 18:30:00 UTC)
const BASE_EPOCH_MS = Date.UTC(2027, 0, 28, 18, 30, 0, 0);
function hhmmToEpoch(s, dayOffset = 0) {
  const mins = hhmmToMinutes(s);
  if (mins === null) return null;
  return BASE_EPOCH_MS + dayOffset * 86400000 + mins * 60000;
}

// sql.js 1.10 Statement helpers
let db;
function dbAll(stmtSql, params = []) {
  const stmt = db.prepare(stmtSql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}
function dbGet(stmtSql, params = []) {
  const stmt = db.prepare(stmtSql);
  stmt.bind(params);
  let row = undefined;
  if (stmt.step()) row = stmt.getAsObject();
  stmt.free();
  return row;
}
function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw e;
  }
}

function saveDb() {
  try {
    fs.writeFileSync(DB_PATH, Buffer.from(db.export()));
  } catch (e) {
    console.warn('db save failed:', e.message);
  }
}

// ---- build directed edges (legs) from service stops ----
function buildEdges() {
  const edges = [];
  for (const svc of provider.getServices()) {
    const stops = svc.stops;
    for (let i = 0; i < stops.length; i++) {
      if (stops[i].dep == null) continue;
      for (let j = i + 1; j < stops.length; j++) {
        if (stops[j].arr == null) continue;
        const segFares = svc.segmentFares.slice(i, j);
        const fare = segFares.reduce((a, b) => a + b, 0);
        edges.push({
          id: svc.id + ':' + i + '->' + j,
          serviceId: svc.id,
          serviceName: svc.name || svc.id,
          railType: svc.railType,
          from: stops[i].station,
          to: stops[j].station,
          dep: stops[i].dep,
          arr: stops[j].arr,
          depMin: hhmmToMinutes(stops[i].dep),
          arrMin: hhmmToMinutes(stops[j].arr),
          fare,
          segmentStart: i,
          segmentEnd: j - 1,
          numSegments: j - i,
        });
      }
    }
  }
  return edges;
}
const EDGES = buildEdges();

// ---- seat map helpers ----
function coachSeats(coach, classId) {
  const layout = provider.getSeatLayout(classId);
  const seats = [];
  for (const row of layout.rows) {
    for (const letter of layout.letters) {
      seats.push({ coach, row, letter, label: row + letter });
    }
  }
  return seats;
}

function resolveSeatClassId(seatSpec) {
  if (seatSpec && seatSpec.classId) return String(seatSpec.classId);
  if (seatSpec && String(seatSpec.coach || '').startsWith('E')) return 'EC';
  return provider.getDefaultClass();
}

// ---- database setup ----
function createTables() {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS stations (
      id TEXT PRIMARY KEY, name TEXT, lat REAL, lon REAL
    );
    CREATE TABLE IF NOT EXISTS services (
      id TEXT, railType TEXT, date TEXT, equipmentId TEXT, formation TEXT, runRevision INTEGER DEFAULT 1,
      PRIMARY KEY (id, date)
    );
    CREATE TABLE IF NOT EXISTS service_stops (
      serviceId TEXT, stopIndex INTEGER, stationId TEXT, arr TEXT, dep TEXT,
      PRIMARY KEY (serviceId, stopIndex)
    );
    CREATE TABLE IF NOT EXISTS segment_fares (
      serviceId TEXT, segmentIndex INTEGER, fare INTEGER,
      PRIMARY KEY (serviceId, segmentIndex)
    );
    CREATE TABLE IF NOT EXISTS seat_occupancy (
      date TEXT, runId TEXT, segmentIndex INTEGER, classId TEXT DEFAULT 'CC', coach TEXT, seat TEXT,
      holdId TEXT, expiresAt INTEGER, bookingId TEXT,
      PRIMARY KEY (date, runId, segmentIndex, coach, seat)
    );
    CREATE TABLE IF NOT EXISTS holds (
      id TEXT PRIMARY KEY, date TEXT, ownerSession TEXT, journeyId TEXT, revision INTEGER,
      seats TEXT, expiresAt INTEGER, createdAt INTEGER, idempotencyKey TEXT
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, date TEXT, ownerSession TEXT, holdId TEXT, idempotencyKey TEXT,
      passengers TEXT, status TEXT, createdAt INTEGER, updatedAt INTEGER, hmac_signature TEXT
    );
    CREATE TABLE IF NOT EXISTS booking_legs (
      bookingId TEXT, legIndex INTEGER, serviceId TEXT, fromStation TEXT, toStation TEXT,
      dep TEXT, arr TEXT, coach TEXT, seat TEXT, fare INTEGER, platform INTEGER, zone TEXT, classId TEXT DEFAULT 'CC'
    );
    CREATE TABLE IF NOT EXISTS trip_state (
      tripId TEXT PRIMARY KEY, platform INTEGER, previousPlatform INTEGER, zone TEXT,
      delayMinutes INTEGER DEFAULT 0, revision INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tripId TEXT, type TEXT, previous TEXT, current TEXT,
      serviceTime TEXT, message TEXT, createdAt INTEGER
    );
    CREATE TABLE IF NOT EXISTS demo_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      clock TEXT,
      liftClosed INTEGER DEFAULT 0,
      connectionUnavailable INTEGER DEFAULT 0,
      activeTripId TEXT,
      eventSeq INTEGER DEFAULT 0,
      processedEventIds TEXT DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  `);
}

async function openDb() {
  const SQL = await initSqlJs();
  let existing = null;
  if (fs.existsSync(DB_PATH)) {
    existing = fs.readFileSync(DB_PATH);
  }
  db = new SQL.Database(existing);
  createTables();

  // Migrate legacy schema if seat_occupancy lacks `date` or `classId` column
  const cols = dbAll('PRAGMA table_info(seat_occupancy)').map((c) => c.name);
  if (!cols.includes('date') || !cols.includes('classId')) {
    const tables = ['stations', 'services', 'service_stops', 'segment_fares', 'seat_occupancy', 'holds', 'bookings', 'booking_legs', 'trip_state', 'alerts', 'demo_state', 'meta'];
    for (const t of tables) db.exec(`DROP TABLE IF EXISTS ${t}`);
    createTables();
  }

  // Migrate booking_legs if it lacks `platform`, `zone`, or `classId` columns
  const legCols = dbAll('PRAGMA table_info(booking_legs)').map((c) => c.name);
  if (!legCols.includes('platform')) {
    db.exec('ALTER TABLE booking_legs ADD COLUMN platform INTEGER');
  }
  if (!legCols.includes('zone')) {
    db.exec('ALTER TABLE booking_legs ADD COLUMN zone TEXT');
  }
  if (!legCols.includes('classId')) {
    db.exec("ALTER TABLE booking_legs ADD COLUMN classId TEXT DEFAULT 'CC'");
  }

  const bookingCols = dbAll('PRAGMA table_info(bookings)').map((c) => c.name);
  if (!bookingCols.includes('hmac_signature')) {
    db.exec('ALTER TABLE bookings ADD COLUMN hmac_signature TEXT');
  }

  seedIfEmpty();
}

function ensureDateSeeded(database, date) {
  if (!database || !provider.isValidDateInWindow(date)) return false;
  const stmtCheck = database.prepare('SELECT 1 AS ok FROM seat_occupancy WHERE date=? LIMIT 1');
  stmtCheck.bind([date]);
  const hasRows = stmtCheck.step();
  stmtCheck.free();
  if (hasRows) return true;

  const insSvc = database.prepare('INSERT OR IGNORE INTO services (id, railType, date, equipmentId, formation, runRevision) VALUES (?,?,?,?,?,?)');
  const insSeat = database.prepare('INSERT OR IGNORE INTO seat_occupancy (date, runId, segmentIndex, classId, coach, seat, holdId, expiresAt, bookingId) VALUES (?,?,?,?,?,?,NULL,NULL,?)');
  const classes = provider.getClasses();
  const defaultFormation = provider.getFormation(provider.getDefaultClass());
  const formationJson = JSON.stringify(defaultFormation);

  for (const svc of provider.getServices()) {
    insSvc.run([svc.id, svc.railType, date, 'EQ-' + svc.id, formationJson, 1]);
    const numSegments = Math.max(0, svc.stops.length - 1);
    for (let seg = 0; seg < numSegments; seg++) {
      for (const cls of classes) {
        const freeSet = provider.getDeterministicFreeSeats(date, svc.id, seg, cls.id);
        for (const coach of cls.formation) {
          for (const s of coachSeats(coach, cls.id)) {
            const key = `${coach}/${s.label}`;
            const bookingId = freeSet.has(key) ? null : 'seed_booked';
            insSeat.run([date, svc.id, seg, cls.id, coach, s.label, bookingId]);
          }
        }
      }
    }
  }
  insSvc.free();
  insSeat.free();
  if (database === db) saveDb();
  return true;
}

function seedIfEmpty() {
  const count = (dbGet('SELECT COUNT(*) AS c FROM services') || { c: 0 }).c;
  if (count > 0) {
    // Ensure demo_state row exists even on partially seeded DB
    const ds = dbGet('SELECT id FROM demo_state WHERE id=1');
    if (!ds) {
      db.prepare('INSERT INTO demo_state (id, clock, liftClosed, connectionUnavailable, activeTripId, eventSeq, processedEventIds) VALUES (1, ?, 0, 0, NULL, 0, ?)')
        .run([provider.getInitialClock(), '[]']);
      saveDb();
    }
    return;
  }

  const insStation = db.prepare('INSERT OR IGNORE INTO stations (id, name, lat, lon) VALUES (?,?,?,?)');
  for (const s of provider.getStations()) insStation.run([s.id, s.name, s.lat, s.lon]);

  const insStop = db.prepare('INSERT OR IGNORE INTO service_stops (serviceId, stopIndex, stationId, arr, dep) VALUES (?,?,?,?,?)');
  const insFare = db.prepare('INSERT OR IGNORE INTO segment_fares (serviceId, segmentIndex, fare) VALUES (?,?,?)');

  const dates = provider.getDates();
  const now = Date.now();

  for (const svc of provider.getServices()) {
    svc.stops.forEach((st, idx) => insStop.run([svc.id, idx, st.station, st.arr || null, st.dep || null]));
    svc.segmentFares.forEach((f, idx) => insFare.run([svc.id, idx, f]));
  }

  for (const date of dates) {
    ensureDateSeeded(db, date);
  }

  db.prepare('INSERT OR REPLACE INTO demo_state (id, clock, liftClosed, connectionUnavailable, activeTripId, eventSeq, processedEventIds) VALUES (1, ?, 0, 0, NULL, 0, ?)')
    .run([provider.getInitialClock(), '[]']);
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)').run(['demoDate', DEMO_DATE]);
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)').run(['clock', provider.getInitialClock()]);
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)').run(['createdAt', String(now)]);
  saveDb();
}

function getDemoState() {
  const row = dbGet('SELECT * FROM demo_state WHERE id=1');
  if (!row) {
    return {
      clock: provider.getInitialClock(),
      liftClosed: false,
      connectionUnavailable: false,
      activeTripId: null,
      eventSeq: 0,
      processedEventIds: [],
    };
  }
  let processed = [];
  try { processed = JSON.parse(row.processedEventIds || '[]'); } catch (_) {}
  return {
    clock: row.clock || provider.getInitialClock(),
    liftClosed: Boolean(row.liftClosed),
    connectionUnavailable: Boolean(row.connectionUnavailable),
    activeTripId: row.activeTripId || null,
    eventSeq: row.eventSeq || 0,
    processedEventIds: processed,
  };
}

// ---- station graph Dijkstra ----
function computeStationRoute({ platform = 1, zone = 'D', stepFree = true, liftClosed = false, startNode = 'east' }) {
  const map = provider.getStationMap();
  const nodes = map.nodes || {};
  const targetCandidate = `p${platform}${zone}`;
  const targetNode = nodes[targetCandidate] ? targetCandidate : (nodes[`g${platform}`] ? `g${platform}` : 'concourse');

  const adj = {};
  for (const k of Object.keys(nodes)) adj[k] = [];
  for (const [u, v, minutes, edgeStepFree] of map.edges || []) {
    if (stepFree && !edgeStepFree) continue;
    if (liftClosed && (u === 'lift' || v === 'lift')) continue;
    if (adj[u]) adj[u].push({ to: v, minutes });
    if (map.bidirectional && adj[v]) adj[v].push({ to: u, minutes });
  }

  const dist = {};
  const prev = {};
  const visited = new Set();
  for (const k of Object.keys(nodes)) dist[k] = Infinity;
  dist[startNode] = 0;

  while (true) {
    let u = null;
    let best = Infinity;
    for (const k of Object.keys(nodes)) {
      if (!visited.has(k) && dist[k] < best) {
        best = dist[k];
        u = k;
      }
    }
    if (u === null || u === targetNode) break;
    visited.add(u);
    for (const edge of adj[u] || []) {
      const alt = dist[u] + edge.minutes;
      if (alt < dist[edge.to]) {
        dist[edge.to] = alt;
        prev[edge.to] = u;
      }
    }
  }

  if (!isFinite(dist[targetNode])) {
    return {
      reachable: false,
      requiresAssistance: true,
      stepFree,
      liftClosed,
      startNode,
      targetNode,
      nodes: [],
      totalMinutes: null,
      coordinates: [],
      instructions: [
        'Step-free route is unavailable because the lift is closed. Please proceed to the Help Desk for station assistance.',
      ],
    };
  }

  const pathNodes = [];
  let cur = targetNode;
  while (cur) {
    pathNodes.unshift(cur);
    cur = prev[cur];
  }

  const nodeLabels = {
    east: 'East entrance',
    security: 'Security',
    stairs: 'Stairs',
    lift: 'Lift',
    concourse: 'Concourse',
    g1: 'Gate 1',
    g2: 'Gate 2',
    help: 'Help Desk',
    water: 'Drinking Water',
    wc: 'Toilets (WC)',
    parking: 'Parking',
    taxi: 'Taxi Stand',
  };
  const labelFor = (id) => {
    if (nodeLabels[id]) return nodeLabels[id];
    const m = /^p(\d+)([A-Z])$/.exec(id);
    if (m) return `Platform ${m[1]} Zone ${m[2]}`;
    return id;
  };

  return {
    reachable: true,
    requiresAssistance: false,
    stepFree,
    liftClosed,
    startNode,
    targetNode,
    nodes: pathNodes,
    totalMinutes: dist[targetNode],
    coordinates: pathNodes.map((id) => ({ id, x: nodes[id][0], y: nodes[id][1], label: labelFor(id) })),
    instructions: [
      `${pathNodes.map(labelFor).join(' → ')} (${dist[targetNode]} min).`,
    ],
  };
}

// ---- first & last mile helpers ----
function computeFirstMile({ serviceId, clockMin, mode = 'bus', stationWalkMinutes = 9, isDefaultDate = true }) {
  const fm = provider.getFirstMile();
  const bw = provider.getBoardingWindow(serviceId);
  const closesMin = hhmmToMinutes(bw.closes);
  const arriveEntranceBy = closesMin - (stationWalkMinutes || 9);

  if (mode === 'station') {
    return {
      mode: 'station',
      label: 'Already at Boisar station',
      from: 'Boisar East entrance',
      to: 'Platform',
      fare: 0,
      reachable: true,
      boardingOpens: bw.opens,
      boardingCloses: bw.closes,
      leaveBy: bw.opens,
    };
  }

  if (mode === 'cab') {
    const cab = fm.cab;
    const leaveHomeMin = arriveEntranceBy - cab.driveMinutes - cab.pickupMinutes;
    return {
      mode: 'cab',
      name: 'Cab to East entrance',
      from: fm.from,
      to: fm.to,
      fare: cab.estimatedFare,
      estimatedFare: cab.estimatedFare,
      pickupMinutes: cab.pickupMinutes,
      driveMinutes: cab.driveMinutes,
      leaveBy: minutesToHhmm(leaveHomeMin),
      arriveEntrance: minutesToHhmm(arriveEntranceBy),
      boardingOpens: bw.opens,
      boardingCloses: bw.closes,
      reachable: !isDefaultDate || leaveHomeMin >= clockMin,
    };
  }

  // default: bus (Local B1)
  const bus = fm.bus;
  const candidates = bus.departArrive.filter(([dep, arr]) => {
    const d = hhmmToMinutes(dep);
    const a = hhmmToMinutes(arr);
    if (isDefaultDate && d < clockMin) return false;
    return a <= arriveEntranceBy;
  });

  if (candidates.length === 0) {
    return {
      mode: 'bus',
      name: bus.name,
      from: fm.from,
      to: fm.to,
      fare: bus.fare,
      walkMinutes: bus.walkMinutes,
      bufferMinutes: bus.bufferMinutes,
      boardingOpens: bw.opens,
      boardingCloses: bw.closes,
      reachable: false,
      reason: `No ${bus.name} bus reaches East entrance before ${minutesToHhmm(arriveEntranceBy)} (cutoff ${bw.closes}).`,
    };
  }

  const chosen = candidates[candidates.length - 1];
  const leaveByMin = hhmmToMinutes(chosen[0]) - bus.walkMinutes - bus.bufferMinutes;
  return {
    mode: 'bus',
    name: bus.name,
    from: fm.from,
    to: fm.to,
    fare: bus.fare,
    walkMinutes: bus.walkMinutes,
    bufferMinutes: bus.bufferMinutes,
    busDep: chosen[0],
    busArr: chosen[1],
    leaveBy: minutesToHhmm(leaveByMin),
    boardingOpens: bw.opens,
    boardingCloses: bw.closes,
    reachable: true,
  };
}

function computeLastMile({ arrMin, delayMinutes = 0, mode = 'bus' }) {
  const lm = provider.getLastMile();
  const effectiveArrMin = arrMin + delayMinutes;
  const readyAtBayMin = effectiveArrMin + lm.exitWalkMinutes;

  if (mode === 'none') {
    return {
      mode: 'none',
      label: 'Station arrival only',
      from: lm.from,
      to: lm.from,
      fare: 0,
      exitWalkMinutes: lm.exitWalkMinutes,
      readyAtBay: minutesToHhmm(readyAtBayMin),
      homeArrival: minutesToHhmm(effectiveArrMin),
    };
  }

  if (mode === 'cab') {
    const cab = lm.cab;
    const homeArrivalMin = readyAtBayMin + cab.pickupMinutes + cab.driveMinutes;
    return {
      mode: 'cab',
      name: 'Cab from Exit 2, Bay B',
      from: lm.from,
      to: lm.to,
      fare: cab.estimatedFare,
      estimatedFare: cab.estimatedFare,
      pickupMinutes: cab.pickupMinutes,
      driveMinutes: cab.driveMinutes,
      exitWalkMinutes: lm.exitWalkMinutes,
      readyAtBay: minutesToHhmm(readyAtBayMin),
      homeArrival: minutesToHhmm(homeArrivalMin),
      externalUrl: cab.externalUrl,
      pickupPoint: lm.from,
    };
  }

  // bus (Local A2)
  const bus = lm.bus;
  const nextDep = bus.departures.find((d) => hhmmToMinutes(d) >= readyAtBayMin) || null;
  const missed = bus.departures.filter((d) => {
    const m = hhmmToMinutes(d);
    return m >= arrMin && m < readyAtBayMin;
  });
  const homeArrival = nextDep
    ? minutesToHhmm(hhmmToMinutes(nextDep) + bus.rideMinutes + bus.walkHomeMinutes)
    : null;

  return {
    mode: 'bus',
    name: bus.name,
    from: lm.from,
    to: lm.to,
    fare: bus.fare,
    exitWalkMinutes: lm.exitWalkMinutes,
    readyAtBay: minutesToHhmm(readyAtBayMin),
    nextDeparture: nextDep,
    missedDepartures: missed,
    rideMinutes: bus.rideMinutes,
    walkHomeMinutes: bus.walkHomeMinutes,
    homeArrival,
    cabAlternative: {
      estimatedFare: lm.cab.estimatedFare,
      pickupMinutes: lm.cab.pickupMinutes,
      driveMinutes: lm.cab.driveMinutes,
      externalUrl: lm.cab.externalUrl,
      pickupPoint: lm.from,
    },
  };
}

// ---- search ----
function journeyDurationMin(legs) {
  let start = null, end = null;
  for (const leg of legs) {
    const d = hhmmToMinutes(leg.dep);
    const a = hhmmToMinutes(leg.arr);
    if (start === null) start = d;
    end = a;
  }
  if (start === null || end === null) return null;
  if (end < start) end += 1440;
  return end - start;
}

function freeSeatCount(date, runId, segmentIndex, now, classId = provider.getDefaultClass()) {
  const row = dbGet(
    'SELECT COUNT(*) AS c FROM seat_occupancy WHERE date=? AND runId=? AND segmentIndex=? AND classId=? AND bookingId IS NULL AND (holdId IS NULL OR expiresAt IS NULL OR expiresAt <= ?)',
    [date, runId, segmentIndex, classId, now]
  );
  return (row && row.c) || 0;
}

function searchJourneys({
  date = DEMO_DATE,
  from,
  to,
  mode = 'bullet',
  party = 1,
  budget = null,
  budgetTarget = null,
  budgetMode = null,
  budgetScope = 'rail',
  firstMile = 'bus',
  lastMile = 'bus',
  stepFree = false,
  sort = 'time',
}) {
  if (from === to) return { journeys: [], excluded: [] };
  ensureDateSeeded(db, date);
  const minInterchange = provider.getMinimumInterchangeMinutes();
  const normalizedMode = mode === 'both' ? 'all' : mode;
  const railOk = (rt) => normalizedMode === 'all' || rt === normalizedMode;

  const demoState = getDemoState();
  const isDefaultDate = date === DEMO_DATE;
  const clockMin = isDefaultDate ? hhmmToMinutes(demoState.clock) : 0;
  const stationRoute = computeStationRoute({
    platform: provider.getInitialPlatform(),
    zone: 'D',
    stepFree,
    liftClosed: demoState.liftClosed,
  });
  const stationWalkMin = stationRoute.reachable ? stationRoute.totalMinutes : 9;

  const candidates = [];
  const excluded = [];

  for (const e of EDGES) {
    if (e.from !== from) continue;
    if (!railOk(e.railType)) continue;
    if (e.to === to) {
      candidates.push({ legs: [e] });
    } else {
      for (const e2 of EDGES) {
        if (e2.from !== e.to) continue;
        if (e2.to !== to) continue;
        if (e2.serviceId === e.serviceId) continue;
        if (!railOk(e2.railType)) continue;
        const ic = e2.depMin - e.arrMin;
        if (ic < minInterchange) {
          if (ic >= -120) {
            excluded.push({
              journeyId: `${e.serviceId}->${e2.serviceId}`,
              services: [e.serviceId, e2.serviceId],
              reason: 'impossible_transfer',
              detail: ic < 0
                ? `${e2.serviceId} departs ${e2.dep} before ${e.serviceId} arrives ${e.arr} at ${provider.getStation(e.to).name}.`
                : `Only ${ic} min at ${provider.getStation(e.to).name} (minimum ${minInterchange} min required).`,
            });
          }
          continue;
        }
        candidates.push({ legs: [e, e2], interchange: ic });
      }
    }
  }

  const playablePair = provider.isPlayablePair(from, to);
  const fromName = (provider.getStation(from) && provider.getStation(from).name) || from;
  const toName = (provider.getStation(to) && provider.getStation(to).name) || to;

  if (!playablePair) {
    if (candidates.length === 0) {
      excluded.push({
        journeyId: `${from}->${to}`,
        services: ['CORRIDOR'],
        reason: 'planning_only',
        capacity: 0,
        planningOnly: true,
        detail: `Planning only: ${fromName} → ${toName} is on the 12-station corridor; booking is enabled for Boisar (BSR), Surat (SRT), and Ahmedabad (ADI).`,
      });
    } else {
      for (const j of candidates) {
        excluded.push({
          journeyId: j.legs.map((l) => l.serviceId).join('->'),
          services: j.legs.map((l) => l.serviceId),
          reason: 'planning_only',
          capacity: 0,
          planningOnly: true,
          detail: `Planning only: ${fromName} → ${toName} is outside the bookable BSR/SRT/ADI demo segment.`,
        });
      }
    }
    return { journeys: [], excluded };
  }

  const now = Date.now();
  const enriched = [];

  for (const j of candidates) {
    const journeyId = j.legs.map((l) => l.serviceId).join('->');
    const firstLeg = j.legs[0];
    const lastLeg = j.legs[j.legs.length - 1];

    // Departed check on defaultDate using demo clock
    if (isDefaultDate && firstLeg.depMin <= clockMin) {
      excluded.push({
        journeyId,
        services: j.legs.map((l) => l.serviceId),
        reason: 'departed',
        detail: `Departed at ${firstLeg.dep} (clock is ${demoState.clock}).`,
      });
      continue;
    }

    // Whole-party confirmed capacity
    let capacity = Infinity;
    for (const leg of j.legs) {
      for (let seg = leg.segmentStart; seg <= leg.segmentEnd; seg++) {
        capacity = Math.min(capacity, freeSeatCount(date, leg.serviceId, seg, now));
      }
    }
    if (party > (capacity || 0)) {
      excluded.push({
        journeyId,
        services: j.legs.map((l) => l.serviceId),
        reason: 'sold_out',
        detail: capacity === 0 ? `Sold out on ${date}.` : `Only ${capacity} seat(s) free for party of ${party}.`,
      });
      continue;
    }

    const railFare = j.legs.reduce((s, l) => s + l.fare, 0);
    const dur = journeyDurationMin(j.legs);
    const changes = j.legs.length - 1;
    const walking = changes * 6;
    const stairsCount = stepFree ? 0 : changes + 1;
    const waitMinutes = j.interchange || 0;

    const firstMileOption = computeFirstMile({
      serviceId: firstLeg.serviceId,
      clockMin,
      mode: firstMile,
      stationWalkMinutes: stationWalkMin,
      isDefaultDate,
    });
    const lastMileOption = computeLastMile({
      arrMin: lastLeg.arrMin,
      delayMinutes: 0,
      mode: lastMile,
    });

    const externalFareEstimate = (firstMileOption.fare || 0) + (lastMileOption.fare || 0);
    const doorTotal = railFare + externalFareEstimate;

    enriched.push({
      ...j,
      journeyId,
      date,
      fare: railFare, // backwards-compat alias
      railFare,
      externalFareEstimate,
      doorTotal,
      duration: dur,
      arrMin: lastLeg.arrMin,
      depMin: firstLeg.depMin,
      changes,
      walking,
      capacity,
      firstMileOption,
      lastMileOption,
      effortBreakdown: {
        changes,
        stairsCount,
        walkingMinutes: walking,
        waitMinutes,
      },
      explain: buildExplain(j),
    });
  }

  // Resolve budget mode: legacy budgetTarget => soft; budget without budgetMode => strict
  let effectiveBudget = budget != null ? budget : budgetTarget;
  let effectiveBudgetMode = budgetMode;
  if (!effectiveBudgetMode) {
    effectiveBudgetMode = budgetTarget != null && budget == null ? 'soft' : 'strict';
  }

  let filtered = enriched;
  if (effectiveBudget != null && effectiveBudgetMode === 'strict') {
    filtered = enriched.filter((j) => {
      const cost = budgetScope === 'door' ? j.doorTotal : j.railFare;
      if (cost > effectiveBudget) {
        excluded.push({
          journeyId: j.journeyId,
          services: j.legs.map((l) => l.serviceId),
          reason: 'over_budget',
          detail: `${budgetScope === 'door' ? 'Door total' : 'Rail fare'} ₹${cost} exceeds ₹${effectiveBudget} cap.`,
        });
        return false;
      }
      return true;
    });
  }

  // Collapse dominated duplicates:
  // If A and B have identical or worse coverage and A is <= B on (arrMin, doorTotal, changes, duration),
  // collapse B when it shares the same destination arrival or same primary service.
  const nonDominated = [];
  for (const j of filtered) {
    const dominator = filtered.find((other) => {
      if (other === j) return false;
      const sameArrOrEarlier = other.arrMin <= j.arrMin;
      const cheaperOrSame = other.doorTotal <= j.doorTotal && other.railFare <= j.railFare;
      const fewerOrSameChanges = other.changes <= j.changes;
      const shorterOrSame = other.duration <= j.duration;
      const strictlyBetter =
        other.arrMin < j.arrMin ||
        other.doorTotal < j.doorTotal ||
        other.changes < j.changes ||
        other.duration < j.duration;
      const sameLastService = other.legs[other.legs.length - 1].serviceId === j.legs[j.legs.length - 1].serviceId;
      return sameArrOrEarlier && cheaperOrSame && fewerOrSameChanges && shorterOrSame && strictlyBetter && sameLastService;
    });
    if (dominator) {
      excluded.push({
        journeyId: j.journeyId,
        services: j.legs.map((l) => l.serviceId),
        reason: 'dominated',
        detail: `Dominated by ${dominator.journeyId} (arrives ${dominator.legs[dominator.legs.length - 1].arr}, ₹${dominator.railFare} rail).`,
      });
    } else {
      nonDominated.push(j);
    }
  }
  filtered = nonDominated;

  // Soft budget exception calculation
  if (effectiveBudget != null && effectiveBudgetMode === 'soft') {
    const costOf = (j) => (budgetScope === 'door' ? j.doorTotal : j.railFare);
    const withinBudget = filtered.filter((j) => costOf(j) <= effectiveBudget);
    const bestWithin = withinBudget.reduce(
      (best, j) => (!best || costOf(j) < costOf(best) ? j : best),
      null
    );
    for (const j of filtered) {
      const cost = costOf(j);
      if (cost > effectiveBudget) {
        const jArrMin = j.arrMin;
        const bestArrMin = bestWithin ? bestWithin.arrMin : jArrMin;
        const exc = {
          extraCost: cost - effectiveBudget,
          timeSaved: bestWithin ? Math.max(0, bestArrMin - jArrMin) : 0,
          scope: budgetScope,
          bestWithinFare: bestWithin ? costOf(bestWithin) : null,
          bestWithinArr: bestWithin ? bestWithin.legs[bestWithin.legs.length - 1].arr : null,
          journeyArr: j.legs[j.legs.length - 1].arr,
        };
        j.exception = exc;
        j.budgetException = exc;
      }
    }
  }

  // Sort
  if (sort === 'cheapest' || sort === 'price') {
    filtered.sort((a, b) => a.doorTotal - b.doorTotal || a.arrMin - b.arrMin);
  } else if (sort === 'effort') {
    filtered.sort(
      (a, b) =>
        a.effortBreakdown.changes - b.effortBreakdown.changes ||
        a.effortBreakdown.stairsCount - b.effortBreakdown.stairsCount ||
        a.effortBreakdown.walkingMinutes - b.effortBreakdown.walkingMinutes ||
        a.effortBreakdown.waitMinutes - b.effortBreakdown.waitMinutes ||
        a.arrMin - b.arrMin
    );
  } else {
    // 'fastest' or 'time'
    filtered.sort((a, b) => a.arrMin - b.arrMin || a.doorTotal - b.doorTotal);
  }

  // Cap at 4 results
  const capped = filtered.slice(0, 4);

  // Add decidingDifference
  const minDoor = capped.reduce((m, j) => Math.min(m, j.doorTotal), Infinity);
  const minArr = capped.reduce((m, j) => Math.min(m, j.arrMin), Infinity);
  for (const j of capped) {
    const arrStr = j.legs[j.legs.length - 1].arr;
    const notes = [];
    if (j.arrMin === minArr) notes.push(`Earliest arrival (${arrStr})`);
    else notes.push(`Arrives ${j.arrMin - minArr} min later (${arrStr})`);
    if (j.doorTotal === minDoor) notes.push(`Lowest door total (₹${j.doorTotal})`);
    else notes.push(`+₹${j.doorTotal - minDoor} door vs lowest`);
    notes.push(j.changes === 0 ? 'Direct' : `${j.changes} change (${j.interchange} min)`);
    j.decidingDifference = notes.join(' · ');
  }

  return { journeys: capped, excluded };
}

function buildExplain(j) {
  const parts = [];
  for (const leg of j.legs) {
    parts.push(
      leg.serviceId +
        ' ' +
        (leg.railType === 'bullet' ? 'Bullet' : 'Local') +
        ' ' +
        provider.getStation(leg.from).name +
        '→' +
        provider.getStation(leg.to).name +
        ' ' +
        leg.dep +
        '–' +
        leg.arr +
        ' ₹' +
        leg.fare
    );
  }
  return parts.join(' · ');
}

// ---- Express app ----
const app = express();
app.use(cors());
app.use(express.json());

// health
app.get('/api/health', (req, res) => {
  const ds = getDemoState();
  res.json({ ok: true, demoDate: DEMO_DATE, clock: ds.clock });
});

// scenario / reference data
app.get('/api/scenario', (req, res) => res.json(provider.getScenario()));
app.get('/api/stations', (req, res) => res.json(provider.getStations()));

// search
app.get('/api/search', (req, res) => {
  try {
    const {
      date = DEMO_DATE,
      from,
      to,
      mode = 'bullet',
      party,
      budget,
      budgetTarget,
      budgetMode,
      budgetScope = 'rail',
      firstMile = 'bus',
      lastMile = 'bus',
      stepFree,
      sort = 'time',
    } = req.query;
    if (!from || !to) return res.status(400).json({ error: 'from and to required' });
    if (!provider.isValidDateInWindow(date)) {
      return res.status(400).json({ error: `invalid date; expected YYYY-MM-DD in ${provider.CALENDAR_START}..${provider.CALENDAR_END}` });
    }
    ensureDateSeeded(db, date);
    const { journeys, excluded } = searchJourneys({
      date,
      from,
      to,
      mode,
      party: parseInt(party || '1', 10),
      budget: budget != null && budget !== '' ? parseInt(budget, 10) : null,
      budgetTarget: budgetTarget != null && budgetTarget !== '' ? parseInt(budgetTarget, 10) : null,
      budgetMode: budgetMode || null,
      budgetScope,
      firstMile,
      lastMile,
      stepFree: stepFree === 'true',
      sort,
    });
    res.json({
      from,
      to,
      date,
      mode,
      count: journeys.length,
      journeys,
      excluded,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// seats for a run (checks BOTH bookings AND active unexpired holds)
app.get('/api/runs/:id/seats', (req, res) => {
  try {
    const { id } = req.params;
    const { from, to, date = DEMO_DATE } = req.query;
    const requestedClass = req.query.class ? String(req.query.class) : provider.getDefaultClass();
    const cls = provider.getClass(requestedClass);
    if (!cls) {
      return res.status(400).json({ error: `invalid class; expected ${provider.getClasses().map((c) => c.id).join(' or ')}` });
    }
    if (!provider.isValidDateInWindow(date)) {
      return res.status(400).json({ error: `invalid date; expected YYYY-MM-DD in ${provider.CALENDAR_START}..${provider.CALENDAR_END}` });
    }
    const svc = provider.getService(id);
    if (!svc) return res.status(404).json({ error: 'unknown run' });
    ensureDateSeeded(db, date);
    const stops = svc.stops;
    const fromIdx = stops.findIndex((s) => s.station === from);
    const toIdx = stops.findIndex((s) => s.station === to);
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= toIdx) {
      return res.status(400).json({ error: 'invalid from/to for this run' });
    }
    const segments = [];
    for (let seg = fromIdx; seg < toIdx; seg++) segments.push(seg);
    const formationList = cls.formation;
    const seatLayout = cls.seatLayout;
    const now = Date.now();
    const availability = [];
    for (const coach of formationList) {
      const coachSeatList = [];
      for (const row of seatLayout.rows) {
        for (const letter of seatLayout.letters) {
          const label = row + letter;
          let free = true;
          for (const seg of segments) {
            const occ = dbGet(
              'SELECT bookingId, holdId, expiresAt FROM seat_occupancy WHERE date=? AND runId=? AND segmentIndex=? AND coach=? AND seat=?',
              [date, id, seg, coach, label]
            );
            const takenByBooking = occ && occ.bookingId;
            const takenByHold = occ && occ.holdId && occ.expiresAt && now < occ.expiresAt;
            if (takenByBooking || takenByHold) {
              free = false;
              break;
            }
          }
          coachSeatList.push({
            label,
            row,
            letter,
            free,
            coach,
            window: seatLayout.windows.includes(letter),
          });
        }
      }
      availability.push({ coach, seats: coachSeatList });
    }
    res.json({
      runId: id,
      date,
      classId: cls.id,
      className: cls.name,
      fareMultiplier: cls.fareMultiplier,
      from,
      to,
      segments,
      formation: formationList,
      seatLayout,
      availability,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// create a hold
app.post('/api/holds', (req, res) => {
  try {
    const { journeyId, revision, seats, ownerSession, ttlMinutes = 10, date = DEMO_DATE } = req.body;
    if (!journeyId || !seats || !ownerSession) {
      return res.status(400).json({ error: 'journeyId, seats, ownerSession required' });
    }
    if (!provider.isValidDateInWindow(date)) {
      return res.status(400).json({ error: `invalid date; expected YYYY-MM-DD in ${provider.CALENDAR_START}..${provider.CALENDAR_END}` });
    }
    ensureDateSeeded(db, date);
    const idempotencyKey = req.body.idempotencyKey || crypto.randomBytes(16).toString('hex');
    const now = Date.now();

    if (req.body.idempotencyKey) {
      const existingHold = dbGet('SELECT * FROM holds WHERE idempotencyKey=? AND ownerSession=?', [
        idempotencyKey,
        ownerSession,
      ]);
      if (existingHold && existingHold.expiresAt > now) {
        return res.json({
          holdId: existingHold.id,
          expiresAt: existingHold.expiresAt,
          ttlMinutes,
          idempotencyKey,
          date: existingHold.date || date,
          retried: true,
        });
      }
    }

    const holdId = 'hold_' + crypto.randomBytes(8).toString('hex');
    const expiresAt = now + ttlMinutes * 60000;

    let success = true;
    let holdErr = '';
    const normalizedSeats = seats.map((s) => ({
      ...s,
      classId: resolveSeatClassId(s),
    }));
    for (const s of normalizedSeats) {
      if (!provider.getClass(s.classId)) {
        return res.status(400).json({ error: 'invalid class: ' + s.classId });
      }
    }
    try {
      transaction(() => {
        for (const s of normalizedSeats) {
          const occ = dbGet(
            'SELECT bookingId, holdId, expiresAt FROM seat_occupancy WHERE date=? AND runId=? AND segmentIndex=? AND coach=? AND seat=?',
            [date, s.serviceId, s.segmentIndex, s.coach, s.seat]
          );
          if (!occ) throw new Error('unknown seat: ' + s.serviceId + ' ' + s.coach + '/' + s.seat);
          const takenByBooking = occ.bookingId;
          const takenByHold = occ.holdId && occ.expiresAt && now < occ.expiresAt;
          if (takenByBooking || takenByHold) {
            throw new Error('conflict: ' + s.serviceId + ' ' + s.coach + '/' + s.seat);
          }
        }
        for (const s of normalizedSeats) {
          db.prepare(
            'UPDATE seat_occupancy SET holdId=?, expiresAt=?, bookingId=NULL WHERE date=? AND runId=? AND segmentIndex=? AND coach=? AND seat=?'
          ).run([holdId, expiresAt, date, s.serviceId, s.segmentIndex, s.coach, s.seat]);
        }
        db.prepare(
          'INSERT OR REPLACE INTO holds (id, date, ownerSession, journeyId, revision, seats, expiresAt, createdAt, idempotencyKey) VALUES (?,?,?,?,?,?,?,?,?)'
        ).run([holdId, date, ownerSession, journeyId, revision, JSON.stringify(normalizedSeats), expiresAt, now, idempotencyKey]);
        return true;
      });
    } catch (err) {
      success = false;
      holdErr = err.message;
    }
    if (!success) {
      return res.status(409).json({ error: holdErr || 'some seats were taken; refresh availability' });
    }
    saveDb();
    res.json({ holdId, expiresAt, ttlMinutes, idempotencyKey, date });
  } catch (err) {
    res.status(409).json({ error: err.message || 'hold failed' });
  }
});

function releaseHoldSeatsInTx(holdId) {
  const hold = dbGet('SELECT * FROM holds WHERE id=?', [holdId]);
  if (!hold) return;
  const date = hold.date || DEMO_DATE;
  const seats = JSON.parse(hold.seats);
  for (const s of seats) {
    db.prepare(
      'UPDATE seat_occupancy SET holdId=NULL, expiresAt=NULL WHERE date=? AND runId=? AND segmentIndex=? AND coach=? AND seat=? AND holdId=?'
    ).run([date, s.serviceId, s.segmentIndex, s.coach, s.seat, holdId]);
  }
  db.prepare('DELETE FROM holds WHERE id=?').run([holdId]);
}

function releaseHoldSeats(holdId) {
  releaseHoldSeatsInTx(holdId);
  saveDb();
}

function getQrSecret() {
  return process.env.MAHSR_QR_SECRET || 'demo-secret-change-in-prod';
}

function computeBookingHmac(bookingId, date, passengersJson, legs) {
  const legStr = (legs || [])
    .map((l) => `${l.classId || resolveSeatClassId(l)}:${l.coach}/${l.seat}`)
    .join(',');
  const payload = `${bookingId}|${date}|${passengersJson}|${legStr}`;
  return crypto.createHmac('sha256', getQrSecret()).update(payload).digest('hex');
}

function legDetailsForSeat(seat) {
  if (seat.from && seat.to) return { from: seat.from, to: seat.to, dep: seat.dep, arr: seat.arr };
  const svc = provider.getServices().find((item) => item.id === seat.serviceId);
  const fromStop = svc && svc.stops[seat.segmentIndex];
  const toStop = svc && svc.stops[seat.segmentIndex + 1];
  if (!fromStop || !toStop) return null;
  return {
    from: seat.from || fromStop.station,
    to: seat.to || toStop.station,
    dep: seat.dep || fromStop.dep || fromStop.arr,
    arr: seat.arr || toStop.arr || toStop.dep,
  };
}

// confirm booking
app.post('/api/bookings', (req, res) => {
  try {
    const { holdId, ownerSession, passengers, idempotencyKey } = req.body;
    if (!holdId || !ownerSession || !passengers || !idempotencyKey) {
      return res.status(400).json({ error: 'holdId, ownerSession, passengers, idempotencyKey required' });
    }
    if (req.body.date != null && !provider.isValidDateInWindow(req.body.date)) {
      return res.status(400).json({ error: `invalid date; expected YYYY-MM-DD in ${provider.CALENDAR_START}..${provider.CALENDAR_END}` });
    }

    const existing = dbGet('SELECT * FROM bookings WHERE idempotencyKey=?', [idempotencyKey]);
    if (existing) {
      return res.json({ bookingId: existing.id, status: existing.status, retried: true });
    }

    let bookingId;
    try {
      transaction(() => {
        const hold = dbGet('SELECT * FROM holds WHERE id=? AND ownerSession=?', [holdId, ownerSession]);
        if (!hold) throw new Error('hold not found for this session');
        const holdDate = hold.date || DEMO_DATE;
        const now = Date.now();
        if (now > hold.expiresAt) {
          releaseHoldSeatsInTx(hold.id);
          throw new Error('hold expired');
        }
        const seats = JSON.parse(hold.seats);
        // Revalidate every seat is still held by this holdId
        for (const s of seats) {
          const occ = dbGet(
            'SELECT holdId, bookingId FROM seat_occupancy WHERE date=? AND runId=? AND segmentIndex=? AND coach=? AND seat=?',
            [holdDate, s.serviceId, s.segmentIndex, s.coach, s.seat]
          );
          if (!occ || occ.bookingId || occ.holdId !== holdId) {
            throw new Error('conflict: seat no longer held ' + s.serviceId + ' ' + s.coach + '/' + s.seat);
          }
        }

        bookingId = 'bk_' + crypto.randomBytes(8).toString('hex');
        db.prepare(
          'INSERT INTO bookings (id, date, ownerSession, holdId, idempotencyKey, passengers, status, createdAt, updatedAt) VALUES (?,?,?,?,?,?,?,?,?)'
        ).run([bookingId, holdDate, ownerSession, holdId, idempotencyKey, JSON.stringify(passengers), 'booked', now, now]);

        const segFare = (serviceId, segmentIndex) => {
          const row = dbGet('SELECT fare FROM segment_fares WHERE serviceId=? AND segmentIndex=?', [
            serviceId,
            segmentIndex,
          ]);
          return (row && row.fare) || 0;
        };

        for (const s of seats) {
          db.prepare(
            'UPDATE seat_occupancy SET holdId=NULL, bookingId=?, expiresAt=NULL WHERE date=? AND runId=? AND segmentIndex=? AND coach=? AND seat=? AND holdId=?'
          ).run([bookingId, holdDate, s.serviceId, s.segmentIndex, s.coach, s.seat, holdId]);
        }
        db.prepare('DELETE FROM holds WHERE id=?').run([holdId]);

        const initPlatform = provider.getInitialPlatform();
        let li = 0;
        const insertedLegs = [];
        for (const s of seats) {
          const seatClassId = resolveSeatClassId(s);
          const cls = provider.getClass(seatClassId);
          if (!cls) throw new Error('invalid class: ' + seatClassId);
          const details = legDetailsForSeat(s);
          if (!details) {
            throw new Error('missing leg details for ' + s.serviceId + ' segment ' + s.segmentIndex);
          }
          const legFare = Math.round(segFare(s.serviceId, s.segmentIndex) * (cls.fareMultiplier || 1));
          const legZone = defaultZoneForService(s.serviceId, s.coach);
          insertedLegs.push({ classId: cls.id, coach: s.coach, seat: s.seat });
          db.prepare(
            'INSERT INTO booking_legs (bookingId, legIndex, serviceId, fromStation, toStation, dep, arr, coach, seat, fare, platform, zone, classId) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
          ).run([
            bookingId,
            li++,
            s.serviceId,
            details.from,
            details.to,
            details.dep,
            details.arr,
            s.coach,
            s.seat,
            legFare,
            initPlatform,
            legZone,
            cls.id,
          ]);
        }

        const hmac = computeBookingHmac(bookingId, holdDate, JSON.stringify(passengers), insertedLegs);
        db.prepare('UPDATE bookings SET hmac_signature=? WHERE id=?').run([hmac, bookingId]);

        const first = seats[0] || {};
        const initZone = defaultZoneForService(first.serviceId, first.coach);
        db.prepare(
          'INSERT OR REPLACE INTO trip_state (tripId, platform, previousPlatform, zone, delayMinutes, revision) VALUES (?,?,NULL,?,0,1)'
        ).run([bookingId, initPlatform, initZone]);
        db.prepare('UPDATE demo_state SET activeTripId=? WHERE id=1').run([bookingId]);
        return bookingId;
      });
    } catch (err) {
      saveDb();
      return res.status(409).json({ error: err && err.message ? err.message : 'booking failed' });
    }
    saveDb();
    res.json({ bookingId, status: 'booked' });
  } catch (err) {
    res.status(409).json({ error: err.message || 'booking failed' });
  }
});

// release expired holds
app.post('/api/admin/release-expired-holds', (req, res) => {
  const now = Date.now();
  const expired = dbAll('SELECT id FROM holds WHERE expiresAt < ?', [now]);
  for (const h of expired) releaseHoldSeats(h.id);
  saveDb();
  res.json({ released: expired.length });
});

function zoneForCoachOnPlatform(serviceId, coachId, platform) {
  if (!serviceId || !coachId) return 'D';
  const pf = provider.getPlatformZoneOrder()[String(platform)] || [];
  if (pf.length === 0) return 'D';
  const clsId = String(coachId).startsWith('E') ? 'EC' : 'CC';
  const formation = provider.getFormation(clsId);
  const idx = formation.indexOf(coachId);
  return idx >= 0 ? pf[idx % pf.length] : 'D';
}
function defaultZoneForService(serviceId, coachId) {
  return zoneForCoachOnPlatform(serviceId, coachId, provider.getInitialPlatform());
}

function computeOnboardProgress({ legs, delayMinutes = 0, clock, status }) {
  if (!legs || legs.length === 0) return null;
  const scenario = provider.getScenario();
  const corridorLengthKm = scenario.corridorLengthKm || 508;
  const maxSpeedKmh = scenario.maxSpeedKmh || 320;
  const cruiseSpeedKmh = scenario.cruiseSpeedKmh || 300;
  const stationOrder = ['M', 'THN', 'VIR', 'BSR', 'VAP', 'BLM', 'SRT', 'BRC', 'VDD', 'AND', 'ADI', 'SBR'];
  const distances = scenario.stationDistancesKm || {};

  // Cumulative km from M for each of the 12 corridor stations
  const cumulativeKm = { M: 0 };
  for (let i = 1; i < stationOrder.length; i++) {
    const prev = stationOrder[i - 1];
    const curr = stationOrder[i];
    const segKm = distances[`${prev}-${curr}`] || 0;
    cumulativeKm[curr] = cumulativeKm[prev] + segKm;
  }
  const rawMaxKm = cumulativeKm[stationOrder[stationOrder.length - 1]] || 1;
  const scaledKm = (code) => Math.round(((cumulativeKm[code] || 0) / rawMaxKm) * corridorLengthKm);

  const clockMin = hhmmToMinutes(clock) || 0;
  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];
  const firstDepMin = hhmmToMinutes(firstLeg.dep);
  const lastArrMin = hhmmToMinutes(lastLeg.arr) + delayMinutes;
  const stName = (id) => (provider.getStation(id) ? provider.getStation(id).name : id);

  // Build stop times map from booked legs + underlying service stops
  const stopTimes = {};
  for (const leg of legs) {
    const svc = provider.getService(leg.serviceId);
    if (svc && Array.isArray(svc.stops)) {
      for (const st of svc.stops) {
        if (!stopTimes[st.station]) {
          stopTimes[st.station] = {
            arr: st.arr ? minutesToHhmm(hhmmToMinutes(st.arr) + delayMinutes) : null,
            dep: st.dep ? minutesToHhmm(hhmmToMinutes(st.dep) + delayMinutes) : null,
          };
        }
      }
    }
    if (leg.fromStation && !stopTimes[leg.fromStation]) {
      stopTimes[leg.fromStation] = { arr: null, dep: minutesToHhmm(hhmmToMinutes(leg.dep) + delayMinutes) };
    }
    if (leg.toStation && !stopTimes[leg.toStation]) {
      stopTimes[leg.toStation] = { arr: minutesToHhmm(hhmmToMinutes(leg.arr) + delayMinutes), dep: null };
    }
  }

  let baseResult;
  if (status === 'arrived' || clockMin >= lastArrMin) {
    baseResult = {
      status: 'arrived',
      section: `Arrived at ${stName(lastLeg.toStation)}`,
      nextStop: stName(lastLeg.toStation),
      nextStopId: lastLeg.toStation,
      eta: lastLeg.arr,
      delayedEta: minutesToHhmm(lastArrMin),
      progressPct: 100,
    };
  } else if (status !== 'boarded' && clockMin < firstDepMin) {
    baseResult = {
      status: 'pre_boarding',
      section: `At ${stName(firstLeg.fromStation)}`,
      nextStop: stName(firstLeg.toStation),
      nextStopId: firstLeg.toStation,
      eta: firstLeg.arr,
      delayedEta: minutesToHhmm(hhmmToMinutes(firstLeg.arr) + delayMinutes),
      progressPct: 0,
    };
  } else {
    let activeLeg = firstLeg;
    for (const leg of legs) {
      const d = hhmmToMinutes(leg.dep);
      const a = hhmmToMinutes(leg.arr) + delayMinutes;
      if (clockMin >= d && clockMin <= a) {
        activeLeg = leg;
        break;
      }
      if (clockMin > a) activeLeg = leg;
    }
    const totalDur = Math.max(1, lastArrMin - firstDepMin);
    const progressPct = Math.max(0, Math.min(100, Math.round(((clockMin - firstDepMin) / totalDur) * 100)));
    const activeArrMin = hhmmToMinutes(activeLeg.arr);
    baseResult = {
      status: 'onboard',
      section: `${stName(activeLeg.fromStation)} → ${stName(activeLeg.toStation)}`,
      nextStop: stName(activeLeg.toStation),
      nextStopId: activeLeg.toStation,
      eta: activeLeg.arr,
      delayedEta: minutesToHhmm(activeArrMin + delayMinutes),
      progressPct,
    };
  }

  const startKm = scaledKm(firstLeg.fromStation);
  const endKm = scaledKm(lastLeg.toStation);
  const tripSpanKm = Math.max(0, endKm - startKm);
  const distanceTravelledKm =
    baseResult.status === 'arrived'
      ? corridorLengthKm
      : baseResult.status === 'pre_boarding'
      ? 0
      : Math.min(corridorLengthKm, startKm + Math.round((tripSpanKm * baseResult.progressPct) / 100));
  const distanceRemainingKm = Math.max(0, corridorLengthKm - distanceTravelledKm);
  const speedKmh = baseResult.status === 'onboard' ? cruiseSpeedKmh : 0;

  const nextStopIdx = stationOrder.indexOf(baseResult.nextStopId);
  const stationTimeline = stationOrder.map((code, idx) => {
    let stopStatus = 'upcoming';
    if (baseResult.status === 'arrived') {
      stopStatus = 'passed';
    } else if (nextStopIdx >= 0) {
      if (idx < nextStopIdx) stopStatus = 'passed';
      else if (idx === nextStopIdx) stopStatus = 'current';
      else stopStatus = 'upcoming';
    }
    const t = stopTimes[code] || { arr: null, dep: null };
    return {
      code,
      name: stName(code),
      arr: t.arr,
      dep: t.dep,
      distanceFromStart: scaledKm(code),
      status: stopStatus,
    };
  });

  return {
    ...baseResult,
    speedKmh,
    maxSpeedKmh,
    distanceTravelledKm,
    distanceRemainingKm,
    corridorLengthKm,
    stationTimeline,
  };
}

function computeDisruptionAlternatives({ date, legs, clock, stepFree }) {
  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];
  const from = firstLeg ? firstLeg.fromStation : 'BSR';
  const to = lastLeg ? lastLeg.toStation : 'ADI';
  const clockMin = hhmmToMinutes(clock) || 0;
  const alts = [];
  for (const e of EDGES) {
    if (e.from !== from || e.to !== to) continue;
    if (firstLeg && e.serviceId === firstLeg.serviceId) continue;
    if (e.depMin <= clockMin) continue;
    alts.push({
      journeyId: e.serviceId,
      legs: [e],
      railFare: e.fare,
      dep: e.dep,
      arr: e.arr,
      planningOnly: true,
      accessible: true,
      note: stepFree ? 'Step-free access preserved (planning-only; no automatic ticket exchange).' : 'Planning-only alternative.',
    });
  }
  // Also allow Surat -> Ahmedabad H3 if after 09:00 or from Surat
  if (alts.length < 2) {
    const h2 = EDGES.find((e) => e.serviceId === 'H2' && e.from === 'BSR' && e.to === 'SRT');
    const h3 = EDGES.find((e) => e.serviceId === 'H3' && e.from === 'SRT' && e.to === 'ADI');
    if (h2 && h3 && h2.depMin > clockMin) {
      alts.push({
        journeyId: 'H2->H3',
        legs: [h2, h3],
        railFare: h2.fare + h3.fare,
        dep: h2.dep,
        arr: h3.arr,
        planningOnly: true,
        accessible: true,
        note: 'Connecting bullet via Surat (20 min transfer, planning-only).',
      });
    }
  }
  return alts.slice(0, 2);
}

// trip snapshot
app.get('/api/trips/:id', (req, res) => {
  try {
    const { id } = req.params;
    const stepFree = req.query.stepFree !== 'false';
    const b = dbGet('SELECT * FROM bookings WHERE id=?', [id]);
    if (!b) return res.status(404).json({ error: 'booking not found' });
    const legs = dbAll('SELECT * FROM booking_legs WHERE bookingId=? ORDER BY legIndex', [id]);
    const ts = dbGet('SELECT * FROM trip_state WHERE tripId=?', [id]) || {};
    const demoState = getDemoState();
    const revision = ts.revision || 1;
    const firstLeg = legs[0] || {};
    const lastLeg = legs[legs.length - 1] || firstLeg;
    const svc = provider.getService(firstLeg.serviceId);
    const platform = ts.platform != null ? ts.platform : provider.getInitialPlatform();
    const previousPlatform = ts.previousPlatform != null ? ts.previousPlatform : null;
    const zone = ts.zone || defaultZoneForService(firstLeg.serviceId, firstLeg.coach);
    const delayMinutes = ts.delayMinutes || 0;
    const tripDate = b.date || DEMO_DATE;

    const stationRoute = computeStationRoute({
      platform,
      zone,
      stepFree,
      liftClosed: demoState.liftClosed,
    });
    const firstMile = computeFirstMile({
      serviceId: firstLeg.serviceId,
      clockMin: hhmmToMinutes(demoState.clock),
      mode: req.query.firstMile || 'bus',
      stationWalkMinutes: stationRoute.reachable ? stationRoute.totalMinutes : 9,
      isDefaultDate: tripDate === DEMO_DATE,
    });
    const lastMile = computeLastMile({
      arrMin: hhmmToMinutes(lastLeg.arr) || 660,
      delayMinutes,
      mode: req.query.lastMile || 'bus',
    });
    const onboardProgress = computeOnboardProgress({
      legs,
      delayMinutes,
      clock: demoState.clock,
      status: b.status,
    });
    const disruptionAlternatives = demoState.connectionUnavailable
      ? computeDisruptionAlternatives({ date: tripDate, legs, clock: demoState.clock, stepFree })
      : [];
    const alerts = dbAll('SELECT * FROM alerts WHERE tripId=? ORDER BY id', [id]);

    const qrData = JSON.stringify({
      bookingId: b.id,
      hmac: b.hmac_signature || '',
      iat: b.createdAt || Date.now(),
    });

    res.json({
      tripId: b.id,
      bookingId: b.id,
      status: b.status,
      passengers: JSON.parse(b.passengers || '[]'),
      createdAt: b.createdAt,
      hmacSignature: b.hmac_signature || '',
      qrData,
      revision,
      service: svc ? { id: svc.id, name: svc.name || svc.id, railType: svc.railType } : null,
      legs,
      platform,
      previousPlatform,
      zone,
      delayMinutes,
      date: tripDate,
      stationRoute,
      firstMile,
      lastMile,
      onboardProgress,
      disruptionAlternatives,
      demoState,
      alerts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// verify ticket QR HMAC-SHA256
app.get('/api/tickets/:id/verify', (req, res) => {
  try {
    const booking = dbGet('SELECT * FROM bookings WHERE id=?', [req.params.id]);
    if (!booking) return res.status(404).json({ valid: false, error: 'Not found' });
    const legs = dbAll('SELECT classId, coach, seat FROM booking_legs WHERE bookingId=? ORDER BY legIndex', [booking.id]);
    const expected = computeBookingHmac(booking.id, booking.date, booking.passengers, legs);
    const supplied = req.query.hmac != null ? String(req.query.hmac) : booking.hmac_signature;
    const valid = Boolean(booking.hmac_signature) && supplied === expected && booking.hmac_signature === expected;
    res.json({ valid, bookingId: booking.id, verifiedAt: Date.now() });
  } catch (err) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

// events for a trip (poll by revision / after)
app.get('/api/trips/:id/events', (req, res) => {
  const { id } = req.params;
  const { after } = req.query;
  const ts = dbGet('SELECT revision FROM trip_state WHERE tripId=?', [id]);
  const revision = (ts && ts.revision) || 1;
  const rows = dbAll('SELECT * FROM alerts WHERE tripId=? ORDER BY id', [id]);
  let filtered = rows;
  if (after != null) {
    const n = parseInt(after, 10);
    if (!isNaN(n)) filtered = rows.filter((r) => r.id > n);
  }
  res.json({ tripId: id, revision, events: filtered, count: filtered.length });
});

// demo event injector
app.post('/api/demo/events', (req, res) => {
  try {
    const { tripId: reqTripId, type, current, serviceTime, previous, eventId, delta } = req.body;
    const now = Date.now();
    const demoState = getDemoState();
    const tripId = reqTripId || demoState.activeTripId;

    // Deduplicate by eventId
    if (eventId && demoState.processedEventIds.includes(eventId)) {
      const ts = tripId ? dbGet('SELECT * FROM trip_state WHERE tripId=?', [tripId]) || {} : {};
      return res.json({
        ok: true,
        deduplicated: true,
        revision: ts.revision || 1,
        platform: ts.platform != null ? ts.platform : provider.getInitialPlatform(),
        zone: ts.zone || 'D',
        demoState,
      });
    }

    let effectiveType = type;
    let effectiveCurrent = current;
    let effectivePrevious = previous;
    let effectiveServiceTime = serviceTime;
    let eventMessage = null;
    let nextSeq = demoState.eventSeq;

    if (type === 'next_event') {
      const script = provider.getDemoEventsScript();
      const nextStep = script[nextSeq];
      if (!nextStep) {
        return res.status(409).json({ error: 'All scripted demo events have already been played.' });
      }
      nextSeq += 1;
      effectiveType = nextStep.type;
      effectiveCurrent = nextStep.current != null ? nextStep.current : null;
      effectivePrevious = nextStep.previous != null ? nextStep.previous : null;
      effectiveServiceTime = nextStep.serviceTime;
      eventMessage = nextStep.message;
    }

    const ts = tripId ? dbGet('SELECT * FROM trip_state WHERE tripId=?', [tripId]) || {} : {};
    const revision = (ts.revision || 0) + 1;
    let platform = ts.platform != null ? ts.platform : provider.getInitialPlatform();
    let previousPlatform = ts.previousPlatform != null ? ts.previousPlatform : null;
    let zone = ts.zone || 'D';
    let delayMinutes = ts.delayMinutes || 0;
    let liftClosed = demoState.liftClosed;
    let connectionUnavailable = demoState.connectionUnavailable;
    let clock = demoState.clock;

    if (req.body.clock) {
      clock = req.body.clock;
    } else if (type === 'next_event' && effectiveServiceTime) {
      clock = effectiveServiceTime;
    }

    if (effectiveType === 'platform_change') {
      previousPlatform = effectivePrevious != null ? parseInt(effectivePrevious, 10) : platform;
      platform = effectiveCurrent != null ? parseInt(effectiveCurrent, 10) : platform;
      if (tripId) {
        const legs = dbAll('SELECT * FROM booking_legs WHERE bookingId=? ORDER BY legIndex', [tripId]);
        for (const leg of legs) {
          const legZone = zoneForCoachOnPlatform(leg.serviceId, leg.coach, platform);
          db.prepare('UPDATE booking_legs SET platform=?, zone=? WHERE bookingId=? AND legIndex=?')
            .run([platform, legZone, tripId, leg.legIndex]);
        }
        const svcId = legs && legs[0] ? legs[0].serviceId : 'H1';
        const coach = legs && legs[0] ? legs[0].coach : 'C2';
        zone = zoneForCoachOnPlatform(svcId, coach, platform);
      }
      eventMessage = eventMessage || `Platform changed from ${previousPlatform} to ${platform}.`;
    } else if (effectiveType === 'delay_minutes') {
      if (delta != null) {
        const deltaVal = parseInt(delta, 10);
        if (!Number.isNaN(deltaVal)) delayMinutes = Math.max(0, delayMinutes + deltaVal);
      } else if (effectiveCurrent != null) {
        const currentVal = parseInt(effectiveCurrent, 10);
        if (!Number.isNaN(currentVal)) delayMinutes = currentVal;
      }
      eventMessage = eventMessage || `Service delayed by +${delayMinutes} minutes.`;
    } else if (effectiveType === 'close_lift' || effectiveType === 'lift_closed') {
      liftClosed = true;
      eventMessage = eventMessage || 'Lift closed. Step-free route requires station assistance.';
    } else if (effectiveType === 'open_lift' || effectiveType === 'lift_opened') {
      liftClosed = false;
      eventMessage = eventMessage || 'Lift reopened. Step-free route available.';
    } else if (effectiveType === 'make_connection_unavailable' || effectiveType === 'connection_unavailable') {
      connectionUnavailable = true;
      eventMessage = eventMessage || 'Connection marked unavailable. Review planning-only alternatives.';
    } else if (effectiveType === 'departure_in_30' || effectiveType === 'reminder') {
      eventMessage = eventMessage || 'Departure in 30 minutes (H1 Corridor Express at 08:30).';
    } else if (effectiveType === 'boarding_open' || effectiveType === 'boarding') {
      eventMessage = eventMessage || 'Boarding open — proceed to the current platform.';
    } else if (effectiveType === 'board') {
      if (tripId) db.prepare('UPDATE bookings SET status=?, updatedAt=? WHERE id=?').run(['boarded', now, tripId]);
      eventMessage = eventMessage || 'Boarded train.';
    } else if (effectiveType === 'arrive' || effectiveType === 'arrival') {
      if (tripId) db.prepare('UPDATE bookings SET status=?, updatedAt=? WHERE id=?').run(['arrived', now, tripId]);
      eventMessage = eventMessage || 'Arrived at Ahmedabad Exit 2, Bay B.';
    }

    const processedIds = [...demoState.processedEventIds];
    if (eventId) processedIds.push(eventId);

    db.prepare(
      'UPDATE demo_state SET clock=?, liftClosed=?, connectionUnavailable=?, eventSeq=?, processedEventIds=? WHERE id=1'
    ).run([clock, liftClosed ? 1 : 0, connectionUnavailable ? 1 : 0, nextSeq, JSON.stringify(processedIds)]);

    if (tripId) {
      db.prepare(
        'INSERT OR REPLACE INTO trip_state (tripId, platform, previousPlatform, zone, delayMinutes, revision) VALUES (?,?,?,?,?,?)'
      ).run([tripId, platform, previousPlatform, zone, delayMinutes, revision]);
      db.prepare(
        'INSERT INTO alerts (tripId, type, previous, current, serviceTime, message, createdAt) VALUES (?,?,?,?,?,?,?)'
      ).run([
        tripId,
        effectiveType,
        effectivePrevious != null ? String(effectivePrevious) : null,
        effectiveCurrent != null ? String(effectiveCurrent) : (effectiveType === 'delay_minutes' && delta != null ? String(delayMinutes) : null),
        effectiveServiceTime || clock,
        eventMessage,
        now,
      ]);
    }

    saveDb();
    res.json({
      ok: true,
      type: effectiveType,
      revision,
      platform,
      previousPlatform,
      zone,
      delayMinutes,
      clock,
      liftClosed,
      connectionUnavailable,
      eventSeq: nextSeq,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// demo reset
app.post('/api/demo/reset', (req, res) => {
  try {
    const tables = ['services', 'service_stops', 'segment_fares', 'seat_occupancy', 'holds', 'bookings', 'booking_legs', 'trip_state', 'alerts', 'demo_state', 'meta'];
    for (const t of tables) db.exec(`DELETE FROM ${t}`);
    seedIfEmpty();
    res.json({ ok: true, date: DEMO_DATE, clock: provider.getInitialClock() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// rule-based guide & NLP planner
function parseGuideQuery(raw) {
  const q = String(raw || '').toLowerCase();
  const parsedFields = {};
  let unknownPlace = null;

  // Date parsing
  const isoDateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(q);
  if (isoDateMatch && provider.isValidDateInWindow(isoDateMatch[1])) {
    parsedFields.date = isoDateMatch[1];
  } else if (q.includes('28 jan') || q.includes('2027-01-28') || q.includes('jan 28') || q.includes('28th')) {
    parsedFields.date = '2027-01-28';
  } else if (q.includes('30 jan') || q.includes('2027-01-30') || q.includes('jan 30') || q.includes('30th') || q.includes('tomorrow')) {
    parsedFields.date = '2027-01-30';
  } else if (q.includes('29 jan') || q.includes('2027-01-29') || q.includes('jan 29') || q.includes('29th') || q.includes('today')) {
    parsedFields.date = '2027-01-29';
  }

  // Station parsing
  const stationPositions = [];
  const stationPatterns = [
    { id: 'M', name: 'mumbai' },
    { id: 'M', name: 'bkc' },
    { id: 'THN', name: 'thane' },
    { id: 'VIR', name: 'virar' },
    { id: 'BSR', name: 'boisar' },
    { id: 'VAP', name: 'vapi' },
    { id: 'BLM', name: 'bilimora' },
    { id: 'SRT', name: 'surat' },
    { id: 'BRC', name: 'bharuch' },
    { id: 'VDD', name: 'vadodara' },
    { id: 'VDD', name: 'baroda' },
    { id: 'AND', name: 'anand' },
    { id: 'ADI', name: 'ahmedabad' },
    { id: 'SBR', name: 'sabarmati' },
  ];
  for (const sp of stationPatterns) {
    const idx = q.indexOf(sp.name);
    if (idx >= 0 && !stationPositions.some((p) => p.id === sp.id)) {
      stationPositions.push({ id: sp.id, idx, matchName: sp.name });
    }
  }
  stationPositions.sort((a, b) => a.idx - b.idx);
  if (stationPositions.length >= 2) {
    parsedFields.from = stationPositions[0].id;
    parsedFields.to = stationPositions[1].id;
  } else if (stationPositions.length === 1) {
    if (q.includes('to ' + stationPositions[0].matchName)) {
      parsedFields.to = stationPositions[0].id;
      if (parsedFields.to !== 'BSR') parsedFields.from = 'BSR';
    } else {
      parsedFields.from = stationPositions[0].id;
    }
  }

  // Unknown place check
  const knownUnsupported = ['pune', 'delhi', 'nashik', 'nagpur'];
  for (const place of knownUnsupported) {
    if (q.includes(place)) {
      unknownPlace = place[0].toUpperCase() + place.slice(1);
      break;
    }
  }

  // Mode
  if (q.includes('regular') || q.includes('slow')) parsedFields.mode = 'regular';
  else if (q.includes('all') || q.includes('both') || q.includes('any')) parsedFields.mode = 'all';
  else if (q.includes('bullet') || q.includes('fast') || q.includes('high speed')) parsedFields.mode = 'bullet';

  // Passengers
  const wordNumbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, solo: 1, couple: 2 };
  const partyDigits = /(?:party of|group of|for)\s+(\d{1,2})\s*(?:passengers?|people|persons?|adults?|travell?ers?|of us)?/.exec(q)
    || /(\d{1,2})\s*(?:passengers?|people|persons?|adults?|travell?ers?|of us)/.exec(q);
  if (partyDigits) {
    const n = parseInt(partyDigits[1], 10);
    if (n >= 1 && n <= 6) parsedFields.party = n;
  } else {
    for (const [word, n] of Object.entries(wordNumbers)) {
      if (new RegExp(`\\b${word}\\b`).test(q) && (q.includes('passenger') || q.includes('people') || q.includes('travell') || q.includes('adult') || q.includes('just me'))) {
        parsedFields.party = n;
        break;
      }
    }
    if ((q.includes('just me') || q.includes('only me') || q.includes('myself')) && !parsedFields.party) {
      parsedFields.party = 1;
    }
  }

  // Travel class
  if (q.includes('executive') || q.includes('first class') || /\bec\b/.test(q)) {
    parsedFields.classId = 'EC';
  } else if (q.includes('chair car') || q.includes('economy') || q.includes('second class') || /\bcc\b/.test(q)) {
    parsedFields.classId = 'CC';
  }

  // Budget
  const budgetMatch = /(?:₹|rs\.?|inr|budget|under|below|max)\s*(\d{2,5})/i.exec(q) || /(\d{3,5})\s*(?:rs|rupees|inr)/i.exec(q);
  if (budgetMatch) parsedFields.budget = parseInt(budgetMatch[1], 10);

  // Sort
  if (q.includes('cheap') || q.includes('lowest') || q.includes('budget')) parsedFields.sort = 'cheapest';
  else if (q.includes('fast') || q.includes('quick') || q.includes('earliest')) parsedFields.sort = 'fastest';
  else if (q.includes('effort') || q.includes('easy') || q.includes('direct') || q.includes('no change')) parsedFields.sort = 'effort';

  // Step-free
  if (q.includes('step-free') || q.includes('step free') || q.includes('wheelchair') || q.includes('lift') || q.includes('accessible') || q.includes('no stairs')) {
    parsedFields.stepFree = true;
  }

  return { parsedFields, unknownPlace };
}

function buildGuideSystemPrompt(trip, legs, demoState) {
  const scenario = provider.getScenario();
  const stationsLine = provider.getStations().map((s) => `${s.id}=${s.name}`).join(', ');
  const datesLine = provider.getDates()
    .map((d) => `${d} (H1 through-seats: ${provider.getStartingThroughSeats(d, 'H1')})`)
    .join('; ');
  const servicesLine = provider.getServices()
    .map((svc) => {
      const legsText = svc.stops
        .map((st) => `${st.station}(${st.arr || '-'}->${st.dep || '-'})`)
        .join(' ');
      const totalFare = svc.segmentFares.reduce((a, b) => a + b, 0);
      return `${svc.id} "${svc.name}" [${svc.railType}] stops: ${legsText}, segmentFares: ₹${svc.segmentFares.join(' + ₹')} (full-route railFare: ₹${totalFare})`;
    })
    .join('\n  ');
  const fm = scenario.firstMile || {};
  const lm = scenario.lastMile || {};
  const firstMileLine = `firstMile: ${fm.bus?.name || 'Local B1'} ₹${fm.bus?.fare ?? 20} / cab ₹${fm.cab?.estimatedFare ?? 130}`;
  const lastMileLine = `lastMile: ${lm.bus?.name || 'Local A2'} ₹${lm.bus?.fare ?? 30} / cab ₹${lm.cab?.estimatedFare ?? 180}`;
  const tripLine = trip
    ? `\nActive trip: id=${trip.id}, status=${trip.status}, platform=${trip.platform}, zone=${trip.zone}, legs=${JSON.stringify(legs)}, liftClosed=${Boolean(demoState?.liftClosed)}, delayMinutes=${demoState?.delayMinutes ?? 0}`
    : '';

  return [
    'You are the MAHSR Connect travel assistant. Answer concisely using ONLY these verified fixture facts:',
    `- Stations: ${stationsLine}`,
    `- Dates: ${datesLine}`,
    `- Services:\n  ${servicesLine}`,
    `- ${firstMileLine}`,
    `- ${lastMileLine}${tripLine}`,
    'If the user mentions any station outside the 12 corridor stations (M, THN, VIR, BSR, VAP, BLM, SRT, BRC, VDD, AND, ADI, SBR), state that only the Mumbai BKC – Sabarmati corridor is supported and ask which corridor stations they are travelling between.',
    'If the user asks for 2027-01-28 (28 Jan) on bullet/H1, note that H1 has 0 through-seats on 28 Jan and suggest checking 29 Jan (8 seats) or 30 Jan (14 seats) or alternative connections.',
    'Return ONLY valid JSON (no markdown fences, no extra text):',
    '{"spoken": string, "followup": string|null, "parsedFields": {"from"?: "M"|"THN"|"VIR"|"BSR"|"VAP"|"BLM"|"SRT"|"BRC"|"VDD"|"AND"|"ADI"|"SBR", "to"?: "M"|"THN"|"VIR"|"BSR"|"VAP"|"BLM"|"SRT"|"BRC"|"VDD"|"AND"|"ADI"|"SBR", "date"?: "YYYY-MM-DD", "mode"?: "bullet"|"regular"|"all", "party"?: number, "classId"?: "EC"|"CC", "budget"?: number|null, "sort"?: "cheapest"|"fastest"|"effort", "stepFree"?: boolean}}',
  ].join('\n');
}

function sanitizeParsedFields(raw, baseline) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const validStations = new Set(provider.getStations().map((s) => s.id));
  const validModes = new Set(['bullet', 'regular', 'all']);
  const validSorts = new Set(['cheapest', 'fastest', 'effort']);

  if (validStations.has(raw.from)) out.from = raw.from;
  if (validStations.has(raw.to)) out.to = raw.to;
  if (provider.isValidDateInWindow(raw.date)) out.date = raw.date;
  if (validModes.has(raw.mode)) out.mode = raw.mode;
  if (Number.isInteger(raw.party) && raw.party >= 1 && raw.party <= 6) out.party = raw.party;
  if (raw.classId === 'EC' || raw.classId === 'CC') out.classId = raw.classId;
  if (typeof raw.budget === 'number' && Number.isFinite(raw.budget) && raw.budget > 0) {
    out.budget = Math.round(raw.budget);
  } else if (raw.budget === null && baseline.budget === undefined) {
    out.budget = null;
  }
  if (validSorts.has(raw.sort)) out.sort = raw.sort;
  if (typeof raw.stepFree === 'boolean') out.stepFree = raw.stepFree;
  return out;
}

function parseLlmGuideJson(content) {
  if (typeof content !== 'string') return null;
  let cleaned = content.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(cleaned);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch (_2) {
        return null;
      }
    }
    return null;
  }
}

app.post('/api/guide', async (req, res) => {
  try {
    const { intent, tripId, lastLandmark, query } = req.body;
    const rawInput = intent || query || '';
    let trip = tripId ? dbGet('SELECT * FROM bookings WHERE id=?', [tripId]) : null;
    const legs = trip ? dbAll('SELECT * FROM booking_legs WHERE bookingId=? ORDER BY legIndex', [tripId]) : [];
    const demoState = getDemoState();

    if (trip) {
      const ts = dbGet('SELECT * FROM trip_state WHERE tripId=?', [tripId]) || {};
      trip.platform = ts.platform != null ? ts.platform : provider.getInitialPlatform();
      trip.zone = ts.zone || defaultZoneForService(legs[0] && legs[0].serviceId, legs[0] && legs[0].coach);
    }

    const answer = guideAnswer(rawInput, trip, legs, lastLandmark, demoState);
    const ruleResult = {
      answer,
      followups: answer.followups,
      followup: answer.followup,
      parsedFields: answer.parsedFields,
      spoken: answer.spoken,
      ...(trip ? { trip } : {}),
    };

    const shouldCallLlm = Boolean(process.env.NVIDIA_API_KEY)
      && process.env.MAHSR_DISABLE_LLM !== '1'
      && typeof query === 'string'
      && query.trim().length > 0
      && !intent;

    if (!shouldCallLlm) {
      return res.json({ ...ruleResult, provider: 'rules' });
    }

    try {
      const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
      const systemPrompt = buildGuideSystemPrompt(trip, legs, demoState);
      const historyMsgs = Array.isArray(req.body.history)
        ? req.body.history
            .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
            .slice(-6)
            .map((m) => ({ role: m.role, content: m.content.trim() }))
        : [];
      const callNemotron = async (reasoningEffort, timeoutMs) => {
        const resp = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}`,
          },
          body: JSON.stringify({
            model,
            reasoning_effort: reasoningEffort,
            temperature: 0.2,
            max_tokens: 450,
            messages: [
              { role: 'system', content: systemPrompt },
              ...historyMsgs,
              { role: 'user', content: query.trim() },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!resp.ok) return null;
        return resp.json();
      };

      const startedAt = Date.now();
      const initialEffort = process.env.NVIDIA_REASONING_EFFORT || 'medium';
      let data = await callNemotron(initialEffort, 9000);
      if (
        data &&
        data?.choices?.[0]?.message?.content == null &&
        data?.choices?.[0]?.finish_reason === 'length' &&
        initialEffort !== 'none'
      ) {
        const remainingMs = 9000 - (Date.now() - startedAt);
        if (remainingMs > 1500) {
          data = await callNemotron('none', remainingMs);
        }
      }

      const content = data?.choices?.[0]?.message?.content;
      const parsed = parseLlmGuideJson(content);
      if (!parsed || typeof parsed !== 'object' || typeof parsed.spoken !== 'string' || !parsed.spoken.trim()) {
        return res.json({ ...ruleResult, provider: 'rules' });
      }

      const spoken = parsed.spoken.trim();
      const followup = parsed.followup === null
        ? null
        : (typeof parsed.followup === 'string' && parsed.followup.trim() ? parsed.followup.trim() : ruleResult.followup);
      const sanitized = sanitizeParsedFields(parsed.parsedFields, ruleResult.parsedFields);
      const parsedFields = { ...ruleResult.parsedFields, ...sanitized };

      return res.json({
        ...ruleResult,
        parsedFields,
        followup,
        spoken,
        answer: { spoken, followups: ruleResult.followups },
        provider: 'nemotron-3.5-super-vl',
      });
    } catch (_) {
      return res.json({ ...ruleResult, provider: 'rules' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function guideAnswer(input, trip, legs, _lastLandmark, demoState) {
  const q = String(input || '').toLowerCase();
  const { parsedFields, unknownPlace } = parseGuideQuery(input);
  const platform = trip && trip.platform != null ? trip.platform : provider.getInitialPlatform();
  let zone = (trip && trip.zone) || 'D';
  const first = legs && legs[0] ? legs[0] : {};
  const coach = first.coach || 'C2';
  const seat = first.seat || '12A';
  if ((!trip || !trip.zone) && first.serviceId) {
    zone = defaultZoneForService(first.serviceId, first.coach);
  }

  let spoken = '';
  let followup = null;
  const followups = ['Which platform?', 'How do I get there?', 'Repeat', 'Where is my seat?'];

  if (q.includes('platform')) {
    spoken = `Platform ${platform}. Coach ${coach} is expected in Zone ${zone}.`;
  } else if (q.includes('how do i get there') || q.includes('get there')) {
    if (demoState && demoState.liftClosed) {
      spoken = `The lift is currently closed. Please proceed to the Help Desk for step-free assistance to Platform ${platform}, Zone ${zone}.`;
    } else {
      spoken = `Proceed through security to Gate ${platform}, then to Zone ${zone} for Coach ${coach}. Step-free route uses the lift.`;
    }
  } else if (q.includes('repeat')) {
    spoken = `Repeating: Platform ${platform}, Zone ${zone}. Coach ${coach}, seat ${seat}.`;
  } else if (q.includes('where is my seat') || q.includes('seat')) {
    spoken = `Your seat is Coach ${coach}, seat ${seat}.`;
  } else if (unknownPlace) {
    spoken = `I only have timetable data for the 12-station Mumbai–Ahmedabad corridor — I cannot look up ${unknownPlace}.`;
    followup = `Which of Boisar, Surat, or Ahmedabad are you travelling between?`;
  } else if (Object.keys(parsedFields).length > 0 && !trip) {
    const searchDate = parsedFields.date || DEMO_DATE;
    const from = parsedFields.from || 'BSR';
    const to = parsedFields.to || 'ADI';
    const mode = parsedFields.mode || 'bullet';
    const { journeys, excluded } = searchJourneys({
      date: searchDate,
      from,
      to,
      mode,
      budget: parsedFields.budget != null ? parsedFields.budget : null,
      budgetMode: parsedFields.budget != null ? 'strict' : null,
      stepFree: Boolean(parsedFields.stepFree),
      sort: parsedFields.sort || 'time',
    });
    const h1Count = provider.getStartingThroughSeats(searchDate, 'H1');
    if (excluded.some((e) => e.reason === 'planning_only')) {
      spoken = `${provider.getStation(from).name} to ${provider.getStation(to).name} is a planning-only corridor pair. Live seat booking covers Boisar (BSR), Surat (SRT), and Ahmedabad (ADI).`;
      followup = 'Would you like to search Boisar to Ahmedabad instead?';
    } else if (searchDate === '2027-01-28' && h1Count === 0) {
      followup = '28 Jan has 0 seats on direct H1 Corridor Express. Would you like to check 29 Jan instead?';
      spoken = `On 28 Jan, direct H1 is full. ${journeys.length} alternative(s) remain from ${provider.getStation(from).name} to ${provider.getStation(to).name}.`;
    } else if (journeys.length === 0) {
      spoken = `No matching services found for ${searchDate} from ${provider.getStation(from).name} to ${provider.getStation(to).name}.`;
      followup = 'Would you like to relax your budget or try 29 Jan?';
    } else {
      const top = journeys[0];
      spoken = `Found ${journeys.length} option(s) on ${searchDate}. Top option: ${top.journeyId} departing ${top.legs[0].dep}, arriving ${top.legs[top.legs.length - 1].arr} (₹${top.railFare} rail).`;
    }
  } else if (trip) {
    const eta = first.arr ? `, expected ${first.arr}` : '';
    spoken = `Your trip ${trip.id} is ${trip.status}${eta}. Next action: proceed to the station.`;
  } else {
    spoken = `I can help with: Which platform? How do I get there? Repeat. Or ask to search Boisar to Ahmedabad.`;
  }

  return { spoken, followups, followup, parsedFields };
}

// Serve built client in production through a single origin; /api routes take precedence.
app.use(express.static(path.join(__dirname, 'dist')));
app.get('/*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not found' });
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

const PORT = process.env.PORT || 3000;
const ready = openDb();
// Vercel invokes the exported app through api/handler.js; it must not bind a port.
// Locally and on Render (and in tests, which require this file) keep the listener.
if (!process.env.VERCEL) {
  ready.then(() => {
    app.listen(PORT, () => {
      console.log(`MAHSR Connect server listening on http://localhost:${PORT}`);
    });
  });
}

module.exports = { app, ready, hhmmToMinutes, hhmmToEpoch, searchJourneys };
