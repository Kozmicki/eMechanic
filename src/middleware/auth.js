const User = require('../models/User');

async function currentUser(req, res, next) {
  if (!req.session.userId) return next();
  const user = await User.findById(req.session.userId).lean();
  if (user && user.authVersion === req.session.authVersion) req.user = user;
  next();
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Za pristup je potrebna prijava.' });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ message: 'Pristup je dopušten samo administratoru.' });
  next();
}

module.exports = { currentUser, requireUser, requireAdmin };
