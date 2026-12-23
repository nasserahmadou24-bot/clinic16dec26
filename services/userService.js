const db = require('../data/db');

const findByEmailStatement = db.prepare(
  'SELECT id, name, email, passwordHash, createdAt FROM users WHERE email = ?'
);

const createUserStatement = db.prepare(
  'INSERT INTO users (name, email, passwordHash, createdAt) VALUES (?, ?, ?, ?)'
);

function findByEmail(email) {
  return findByEmailStatement.get(email);
}

function createUser(name, email, passwordHash) {
  const result = createUserStatement.run(name, email, passwordHash, new Date().toISOString());
  return findByEmail(email) || { id: Number(result.lastInsertRowid), name, email };
}

module.exports = { findByEmail, createUser };
