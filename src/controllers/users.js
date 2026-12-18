const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { httpError } = require('../utils/validation');
const { validateCredentials } = require('../utils/users');

exports.list = async (req, res) => {
  res.json(await User.find().select('username role createdAt').sort({ username: 1 }).lean());
};

exports.create = async (req, res) => {
  const { username, password, role } = req.body || {};
  validateCredentials(username, password);
  if (!['admin', 'user'].includes(role)) throw httpError(400, 'Odaberite valjanu ulogu.');
  const user = await User.create({ username, passwordHash: await bcrypt.hash(password, 12), role });
  res.status(201).json({ _id: user._id, username: user.username, role: user.role });
};

exports.resetPassword = async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'Korisnik nije pronađen.');
  validateCredentials(user.username, (req.body || {}).password);
  user.passwordHash = await bcrypt.hash(req.body.password, 12);
  user.authVersion += 1;
  await user.save();
  res.json({ message: 'Lozinka je promijenjena. Korisnik se mora ponovno prijaviti.' });
};

exports.remove = async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'Korisnik nije pronađen.');
  if (user.role === 'admin') throw httpError(400, 'Administratorske račune nije moguće obrisati u sučelju.');
  await user.deleteOne();
  res.status(204).end();
};
