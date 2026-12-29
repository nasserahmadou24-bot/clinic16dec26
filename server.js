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

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));
app.use(async (req, res, next) => {
  try {
    await start();
  } catch (error) {
    const message = error instanceof db.DatabaseConfigError
      ? error.message
      : 'We cannot reach the database right now. Please try again in a moment.';
    return res.status(503).type('text').send(message);
  }
  next();
});
app.use(session({
  store: new PgSession({ pool: db.pool, tableName: 'session' }),
  secret: process.env.SESSION_SECRET || 'development-session-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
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
  res.render('index');
});

app.listen(port, () => {
  console.log(`Lakeside Medical Clinic is listening at http://localhost:${port}`);
});
