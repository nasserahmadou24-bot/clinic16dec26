const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Replace the database before loading any app code, so Neon is never contacted.
const db = require('./fakeDb').installFakeDb();
// Set these first, because values from .env do not replace existing ones.
Object.assign(process.env, { DATABASE_URL: '', STRIPE_SECRET_KEY: '', ADMIN_PASSWORD: 'test-admin-password', PORT: '0' });

let base;
let server;
let adminCookie;
let patientCookie;

const appointmentService = require('../services/appointmentService');
const userService = require('../services/userService');
const today = require('../services/clinicDate').dubaiToday();

function request(url, { cookie, form } = {}) {
  return fetch(base + url, {
    method: form ? 'POST' : 'GET',
    headers: cookie ? { cookie } : {},
    body: form ? new URLSearchParams(form) : undefined,
    redirect: 'manual'
  });
}

async function signIn(url, form) {
  const response = await request(url, { form });
  return { location: response.headers.get('location'), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function addBooking(values = {}) {
  const booking = await appointmentService.createBooking({
    specialty: 'ENT', doctor: 'Dr. Raj Khan', date: today, time: '10:00',
    patientName: 'Amina Noor', phone: '+971 50 123-4567', email: 'patient@example.com', ...values
  });
  return booking.id;
}

const statusOf = id => db.tables.appointments.find(row => row.id === id).status;
const allSection = html => html.slice(html.indexOf('id="all"'));
const todaySection = html => html.slice(html.indexOf('id="today"'), html.indexOf('id="all"'));

before(async () => {
  // Run the real server.js, keeping the server it starts so it can be closed.
  const { listen } = express.application;
  express.application.listen = function (...args) {
    server = listen.apply(this, args);
    return server;
  };
  require('../server');
  express.application.listen = listen;
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const admin = await signIn('/login', { email: 'admin@lakeside.local', password: 'test-admin-password' });
  assert.equal(admin.location, '/admin');
  adminCookie = admin.cookie;
  // The extra role field must be ignored.
  patientCookie = (await signIn('/register', { name: 'Patient', email: 'patient@example.com', password: 'password123', role: 'admin' })).cookie;
});

beforeEach(() => { db.tables.appointments.length = 0; });

after(async () => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
});

test('startup creates one hashed admin, and new accounts are patients', async () => {
  await userService.ensureAdmin();
  const { users } = db.tables;
  const admins = users.filter(user => user.role === 'admin');
  assert.equal(admins.length, 1);
  assert.match(admins[0].passwordHash, /^\$2[aby]\$12\$/);
  assert.equal(users.find(user => user.email === 'patient@example.com').role, 'patient');
});

test('only an admin can open the page or use the buttons', async () => {
  const id = await addBooking();
  const url = `/admin/appointments/${id}/status`;
  const form = { status: 'Done' };

  for (const response of [await request('/admin'), await request(url, { form })]) {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/login');
  }
  assert.equal((await request('/admin', { cookie: patientCookie })).status, 403);
  assert.equal((await request(url, { cookie: patientCookie, form })).status, 403);
  assert.equal(statusOf(id), 'Pending');
  assert.equal((await request('/admin', { cookie: adminCookie })).status, 200);
});

test('the Admin link is shown only to the admin', async () => {
  const link = 'href="/admin"';
  assert.ok(!(await (await request('/')).text()).includes(link));
  assert.ok(!(await (await request('/', { cookie: patientCookie })).text()).includes(link));
  assert.ok((await (await request('/', { cookie: adminCookie })).text()).includes(link));
});

test('today lists only today, grouped by doctor, with a count', async () => {
  await addBooking();
  await addBooking({ patientName: 'Second Patient', time: '11:00' });
  await addBooking({ patientName: 'Dental Patient', doctor: 'Dr. Lina Haddad', specialty: 'Dentist' });
  await addBooking({ patientName: 'Future Patient', date: '2099-01-05' });

  const html = todaySection(await (await request('/admin', { cookie: adminCookie })).text());
  assert.match(html, /admin-count">3</);
  assert.equal(html.match(/<h3>/g).length, 2);
  assert.ok(html.includes('Dental Patient'));
  assert.ok(!html.includes('Future Patient'));
});

test('each button saves its status and keeps the filters', async () => {
  const id = await addBooking();
  for (const status of ['Arrived', 'Done', 'No-show', 'Cancelled']) {
    const response = await request(`/admin/appointments/${id}/status?doctor=Dr.+Raj+Khan`, { cookie: adminCookie, form: { status, section: 'all' } });
    assert.equal(response.headers.get('location'), '/admin?doctor=Dr.+Raj+Khan#all');
    assert.equal(statusOf(id), status);
  }
  assert.equal((await request(`/admin/appointments/${id}/status`, { cookie: adminCookie, form: { status: 'Hacked' } })).status, 400);
  for (const unknown of ['999999', 'abc', '99999999999']) {
    assert.equal((await request(`/admin/appointments/${unknown}/status`, { cookie: adminCookie, form: { status: 'Done' } })).status, 404);
  }
  assert.equal(statusOf(id), 'Cancelled');
});

test('all appointments are newest first and can be filtered', async () => {
  await addBooking({ date: '2030-01-07' });
  const later = await addBooking({ patientName: 'Omar <b>Ali</b>', phone: '0551112222', doctor: 'Dr. Lina Haddad', date: '2030-02-04' });
  await appointmentService.updateStatus(later, 'Done');

  const names = async query => {
    const html = allSection(await (await request(`/admin?${new URLSearchParams(query)}`, { cookie: adminCookie })).text());
    assert.ok(!html.includes('<b>Ali'));
    return [...html.matchAll(/<td>(Amina|Omar)/g)].map(match => match[1]);
  };
  assert.deepEqual(await names({}), ['Omar', 'Amina']);
  assert.deepEqual(await names({ date: '2030-01-07' }), ['Amina']);
  assert.deepEqual(await names({ doctor: 'Dr. Lina Haddad' }), ['Omar']);
  assert.deepEqual(await names({ status: 'Done' }), ['Omar']);
});

test('search text is sent as parameters, never joined into the SQL', async t => {
  const query = t.mock.method(db, 'query', async () => ({ rows: [], rowCount: 0 }));
  await appointmentService.searchBookings({ status: 'Done', search: "50%'; DROP" });
  await appointmentService.searchBookings({ search: '0 123-45' });

  const [byName, byPhone] = query.mock.calls.map(call => call.arguments);
  assert.match(byName[0], /WHERE "status" = \$1 AND \("patientName" ILIKE \$2\)/);
  assert.deepEqual(byName[1], ['Done', "%50\\%'; DROP%"]);
  assert.match(byPhone[0], /"patientName" ILIKE \$1 OR regexp_replace\("patientPhone".+ LIKE \$2/);
  assert.deepEqual(byPhone[1], ['%0 123-45%', '%012345%']);
});

test('logins are stored in the database', () => {
  const emails = [...db.sessions.values()].map(saved => JSON.parse(saved).user.email);
  assert.deepEqual(emails.sort(), ['admin@lakeside.local', 'patient@example.com']);
});

test('a patient cannot cancel a finished appointment', async () => {
  const id = await addBooking();
  await appointmentService.updateStatus(id, 'Done');
  await request(`/my-appointments/${id}/cancel`, { cookie: patientCookie, form: {} });
  assert.equal(statusOf(id), 'Done');
});
