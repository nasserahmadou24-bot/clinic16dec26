const userService = require('../services/userService');

// The role is read from the database on every request, so removing it takes effect at once.
async function requireAdmin(req, res, next) {
  if (!req.session.user) return res.redirect(303, '/login');
  const user = await userService.findById(req.session.user.id);
  if (!user || user.role !== 'admin') return res.status(403).render('forbidden');
  res.set('Cache-Control', 'no-store');
  next();
}

module.exports = requireAdmin;
