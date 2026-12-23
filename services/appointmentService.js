const db = require('../data/db');

const createBookingStatement = db.prepare(`
  INSERT INTO appointments (
    specialty,
    doctor,
    appointmentDateTime,
    patientName,
    patientPhone,
    patientEmail,
    status,
    createdAt
  ) VALUES (?, ?, ?, ?, ?, ?, 'Booked', ?)
`);

const getBookingsByEmailStatement = db.prepare(
  'SELECT * FROM appointments WHERE patientEmail = ? ORDER BY appointmentDateTime DESC'
);

const getBookingsByDateStatement = db.prepare(
  "SELECT * FROM appointments WHERE substr(appointmentDateTime, 1, 10) = ? ORDER BY appointmentDateTime"
);

const updateStatusStatement = db.prepare(
  'UPDATE appointments SET status = ? WHERE id = ?'
);

const cancelOwnedBookingStatement = db.prepare(
  "UPDATE appointments SET status = 'Cancelled' WHERE id = ? AND patientEmail = ?"
);

function createBooking(booking) {
  const appointmentDateTime = `${booking.date}T${booking.time}:00`;
  const createdAt = new Date().toISOString();
  const result = createBookingStatement.run(
    booking.specialty,
    booking.doctor,
    appointmentDateTime,
    booking.patientName,
    booking.phone,
    booking.email,
    createdAt
  );

  return {
    id: Number(result.lastInsertRowid),
    specialty: booking.specialty,
    doctor: booking.doctor,
    appointmentDateTime,
    patientName: booking.patientName,
    patientPhone: booking.phone,
    patientEmail: booking.email,
    status: 'Booked',
    createdAt
  };
}

function getBookingsByEmail(email) {
  return getBookingsByEmailStatement.all(email);
}

function getBookingsByDate(date) {
  return getBookingsByDateStatement.all(date);
}

function updateStatus(id, status) {
  const result = updateStatusStatement.run(status, id);
  return result.changes > 0;
}

function cancelOwnedBooking(id, email) {
  const result = cancelOwnedBookingStatement.run(id, email);
  return result.changes > 0;
}

module.exports = {
  createBooking,
  getBookingsByEmail,
  getBookingsByDate,
  updateStatus,
  cancelOwnedBooking
};
