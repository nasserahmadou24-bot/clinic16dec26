const bcrypt = require('bcryptjs');
const db = require('../data/db');

const ADMIN_EMAIL = 'admin@lakeside.local';

async function findByEmail(email) {
  const result = await db.query(
    'SELECT "id", "name", "email", "passwordHash", "createdAt", "role" FROM "users" WHERE "email" = $1',
    [email]
  );
  return result.rows[0];
}

async function findById(id) {
  const result = await db.query('SELECT "id", "name", "email", "role" FROM "users" WHERE "id" = $1', [id]);
  return result.rows[0];
}

// Creates the admin once. Changing ADMIN_PASSWORD later does not change an existing admin's password.
async function ensureAdmin() {
  const existing = await findByEmail(ADMIN_EMAIL);
  if (existing) {
    if (existing.role !== 'admin') console.warn(`${ADMIN_EMAIL} exists but is not an admin, so no admin was created.`);
    return;
  }
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    console.warn('ADMIN_PASSWORD is not set, so no admin user was created.');
    return;
  }
  // Another server may create the admin at the same moment, so a duplicate is not an error.
  await db.query(
    `INSERT INTO "users" ("name", "email", "passwordHash", "createdAt", "role")
     VALUES ('Admin', $1, $2, $3, 'admin') ON CONFLICT ("email") DO NOTHING`,
    [ADMIN_EMAIL, bcrypt.hashSync(password, 12), new Date().toISOString()]
  );
}

// Returns undefined if the email was already taken.
async function createUser(name, email, passwordHash) {
  const result = await db.query(
    `INSERT INTO "users" ("name", "email", "passwordHash", "createdAt")
     VALUES ($1, $2, $3, $4) ON CONFLICT ("email") DO NOTHING
     RETURNING "id", "name", "email", "passwordHash", "createdAt", "role"`,
    [name, email, passwordHash, new Date().toISOString()]
  );
  return result.rows[0];
}

module.exports = { ADMIN_EMAIL, findByEmail, findById, createUser, ensureAdmin };
