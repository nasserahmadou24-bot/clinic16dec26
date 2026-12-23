const express = require('express');
const appointmentService = require('../services/appointmentService');

const router = express.Router();

function requireLogin(req, res, next) {
  if (!req.session.user) return res.redirect('/login');
  next();
}

router.get('/', requireLogin, (req, res) => {
  const appointments = appointmentService.getBookingsByEmail(req.session.user.email);
  res.render('myAppointments', { appointments });
});

router.post('/:id/cancel', requireLogin, (req, res) => {
  appointmentService.cancelOwnedBooking(Number(req.params.id), req.session.user.email);
  res.redirect('/my-appointments');
});

module.exports = router;
