const express = require('express');
const appointmentService = require('../services/appointmentService');
const requireAdmin = require('../middleware/requireAdmin');
const { dubaiToday, formatDate, formatTime } = require('../services/clinicDate');

const router = express.Router();
router.use(requireAdmin);

function readFilters(query) {
  const text = name => (typeof query[name] === 'string' ? query[name].trim() : '');
  const date = text('date');
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    doctor: text('doctor'),
    status: text('status'),
    search: text('search').slice(0, 100)
  };
}

function toQuery(filters) {
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
}

router.get('/', async (req, res) => {
  const today = dubaiToday();
  const filters = readFilters(req.query);
  const [todayAppointments, appointments, doctors] = await Promise.all([
    appointmentService.getBookingsByDate(today),
    appointmentService.searchBookings(filters),
    appointmentService.getDoctors()
  ]);
  const todayByDoctor = new Map();
  for (const appointment of todayAppointments) {
    if (!todayByDoctor.has(appointment.doctor)) todayByDoctor.set(appointment.doctor, []);
    todayByDoctor.get(appointment.doctor).push(appointment);
  }

  res.render('admin', {
    today,
    formatDate,
    formatTime,
    todayStatuses: appointmentService.ALL_STATUSES
      .map(status => ({ status, count: todayAppointments.filter(row => row.status === status).length }))
      .filter(({ count }) => count),
    todayCount: todayAppointments.length,
    todayByDoctor: [...todayByDoctor].sort(([a], [b]) => a.localeCompare(b)),
    appointments,
    filters,
    filterQuery: toQuery(filters),
    doctors,
    statuses: appointmentService.ALL_STATUSES,
    adminStatuses: appointmentService.ADMIN_STATUSES
  });
});

router.post('/appointments/:id/status', async (req, res) => {
  const status = req.body.status;
  if (!appointmentService.ADMIN_STATUSES.includes(status)) {
    return res.status(400).render('error', { title: 'Status not changed', message: 'That status is not recognised.' });
  }
  if (!await appointmentService.updateStatus(Number(req.params.id), status)) {
    return res.status(404).render('error', { title: 'Appointment not found', message: 'That appointment does not exist.' });
  }
  const query = toQuery(readFilters(req.query));
  const section = req.body.section === 'all' ? 'all' : 'today';
  res.redirect(303, `/admin${query ? `?${query}` : ''}#${section}`);
});

module.exports = router;
