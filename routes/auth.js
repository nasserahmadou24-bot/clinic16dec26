const express = require('express');
const bcrypt = require('bcryptjs');
const userService = require('../services/userService');

const router = express.Router();

function renderAuth(res, view, values = {}, errors = []) {
  res.render(view, { values, errors });
}

router.get('/register', (req, res) => {
  if (req.session.user) return res.redirect('/my-appointments');
  renderAuth(res, 'register');
});

router.post('/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const errors = [];

  if (name.length < 2) errors.push('Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address.');
  if (password.length < 8) errors.push('Password must be at least 8 characters.');
  if (email === userService.ADMIN_EMAIL || await userService.findByEmail(email)) errors.push('An account with this email already exists.');

  if (errors.length) {
    return renderAuth(res, 'register', { name, email }, errors);
  }

  const passwordHash = bcrypt.hashSync(password, 12);
  const user = await userService.createUser(name, email, passwordHash);
  if (!user) {
    return renderAuth(res, 'register', { name, email }, ['An account with this email already exists.']);
  }
  req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
  res.redirect('/my-appointments');
});

router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/my-appointments');
  renderAuth(res, 'login');
});

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = await userService.findByEmail(email);

  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return renderAuth(res, 'login', { email }, ['Invalid email or password.']);
  }

  req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
  res.redirect(user.role === 'admin' ? '/admin' : '/my-appointments');
});

router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

module.exports = router;
