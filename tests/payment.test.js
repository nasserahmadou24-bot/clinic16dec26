const { test, before, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Set DB_PATH before loading any app code, so data/lakeside.db is never opened.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-payment-test-'));
process.env.DB_PATH = path.join(tempDir, 'test.db');

const express = require('express');
const db = require('../data/db');
const appointmentService = require('../services/appointmentService');
const stripeService = require('../services/stripeService');

const SESSION_ID = 'cs_test_fake';
let paymentStatus;
const retrieve = mock.fn(async id => ({ id, payment_status: paymentStatus }));
const fakeStripe = { checkout: { sessions: { retrieve } } };

let server;
let appointmentId;

before(async () => {
  mock.method(stripeService, 'getStripe', () => fakeStripe);

  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.locals.currentUser = null;
  app.use('/booking-success', require('../routes/bookingSuccess'));
  await new Promise(resolve => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
});

beforeEach(() => {
  retrieve.mock.resetCalls();
  db.exec('DELETE FROM appointments');
  appointmentId = appointmentService.createBooking({
    specialty: 'ENT',
    doctor: 'Dr. Raj Khan',
    date: '2030-01-07',
    time: '10:00',
    patientName: 'Test Patient',
    phone: '0501234567',
    email: 'patient@example.com'
  }).id;
  appointmentService.setStripeSessionId(appointmentId, SESSION_ID);
  assert.equal(allAppointments()[0].status, 'Pending');
});

after(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function allAppointments() {
  return db.prepare('SELECT * FROM appointments').all();
}

async function openSuccessPage(sessionId) {
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/booking-success?session_id=${sessionId}`);
  return { status: response.status, html: await response.text() };
}

test('a paid session becomes "Booked"', async () => {
  paymentStatus = 'paid';
  const page = await openSuccessPage(SESSION_ID);

  assert.equal(page.status, 200);
  assert.match(page.html, /Booking confirmed/);
  assert.deepEqual(retrieve.mock.calls.map(call => call.arguments[0]), [SESSION_ID]);
  assert.equal(allAppointments()[0].status, 'Booked');
});

test('an unpaid session stays "Pending"', async () => {
  paymentStatus = 'unpaid';
  const page = await openSuccessPage(SESSION_ID);

  assert.match(page.html, /Payment not completed/);
  assert.equal(retrieve.mock.callCount(), 1);
  assert.equal(allAppointments()[0].status, 'Pending');
});

test('an unknown session id changes nothing', async () => {
  paymentStatus = 'paid';
  const rowsBefore = allAppointments();
  const page = await openSuccessPage('cs_test_unknown');

  assert.equal(page.status, 404);
  assert.match(page.html, /Booking not found/);
  assert.deepEqual(allAppointments(), rowsBefore);
});

test('loading the success page twice leaves one "Booked" appointment', async () => {
  paymentStatus = 'paid';
  const first = await openSuccessPage(SESSION_ID);
  const second = await openSuccessPage(SESSION_ID);

  assert.match(first.html, /Booking confirmed/);
  assert.match(second.html, /Booking confirmed/);
  const rows = allAppointments();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, appointmentId);
  assert.equal(rows[0].status, 'Booked');
});
