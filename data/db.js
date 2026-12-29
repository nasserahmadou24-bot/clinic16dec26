const { Pool } = require('pg');

class DatabaseConfigError extends Error {}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10000
});

// Neon closes idle connections; without this handler that would stop the whole app.
pool.on('error', error => console.error('Idle database connection closed:', error.message));

// appointmentDateTime is text (YYYY-MM-DDTHH:MM:SS, Dubai time) so that no time zone conversion can shift it.
// Sent as one query, so it is one transaction. The lock stops two servers creating the tables at the same moment.
const createTablesSql = `
  SELECT pg_advisory_xact_lock(16122026);

  CREATE TABLE IF NOT EXISTS "appointments" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "specialty" TEXT NOT NULL,
    "doctor" TEXT NOT NULL,
    "appointmentDateTime" TEXT NOT NULL,
    "patientName" TEXT NOT NULL,
    "patientPhone" TEXT NOT NULL,
    "patientEmail" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Booked',
    "createdAt" TEXT NOT NULL,
    "stripeSessionId" TEXT
  );

  CREATE TABLE IF NOT EXISTS "users" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL UNIQUE,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'patient'
  );

  -- The layout that connect-pg-simple expects.
  CREATE TABLE IF NOT EXISTS "session" (
    "sid" VARCHAR NOT NULL PRIMARY KEY,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL
  );
  CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
`;

let tablesReady;

// Creates missing tables once. A failure is forgotten, so the next call tries again.
function ready() {
  if (!process.env.DATABASE_URL) {
    return Promise.reject(new DatabaseConfigError(
      'DATABASE_URL is not set. Add your Neon connection string to .env, or to the environment variables on Vercel.'
    ));
  }
  if (!tablesReady) {
    tablesReady = pool.query(createTablesSql).catch(error => {
      tablesReady = undefined;
      throw error;
    });
  }
  return tablesReady;
}

async function query(text, params) {
  await ready();
  return pool.query(text, params);
}

module.exports = { pool, ready, query, DatabaseConfigError };
