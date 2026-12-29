// An in-memory stand-in for data/db.js, so tests never open a connection to Neon.
// It understands only the simple SQL this app uses, and throws on anything else, including unquoted columns.
const path = require('node:path');

const columns = {
  appointments: ['id', 'specialty', 'doctor', 'appointmentDateTime', 'patientName', 'patientPhone', 'patientEmail', 'status', 'createdAt', 'stripeSessionId'],
  users: ['id', 'name', 'email', 'passwordHash', 'createdAt', 'role']
};
const defaults = { appointments: { status: 'Booked', stripeSessionId: null }, users: { role: 'patient' } };

function createFakeDb() {
  const tables = { appointments: [], users: [] };
  const nextId = { appointments: 1, users: 1 };
  const sessions = new Map();
  const calls = [];

  function column(table, quoted) {
    const name = /^"(\w+)"$/.exec(quoted.trim())?.[1];
    if (!columns[table].includes(name)) throw new Error(`Unknown or unquoted column ${quoted}`);
    return name;
  }

  function value(text, params) {
    const token = text.trim();
    const literal = /^'([^']*)'$/.exec(token);
    if (literal) return literal[1];
    const index = /^\$(\d+)$/.exec(token);
    if (!index || Number(index[1]) > params.length) throw new Error(`Unsupported value ${token}`);
    return params[index[1] - 1];
  }

  function matcher(table, where, params) {
    const tests = (where ? where.split(' AND ') : []).map(condition => {
      let match = /^substr\((".*?"), 1, 10\) = (.+)$/.exec(condition);
      if (match) {
        const name = column(table, match[1]);
        return row => row[name].slice(0, 10) === value(match[2], params);
      }
      match = /^(".*?") IN \((.+)\)$/.exec(condition);
      if (match) {
        const name = column(table, match[1]);
        return row => match[2].split(',').some(item => row[name] === value(item, params));
      }
      match = /^(".*?") = (.+)$/.exec(condition);
      if (!match) throw new Error(`Unsupported condition ${condition}`);
      const name = column(table, match[1]);
      return row => row[name] === value(match[2], params);
    });
    return row => tests.every(check => check(row));
  }

  function sessionQuery(sql, params) {
    if (sql.startsWith('SELECT')) {
      const saved = sessions.get(params[0]);
      return saved ? [{ sess: JSON.parse(saved) }] : [];
    }
    if (sql.startsWith('INSERT')) sessions.set(params[2], JSON.stringify(params[0]));
    if (sql.startsWith('DELETE')) sessions.delete(params[0]);
    return [];
  }

  async function query(text, params = []) {
    const sql = text.replace(/\s+/g, ' ').trim();
    calls.push({ sql, params });
    const reply = rows => ({ rows, rowCount: rows.length });
    if (sql.includes('"session"')) return reply(sessionQuery(sql, params));

    let match = /^INSERT INTO "(\w+)" \((.+?)\) VALUES \((.+?)\)( ON CONFLICT \("email"\) DO NOTHING)?( RETURNING .+)?$/.exec(sql);
    if (match) {
      const [, table, names, values, skipDuplicates] = match;
      const row = { id: nextId[table]++, ...defaults[table] };
      const given = values.split(',').map(item => value(item, params));
      names.split(',').forEach((name, index) => { row[column(table, name)] = given[index]; });
      if (table === 'users' && tables.users.some(user => user.email === row.email)) {
        if (skipDuplicates) return reply([]);
        throw new Error('duplicate email');
      }
      tables[table].push(row);
      return reply([{ ...row }]);
    }

    match = /^UPDATE "(\w+)" SET (".*?") = (\S+) WHERE (.+)$/.exec(sql);
    if (match) {
      const [, table, name, newValue, where] = match;
      const rows = tables[table].filter(matcher(table, where, params));
      rows.forEach(row => { row[column(table, name)] = value(newValue, params); });
      return reply(rows);
    }

    match = /^SELECT (DISTINCT )?(.+?) FROM "(\w+)"(?: WHERE (.+?))?(?: ORDER BY (.+))?$/.exec(sql);
    if (!match) throw new Error(`Unsupported SQL ${sql}`);
    const [, distinct, selected, table, where, order] = match;
    const names = selected === '*' ? columns[table] : selected.split(',').map(name => column(table, name));
    const rows = tables[table].filter(matcher(table, where, params));
    if (order) {
      const keys = order.split(',').map(key => ({ name: column(table, key.replace(' DESC', '')), sign: key.endsWith(' DESC') ? -1 : 1 }));
      rows.sort((a, b) => keys.reduce((result, { name, sign }) => result || sign * ((a[name] > b[name]) - (a[name] < b[name])), 0));
    }
    let results = rows.map(row => Object.fromEntries(names.map(name => [name, row[name]])));
    if (distinct) results = [...new Map(results.map(row => [JSON.stringify(row), row])).values()];
    return reply(results);
  }

  return {
    query,
    pool: { query },
    ready: async () => {},
    DatabaseConfigError: class extends Error {},
    tables,
    sessions,
    calls
  };
}

// Call before loading any app code: every later require of data/db.js then gets the fake.
function installFakeDb() {
  const file = path.join(__dirname, '..', 'data', 'db.js');
  const fake = createFakeDb();
  require.cache[file] = { id: file, filename: file, loaded: true, exports: fake };
  return fake;
}

module.exports = { installFakeDb };
