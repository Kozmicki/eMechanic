const User = require('../models/User');
const Client = require('../models/Client');
const Article = require('../models/Article');
const Record = require('../models/Record');
const { prepareClientVinIndex } = require('./clientVins');

async function dropLegacyIndex(collection, name, key) {
  const indexes = await collection.indexes();
  const index = indexes.find((entry) => entry.name === name);
  if (!index) return;
  if (!index.unique || Object.keys(index.key).length !== 1 || index.key[key] !== 1) {
    throw new Error(`Indeks ${name} ne odgovara očekivanom starom indeksu. Provjerite bazu prije nadogradnje.`);
  }
  await collection.dropIndex(name);
}

async function prepareOwnership() {
  const admin = await User.findOne({ role: 'admin' }).sort({ _id: 1 }).select('_id').lean();
  if (!admin) throw new Error('Za dodjelu postojećih podataka potreban je administratorski račun.');
  for (const model of [Client, Article, Record]) {
    await model.collection.updateMany({ owner: null }, { $set: { owner: admin._id } });
  }
  await Article.init();
  await prepareClientVinIndex(Client);
  await Record.init();
  await dropLegacyIndex(Article.collection, 'serialNumber_1', 'serialNumber');
  await dropLegacyIndex(Article.collection, 'name_1', 'name');
  await dropLegacyIndex(Client.collection, 'vinKeys_1', 'vinKeys');
}

module.exports = { prepareOwnership };
