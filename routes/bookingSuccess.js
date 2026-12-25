const express = require('express');
const paymentService = require('../services/paymentService');

const router = express.Router();
const statusCodes = { notFound: 404, unverified: 502 };

router.get('/', async (req, res) => {
  const sessionId = typeof req.query.session_id === 'string' ? req.query.session_id : '';
  const { result, appointment } = await paymentService.confirmDeposit(sessionId);
  res.status(statusCodes[result] || 200).render('bookingSuccess', { result, appointment });
});

module.exports = router;
