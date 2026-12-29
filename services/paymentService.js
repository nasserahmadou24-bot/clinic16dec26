const appointmentService = require('./appointmentService');
const stripeService = require('./stripeService');

// Asks Stripe whether the deposit was paid; the browser redirect alone proves nothing.
// result is 'notFound', 'unverified', 'unpaid', 'paid' or 'paidNotBooked'.
async function confirmDeposit(sessionId) {
  const appointment = sessionId && await appointmentService.getBookingByStripeSessionId(sessionId);
  if (!appointment) return { result: 'notFound', appointment: null };

  let checkoutSession;
  try {
    checkoutSession = await stripeService.getStripe().checkout.sessions.retrieve(sessionId);
  } catch (error) {
    console.error('Unable to verify payment:', error.message);
    return { result: 'unverified', appointment };
  }

  if (checkoutSession.payment_status !== 'paid') return { result: 'unpaid', appointment };

  // Only a Pending appointment changes, so reloading the page cannot revive a cancelled one.
  await appointmentService.confirmPaidBooking(appointment.id);
  const updated = await appointmentService.getBookingByStripeSessionId(sessionId);
  return {
    result: updated.status === 'Cancelled' ? 'paidNotBooked' : 'paid',
    appointment: updated
  };
}

module.exports = { confirmDeposit };
