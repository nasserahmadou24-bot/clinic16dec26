const express = require('express');
const appointmentService = require('../services/appointmentService');
const stripeService = require('../services/stripeService');

const router = express.Router();

const doctorsBySpecialty = {
  'General Physician': ['Dr. Sara Ahmed'],
  ENT: ['Dr. Raj Khan'],
  Dentist: ['Dr. Lina Haddad'],
  Cardiologist: ['Dr. Omar Mehta']
};

const specialties = Object.keys(doctorsBySpecialty);
const timeSlots = [];
for (let minutes = 9 * 60; minutes < 21 * 60; minutes += 30) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  timeSlots.push(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
}

function dubaiToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return false;
  return parsed.getUTCDay() !== 0 && date >= dubaiToday();
}

function cleanBooking(body) {
  return {
    specialty: String(body.specialty || '').trim(),
    doctor: String(body.doctor || '').trim(),
    date: String(body.date || '').trim(),
    time: String(body.time || '').trim(),
    patientName: String(body.patientName || '').trim(),
    phone: String(body.phone || '').trim(),
    email: String(body.email || '').trim()
  };
}

function render(req, res, step, booking, errors = []) {
  res.render('booking', {
    step,
    booking,
    specialties,
    doctorsBySpecialty,
    timeSlots,
    errors,
    today: dubaiToday()
  });
}

router.get('/', (req, res) => {
  const booking = cleanBooking({});
  if (req.session.user) {
    booking.email = req.session.user.email;
  }
  render(req, res, 1, booking);
});

router.post('/', async (req, res) => {
  const booking = cleanBooking(req.body);
  if (req.session.user && !booking.email) {
    booking.email = req.session.user.email;
  }
  const currentStep = Number(req.body.step);
  const action = req.body.action;

  if (action === 'back') {
    return render(req, res, Math.max(1, currentStep - 1), booking);
  }

  if (currentStep === 1) {
    const errors = specialties.includes(booking.specialty) ? [] : ['Please choose a specialty.'];
    return render(req, res, errors.length ? 1 : 2, booking, errors);
  }

  if (currentStep === 2) {
    const validDoctors = doctorsBySpecialty[booking.specialty] || [];
    const errors = validDoctors.includes(booking.doctor) ? [] : ['Please choose a doctor.'];
    return render(req, res, errors.length ? 2 : 3, booking, errors);
  }

  if (currentStep === 3) {
    const errors = [];
    if (!isValidDate(booking.date)) errors.push('Choose a valid date from today onward. Sundays are unavailable.');
    if (!timeSlots.includes(booking.time)) errors.push('Please choose an available time slot.');
    return render(req, res, errors.length ? 3 : 4, booking, errors);
  }

  if (currentStep === 4) {
    const errors = [];
    if (booking.patientName.length < 2) errors.push('Enter the patient name.');
    const digits = booking.phone.replace(/\D/g, '');
    if (!/^[+\d][\d\s().-]*$/.test(booking.phone) || digits.length < 7 || digits.length > 15) {
      errors.push('Enter a valid phone number.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(booking.email)) {
      errors.push('Enter a valid email address.');
    }
    if (!specialties.includes(booking.specialty)) errors.push('Please choose a valid specialty.');
    if (!(doctorsBySpecialty[booking.specialty] || []).includes(booking.doctor)) errors.push('Please choose a valid doctor.');
    if (!isValidDate(booking.date)) errors.push('Choose a valid date from today onward.');
    if (!timeSlots.includes(booking.time)) errors.push('Choose a valid time slot.');
    if (errors.length) {
      return render(req, res, 4, booking, errors);
    }

    try {
      // Check the configuration first so a bad key does not leave an unpayable appointment behind.
      stripeService.assertConfigured();
      const savedBooking = appointmentService.createBooking(booking);
      const checkoutSession = await stripeService.createDepositSession(savedBooking.id);
      appointmentService.setStripeSessionId(savedBooking.id, checkoutSession.id);
      return res.redirect(303, checkoutSession.url);
    } catch (error) {
      console.error('Unable to start the booking payment:', error.message);
      const message = error instanceof stripeService.PaymentConfigError
        ? error.message
        : 'We could not start the deposit payment, so your booking is not confirmed. You have not been charged. Please try again.';
      return render(req, res, 4, booking, [message]);
    }
  }

  return render(req, res, 1, booking);
});

module.exports = router;
