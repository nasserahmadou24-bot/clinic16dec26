const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');

// Replace the database and Stripe before loading any app code, so neither is ever contacted.
const db = require('./fakeDb').installFakeDb();
const createSession = mock.fn(async () => ({ id: 'cs_test_fake', url: 'https://checkout.stripe.com/fake' }));
const stripePath = require.resolve('stripe');
require.cache[stripePath] = {
  id: stripePath,
  filename: stripePath,
  loaded: true,
  exports: class { checkout = { sessions: { create: createSession } }; }
};
Object.assign(process.env, {
  VERCEL: '1', DATABASE_URL: '', SESSION_SECRET: 'test', ADMIN_PASSWORD: 'test-admin-password', PORT: '0',
  STRIPE_SECRET_KEY: 'sk_test_fake', BASE_URL: 'https://clinic.example/'
});
const { startServer } = require('./startServer');

let server;
let base;
let logged;

before(async () => {
  logged = mock.method(console, 'error', () => {});
  server = await startServer();
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
});

const booking = {
  step: '4', action: 'continue', specialty: 'ENT', doctor: 'Dr. Raj Khan', date: '2099-01-05', time: '10:00',
  patientName: 'Test Patient', phone: '0501234567', email: 'patient@example.com'
};
const post = (url, form) => fetch(base + url, {
  method: 'POST', body: new URLSearchParams(form), redirect: 'manual', headers: { 'x-forwarded-proto': 'https' }
});

test('session cookies on Vercel are secure, httpOnly and sameSite lax', async () => {
  const response = await post('/register', { name: 'Patient', email: 'patient@example.com', password: 'password123' });
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /; Secure/);
  assert.match(cookie, /; HttpOnly/);
  assert.match(cookie, /; SameSite=Lax/);
});

test('Stripe URLs use BASE_URL without its slash at the end', async () => {
  const response = await post('/booking', booking);
  assert.equal(response.headers.get('location'), 'https://checkout.stripe.com/fake');
  const [options] = createSession.mock.calls[0].arguments;
  assert.equal(options.success_url, 'https://clinic.example/booking-success?session_id={CHECKOUT_SESSION_ID}');
  assert.equal(options.cancel_url, 'https://clinic.example/booking');
});

test('a wrong payment setting is logged, not shown to the patient', async t => {
  const count = db.tables.appointments.length;
  t.after(() => { process.env.STRIPE_SECRET_KEY = 'sk_test_fake'; });
  process.env.STRIPE_SECRET_KEY = 'sk_live_fake';
  const html = await (await post('/booking', booking)).text();
  assert.match(html, /Online payment is not available/);
  assert.doesNotMatch(html, /STRIPE_SECRET_KEY|sk_test_/);
  assert.match(logged.mock.calls.at(-1).arguments.join(' '), /STRIPE_SECRET_KEY/);
  assert.equal(db.tables.appointments.length, count);
});

test('an unexpected error shows a friendly page and logs the real error', async t => {
  const query = t.mock.method(db, 'query', async () => { throw new Error('private database detail'); });
  const response = await post('/login', { email: 'a@example.com', password: 'x' });
  query.mock.restore();
  const html = await response.text();
  assert.equal(response.status, 500);
  assert.match(html, /Something went wrong/);
  assert.doesNotMatch(html, /private database detail|node_modules/);
  assert.match(String(logged.mock.calls.at(-1).arguments[1]), /private database detail/);
});

test('an unknown address shows a friendly page', async () => {
  const response = await fetch(`${base}/no-such-page`);
  assert.equal(response.status, 404);
  assert.match(await response.text(), /Page not found/);
});
