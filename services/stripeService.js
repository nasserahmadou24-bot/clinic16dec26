const Stripe = require('stripe');

const DEPOSIT_CURRENCY = 'aed';
const DEPOSIT_AMOUNT = 10000; // AED 100.00 in fils, the smallest unit

// The payment settings are wrong. The message is for the server log, not for patients.
class PaymentConfigError extends Error {}

function getStripe() {
  const key = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key.startsWith('sk_test_')) {
    throw new PaymentConfigError(
      'STRIPE_SECRET_KEY must be a Stripe test key starting with sk_test_.'
    );
  }
  return new Stripe(key);
}

function getBaseUrl() {
  const baseUrl = String(process.env.BASE_URL || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(baseUrl)) {
    throw new PaymentConfigError(
      'BASE_URL must be set to the full address of this site.'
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
