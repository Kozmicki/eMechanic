const mongoose = require('mongoose');
const { httpError } = require('./validation');

async function transaction(action) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => action(session));
  } catch (error) {
    const cause = error.originalError || error;
    if (cause.code === 20 && cause.message.includes('Transaction numbers are only allowed')) {
      throw httpError(503, 'Ova radnja zahtijeva MongoDB replica set. Pogledajte upute za pokretanje u README-u.');
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

module.exports = { transaction };
