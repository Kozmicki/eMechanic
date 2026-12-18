const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const Client = require('../models/Client');
const Article = require('../models/Article');
const Record = require('../models/Record');
const User = require('../models/User');
const { httpError } = require('../utils/validation');
const { transaction } = require('../utils/transaction');

const models = { clients: Client, articles: Article, records: Record };

async function connectedGroup(type, id, session) {
  const model = Object.hasOwn(models, type) ? models[type] : null;
  if (!model || !mongoose.isObjectIdOrHexString(id)) throw httpError(400, 'Odaberite valjan zapis.');
  const root = await model.findById(id).session(session).lean();
  if (!root) throw httpError(404, 'Zapis nije pronađen.');

  const clients = new Set();
  const articles = new Set();
  const records = new Map();
  let pendingClients = [];
  let pendingArticles = [];
  function addId(set, pending, value) {
    if (value && !set.has(String(value))) {
      set.add(String(value));
      pending.push(value);
    }
  }
  function addRecord(record) {
    if (records.has(String(record._id))) return;
    records.set(String(record._id), record);
    addId(clients, pendingClients, record.clientId);
    for (const item of record.items || []) addId(articles, pendingArticles, item.articleId);
  }
  if (type === 'clients') addId(clients, pendingClients, root._id);
  if (type === 'articles') addId(articles, pendingArticles, root._id);
  if (type === 'records') addRecord(root);

  while (pendingClients.length || pendingArticles.length) {
    const filter = [];
    if (pendingClients.length) filter.push({ clientId: { $in: pendingClients } });
    if (pendingArticles.length) filter.push({ 'items.articleId': { $in: pendingArticles } });
    pendingClients = [];
    pendingArticles = [];
    const linked = await Record.find({ $or: filter }).select('owner clientId client items date __v').session(session).lean();
    linked.forEach(addRecord);
  }

  const clientDocs = await Client.find({ _id: { $in: [...clients] } }).select('owner firstName lastName company __v').session(session).lean();
  const articleDocs = await Article.find({ _id: { $in: [...articles] } }).select('owner name __v').session(session).lean();
  return { clients: clientDocs, articles: articleDocs, records: [...records.values()] };
}

function fingerprint(group) {
  const entries = Object.entries(group).flatMap(([type, docs]) =>
    docs.map((doc) => `${type}:${doc._id}:${doc.owner}:${doc.__v ?? 0}`)).sort();
  return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}

exports.preview = async (req, res) => {
  const group = await connectedGroup(req.params.type, req.params.id, null);
  res.json({ ...group, fingerprint: fingerprint(group) });
};

exports.transfer = async (req, res) => {
  const { owner, fingerprint: expected } = req.body || {};
  if (typeof owner !== 'string' || !mongoose.isObjectIdOrHexString(owner)) throw httpError(400, 'Odaberite postojećeg korisnika.');
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) throw httpError(400, 'Najprije pregledajte povezane podatke.');
  const result = await transaction(async (session) => {
    const user = await User.findOneAndUpdate({ _id: owner }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!user) throw httpError(400, 'Odaberite postojećeg korisnika.');
    const group = await connectedGroup(req.params.type, req.params.id, session);
    if (fingerprint(group) !== expected) throw httpError(409, 'Povezani podaci promijenjeni su. Ponovno otvorite pregled prijenosa.');
    for (const [type, docs] of Object.entries(group)) {
      if (docs.length) {
        await models[type].updateMany({ _id: { $in: docs.map((doc) => doc._id) } },
          { $set: { owner: user._id }, $inc: { __v: 1 } }, { session });
      }
    }
    return Object.fromEntries(Object.entries(group).map(([type, docs]) => [type, docs.length]));
  });
  res.json({ counts: result });
};
