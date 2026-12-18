const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { httpError } = require('../utils/validation');

const dummyHash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6Ttx4R8V7e1qS4sQ2PJyYc.SUe7BG';

exports.login = async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || username.length > 40 || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'Neispravno korisničko ime ili lozinka.');
  }
  const user = await User.findOne({ username: username.trim().toLowerCase() }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user ? user.passwordHash : dummyHash);
  if (!user || !matches) throw httpError(401, 'Neispravno korisničko ime ili lozinka.');
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.userId = String(user._id);
  req.session.authVersion = user.authVersion;
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.json({ username: user.username, role: user.role });
};

exports.me = (req, res) => res.json({ _id: req.user._id, username: req.user.username, role: req.user.role });

exports.logout = async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy((error) => error ? reject(error) : resolve()));
  res.clearCookie('emechanic.sid');
  res.status(204).end();
};
