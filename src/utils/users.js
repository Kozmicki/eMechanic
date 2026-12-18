const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { httpError } = require('./validation');

function validateCredentials(username, password) {
  if (typeof username !== 'string' || !/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw httpError(400, 'Korisničko ime mora imati 3 do 40 malih slova, brojeva ili znakova . _ -.');
  }
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'Lozinka mora imati najmanje 12 znakova i najviše 72 UTF-8 bajta.');
  }
}

async function bootstrapAdmin(username, password) {
  await User.init();
  if (await User.exists({})) return;
  validateCredentials(username, password);
  if (password === 'PROMIJENI_ADMIN_LOZINKU') {
    throw new Error('Prije prvog pokretanja promijenite ADMIN_PASSWORD u .env datoteci.');
  }
  await User.create({ username, passwordHash: await bcrypt.hash(password, 12), role: 'admin' });
  console.log('Izrađen je početni administratorski račun.');
}

module.exports = { validateCredentials, bootstrapAdmin };
