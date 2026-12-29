const { test } = require('node:test');
const assert = require('node:assert/strict');

test('a missing DATABASE_URL gives a clear error', async () => {
  delete process.env.DATABASE_URL;
  const db = require('../data/db');
  await assert.rejects(db.query('SELECT 1'), /DATABASE_URL is not set/);
  assert.equal(db.pool.totalCount, 0);
});
