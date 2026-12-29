const express = require('express');
const appointmentService = require('../services/appointmentService');
const { formatDate, formatTime } = require('../services/clinicDate');

const router = express.Router();

function requireLogin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}

router.get('/', requireLogin, async (req, res) => {
  const appointments = await appointmentService.getBookingsByEmail(req.session.user.email);
  res.render('myAppointments', { appointments, formatDate, formatTime });
});

router.post('/:id/cancel', requireLogin, async (req, res) => {
  await appointmentService.cancelOwnedBooking(Number(req.params.id), req.session.user.email);
  res.redirect('/my-appointments');
});

module.exports = router;
