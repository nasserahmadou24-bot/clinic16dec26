const fs = require('node:fs');
const path = require('node:path');

if (fs.existsSync(path.join(__dirname, '.env'))) {
  process.loadEnvFile(path.join(__dirname, '.env'));
}

const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const db = require('./data/db');
const userService = require('./services/userService');
const doctors = require('./services/doctors');

let startup;

// Creates the tables and the admin before any request uses the database. Retried if it fails.
function start() {
  if (!startup) {
    startup = db.ready().then(() => userService.ensureAdmin()).catch(error => {
      startup = undefined;
      console.error('Database is not available:', error.message);
      throw error;
    });
  }
  return startup;
}
start().catch(() => {}); // Already logged; each request tries again.

const app = express();
const port = process.env.PORT || 3000;
const onVercel = Boolean(process.env.VERCEL);

// Vercel handles HTTPS in front of the app; trusting it lets secure cookies work.
if (onVercel) app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));
app.use(async (req, res, next) => {
  res.locals.currentUser = null; // The error page needs this even when the session cannot be loaded.
  await start();
  next();
});
app.use(session({
  store: new PgSession({ pool: db.pool, tableName: 'session' }),
  secret: process.env.SESSION_SECRET || 'development-session-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: onVercel,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  }
}));
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  next();
});
app.use('/booking', require('./routes/booking'));
app.use('/booking-success', require('./routes/bookingSuccess'));
app.use('/', require('./routes/auth'));
app.use('/my-appointments', require('./routes/myAppointments'));
app.use('/admin', require('./routes/admin'));

app.get('/', (req, res) => {
  res.render('index', doctors);
});

app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Page not found',
    message: 'We could not find that page. It may have moved, or the address may be mistyped.'
  });
});

// Visitors see only a friendly message; the real error goes to the server log.
app.use((error, req, res, next) => {
  console.error(`${req.method} ${req.path} failed:`, error);
  if (res.headersSent) return next(error);
  const badRequest = error.status >= 400 && error.status < 500;
  res.status(badRequest ? error.status : 500).render('error', {
    title: 'Something went wrong',
    message: 'Sorry, we could not complete that. Please try again in a moment.'
  });
});

app.listen(port, () => {
  console.log(`Lakeside Medical Clinic is listening at http://localhost:${port}`);
});
