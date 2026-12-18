const mongoose = require('mongoose');
const User = require('../models/User');
const { httpError } = require('./validation');

function ownerScope(user) {
  return user.role === 'admin' ? {} : { owner: user._id };
}

async function creationOwner(req) {
  const requested = req.body?.owner;
  if (requested === undefined) return req.user._id;
  if (req.user.role !== 'admin') throw httpError(403, 'Samo administrator može odabrati vlasnika.');
  if (typeof requested !== 'string' || !mongoose.isObjectIdOrHexString(requested) || !await User.exists({ _id: requested })) {
    throw httpError(400, 'Odaberite postojećeg korisnika.');
  }
  return requested;
}

module.exports = { ownerScope, creationOwner };
