const db = require('../data/db');

const ADMIN_STATUSES = ['Arrived', 'Done', 'No-show', 'Cancelled'];
const ALL_STATUSES = ['Pending', 'Booked', ...ADMIN_STATUSES];

// Postgres raises an error for an id that is not a valid INTEGER, so check ids from URLs first.
function isValidId(id) {
  return Number.isInteger(id) && id > 0 && id <= 2147483647;
}

async function createBooking(booking) {
  const appointmentDateTime = `${booking.date}T${booking.time}:00`;
  const createdAt = new Date().toISOString();
  const result = await db.query(
    `INSERT INTO "appointments" (
      "specialty", "doctor", "appointmentDateTime", "patientName", "patientPhone", "patientEmail", "status", "createdAt"
    ) VALUES ($1, $2, $3, $4, $5, $6, 'Pending', $7) RETURNING "id"`,
    [
      booking.specialty,
      booking.doctor,
      appointmentDateTime,
      booking.patientName,
      booking.phone,
      booking.email,
      createdAt
    ]
  );

  return {
    id: result.rows[0].id,
    specialty: booking.specialty,
    doctor: booking.doctor,
    appointmentDateTime,
    patientName: booking.patientName,
    patientPhone: booking.phone,
    patientEmail: booking.email,
    status: 'Pending',
    createdAt
  };
}

async function getBookingsByEmail(email) {
  const result = await db.query(
    'SELECT * FROM "appointments" WHERE "patientEmail" = $1 ORDER BY "appointmentDateTime" DESC',
    [email]
  );
  return result.rows;
}

async function getBookingsByDate(date) {
  const result = await db.query(
    'SELECT * FROM "appointments" WHERE substr("appointmentDateTime", 1, 10) = $1 ORDER BY "appointmentDateTime"',
    [date]
  );
  return result.rows;
}

async function getDoctors() {
  const result = await db.query('SELECT DISTINCT "doctor" FROM "appointments" ORDER BY "doctor"');
  return result.rows.map(row => row.doctor);
}

// Every filter is optional. Latest appointment date first.
async function searchBookings({ date, doctor, status, search } = {}) {
  const conditions = [];
  const values = [];
  // Stores a value and returns its $1, $2... placeholder.
  const param = value => `$${values.push(value)}`;

  if (date) conditions.push(`substr("appointmentDateTime", 1, 10) = ${param(date)}`);
  if (doctor) conditions.push(`"doctor" = ${param(doctor)}`);
  if (status) conditions.push(`"status" = ${param(status)}`);
  if (search) {
    // Escape LIKE wildcards so they are matched as typed.
    const matches = [`"patientName" ILIKE ${param(`%${search.replace(/[\\%_]/g, '\\$&')}%`)}`];
    // Compare phone numbers without spaces and punctuation.
    const digits = /^[\d\s+().-]+$/.test(search) ? search.replace(/\D/g, '') : '';
    if (digits) matches.push(`regexp_replace("patientPhone", '[^0-9]', '', 'g') LIKE ${param(`%${digits}%`)}`);
    conditions.push(`(${matches.join(' OR ')})`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')} ` : '';
  const result = await db.query(
    `SELECT * FROM "appointments" ${where}ORDER BY "appointmentDateTime" DESC, "id" DESC`,
    values
  );
  return result.rows;
}

async function updateStatus(id, status) {
  if (!isValidId(id) || !ADMIN_STATUSES.includes(status)) return false;
  const result = await db.query('UPDATE "appointments" SET "status" = $1 WHERE "id" = $2', [status, id]);
  return result.rowCount > 0;
}

async function cancelOwnedBooking(id, email) {
  if (!isValidId(id)) return false;
  const result = await db.query(
    `UPDATE "appointments" SET "status" = 'Cancelled' WHERE "id" = $1 AND "patientEmail" = $2 AND "status" IN ('Pending', 'Booked')`,
    [id, email]
  );
  return result.rowCount > 0;
}

async function setStripeSessionId(id, stripeSessionId) {
  const result = await db.query(
    'UPDATE "appointments" SET "stripeSessionId" = $1 WHERE "id" = $2',
    [stripeSessionId, id]
  );
  return result.rowCount > 0;
}

async function getBookingByStripeSessionId(stripeSessionId) {
  const result = await db.query('SELECT * FROM "appointments" WHERE "stripeSessionId" = $1', [stripeSessionId]);
  return result.rows[0];
}

async function confirmPaidBooking(id) {
  const result = await db.query(
    `UPDATE "appointments" SET "status" = 'Booked' WHERE "id" = $1 AND "status" = 'Pending'`,
    [id]
  );
  return result.rowCount > 0;
}

module.exports = {
  ADMIN_STATUSES,
  ALL_STATUSES,
  createBooking,
  setStripeSessionId,
  getBookingByStripeSessionId,
  confirmPaidBooking,
  getBookingsByEmail,
  getBookingsByDate,
  getDoctors,
  searchBookings,
  updateStatus,
  cancelOwnedBooking
};
