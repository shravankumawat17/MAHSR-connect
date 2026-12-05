// QR encoder + HMAC-SHA256 verification & tamper test.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');

process.env.MAHSR_DB_PATH = path.join(os.tmpdir(), 'mahsr-test-qr-' + process.pid + '.sqlite');
['', '-wal', '-shm'].forEach((sfx) => {
  try { fs.unlinkSync(process.env.MAHSR_DB_PATH + sfx); } catch (_) {}
});

require('../server.js');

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

setTimeout(() => {
  (async () => {
    let fails = 0;
    function check(label, cond, extra) {
      console.log((cond ? 'PASS' : 'FAIL') + ' ' + label + (extra ? ' :: ' + extra : ''));
      if (!cond) fails++;
    }

    // 1. Create a real hold + booking to obtain HMAC-signed qrData
    const seats = [
      { serviceId: 'H1', segmentIndex: 0, coach: 'C2', seat: '12A', classId: 'CC', from: 'BSR', to: 'SRT', dep: '08:30', arr: '09:40' },
      { serviceId: 'H1', segmentIndex: 1, coach: 'C2', seat: '12A', classId: 'CC', from: 'SRT', to: 'ADI', dep: '09:43', arr: '11:00' },
    ];
    const h = await req('/api/holds', 'POST', {
      journeyId: 'H1',
      revision: 1,
      ownerSession: 'qr-sess',
      seats,
      idempotencyKey: 'qr-hold-1',
    });
    check('hold created', h.status === 200);
    const holdId = JSON.parse(h.body).holdId;

    const b = await req('/api/bookings', 'POST', {
      holdId,
      ownerSession: 'qr-sess',
      passengers: [{ name: 'QR Verifier' }],
      idempotencyKey: 'qr-bk-1',
    });
    check('booking created', b.status === 200);
    const bookingId = JSON.parse(b.body).bookingId;

    const t = await req('/api/trips/' + bookingId, 'GET');
    check('trip snapshot ok', t.status === 200);
    const trip = JSON.parse(t.body);
    check('qrData present', typeof trip.qrData === 'string' && trip.qrData.length > 0);

    let parsedQr = null;
    try {
      parsedQr = JSON.parse(trip.qrData);
    } catch (_) {}
    check('qrData is valid JSON with bookingId & hmac', Boolean(parsedQr && parsedQr.bookingId === bookingId && typeof parsedQr.hmac === 'string' && parsedQr.hmac.length === 64));

    // 2. Encode QR JSON into PNG data URI and verify format
    const dataUrl = await QRCode.toDataURL(trip.qrData, {
      width: 240,
      margin: 2,
      color: { dark: '#132744', light: '#FAF8F3' },
    });
    check('QR data URL is non-empty', typeof dataUrl === 'string' && dataUrl.length > 0);
    check('QR data URL is image/png data URI', dataUrl.startsWith('data:image/png;base64,'));
    check('QR PNG payload non-trivial', Buffer.from(dataUrl.split(',')[1], 'base64').length > 100);

    // 3. Call verify endpoint -> assert valid: true
    const vOk = await req(`/api/tickets/${bookingId}/verify?hmac=${encodeURIComponent(parsedQr.hmac)}`, 'GET');
    const vOkJson = JSON.parse(vOk.body);
    check('verify endpoint returns valid: true', vOk.status === 200 && vOkJson.valid === true && vOkJson.bookingId === bookingId, vOk.body);

    // 4. Tamper HMAC -> assert valid: false
    const tamperedHmac = '0'.repeat(64);
    const vBad = await req(`/api/tickets/${bookingId}/verify?hmac=${tamperedHmac}`, 'GET');
    const vBadJson = JSON.parse(vBad.body);
    check('tampered HMAC returns valid: false', vBad.status === 200 && vBadJson.valid === false, vBad.body);

    // 5. Missing booking -> 404 valid: false
    const vMiss = await req('/api/tickets/bk_nonexistent/verify', 'GET');
    check('missing booking returns valid: false (404)', vMiss.status === 404 && JSON.parse(vMiss.body).valid === false);

    console.log(fails === 0 ? '\nQR TESTS PASS' : '\n' + fails + ' QR TESTS FAILED');
    process.exit(fails === 0 ? 0 : 1);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}, 1500);
