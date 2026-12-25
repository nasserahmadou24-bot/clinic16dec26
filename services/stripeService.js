const Stripe = require('stripe');

const DEPOSIT_CURRENCY = 'aed';
const DEPOSIT_AMOUNT = 10000; // AED 100.00 in fils, the smallest unit

// An error whose message is safe to show to the patient.
class PaymentConfigError extends Error {}

function getStripe() {
  const key = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key.startsWith('sk_test_')) {
    throw new PaymentConfigError(
      'Online payment is unavailable: STRIPE_SECRET_KEY must be a Stripe test key starting with sk_test_. You have not been charged.'
    );
  }
  return new Stripe(key);
}

function getBaseUrl() {
  const baseUrl = String(process.env.BASE_URL || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(baseUrl)) {
    throw new PaymentConfigError(
      'Online payment is unavailable: BASE_URL must be set to the full address of this site. You have not been charged.'
    );
  }
  return baseUrl;
}

function assertConfigured() {
  getStripe();
  getBaseUrl();
}

function createDepositSession(appointmentId) {
  const baseUrl = getBaseUrl();
  return getStripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: DEPOSIT_CURRENCY,
        unit_amount: DEPOSIT_AMOUNT,
        product_data: { name: 'Refundable consultation deposit' }
      }
    }],
    client_reference_id: String(appointmentId),
    // Stripe replaces {CHECKOUT_SESSION_ID}, so it must not be URL-encoded.
    success_url: `${baseUrl}/booking-success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/booking`
  });
}

module.exports = { PaymentConfigError, getStripe, assertConfigured, createDepositSession };
