const mongoose = require('mongoose');
const Client = require('../models/Client');
const Article = require('../models/Article');
const Record = require('../models/Record');
const { isDate, httpError } = require('../utils/validation');
const { searchTerm, clientFilter, articleFilter, recordFilter } = require('../utils/search');
const { serialNumbersOf } = require('../utils/serialNumbers');
const { ownerScope } = require('../utils/ownership');

exports.list = async (req, res) => {
  const { from, to } = req.query;
  const q = searchTerm(req.query.q ?? '');
  if ((from !== undefined && !isDate(from)) || (to !== undefined && !isDate(to))) {
    throw httpError(400, 'Datum nije valjan.');
  }
  if (from && to && from > to) throw httpError(400, 'Početni datum mora biti prije završnog datuma.');

  const [clients, articles] = q ? await Promise.all([
    Client.find({ ...clientFilter(q), ...ownerScope(req.user) }).select('_id').lean(),
    Article.find({ ...articleFilter(q), ...ownerScope(req.user) }).select('_id').lean()
  ]) : [[], []];
  const filter = { ...recordFilter(q, clients.map((client) => client._id), articles.map((article) => article._id)), ...ownerScope(req.user) };
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = from;
    if (to) filter.date.$lte = to;
  }
  res.json(await Record.find(filter).sort({ date: -1, createdAt: -1 }).lean());
};

function parseRecord(body) {
  const { clientId, items, date, note = '' } = body || {};
  if (typeof clientId !== 'string' || !mongoose.isObjectIdOrHexString(clientId)) throw httpError(400, 'Odaberite valjanog klijenta.');
  if (!isDate(date)) throw httpError(400, 'Odaberite valjan datum.');
  if (typeof note !== 'string' || note.length > 2000) throw httpError(400, 'Napomena nije valjana.');
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw httpError(400, 'Dodajte između 1 i 100 stavki.');
  }
  const normalized = [];
  const quantities = new Map();
  for (const item of items) {
    if (!item || typeof item.articleId !== 'string' || !mongoose.isObjectIdOrHexString(item.articleId) || !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw httpError(400, 'Svaka stavka mora imati valjan artikal i cijelu količinu veću od nule.');
    }
    const id = new mongoose.Types.ObjectId(item.articleId).toHexString();
    const total = (quantities.get(id) || 0) + item.quantity;
    if (!Number.isSafeInteger(total)) throw httpError(400, 'Ukupna količina artikla nije valjana.');
    quantities.set(id, total);
    normalized.push({ articleId: id, quantity: item.quantity });
  }
  return { clientId: new mongoose.Types.ObjectId(clientId).toHexString(), items: normalized, quantities, date, note: note.trim() };
}

function previousQuantities(record) {
  const quantities = new Map();
  if (record?.stockApplied) {
    for (const item of record.items) {
      if (!item.articleId) throw httpError(500, 'Ispis nema podatke potrebne za usklađivanje zaliha.');
      const id = String(item.articleId);
      quantities.set(id, (quantities.get(id) || 0) + item.quantity);
    }
  }
  return quantities;
}

async function changeStock(oldRecord, desired, owner, session) {
  const previous = previousQuantities(oldRecord);
  const articleMap = new Map();
  const missingArticles = [];
  const ids = [...new Set([...previous.keys(), ...desired.keys()])].sort();
  for (const id of ids) {
    const delta = (desired.get(id) || 0) - (previous.get(id) || 0);
    let article;
    if (delta !== 0) {
      const filter = { _id: id, owner };
      if (delta > 0) filter.quantity = { $gte: delta };
      if (delta < 0) filter.quantity = { $lte: Number.MAX_SAFE_INTEGER + delta };
      article = await Article.findOneAndUpdate(filter, { $inc: { quantity: -delta, __v: 1 } }, {
        session, returnDocument: 'after'
      }).lean();
    } else {
      article = await Article.findOne({ _id: id, owner }).session(session).lean();
    }
    if (!article) {
      const current = delta !== 0 ? await Article.findOne({ _id: id, owner }).session(session).lean() : null;
      if (current) {
        if (delta < 0) throw httpError(400, `Vraćanje količine artikla "${current.name}" premašilo bi najveću dopuštenu zalihu.`);
        throw httpError(400, `Ukupna količina artikla "${current.name}" ne smije biti veća od dostupne količine (${current.quantity + (previous.get(id) || 0)}).`);
      }
      if (desired.has(id)) throw httpError(404, 'Odabrani artikal više ne postoji.');
      const oldItem = oldRecord.items.find((item) => String(item.articleId) === id);
      missingArticles.push(oldItem.name);
      continue;
    }
    if (desired.has(id)) articleMap.set(id, article);
  }
  return { articleMap, missingArticles };
}

async function transaction(action) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => action(session));
  } catch (error) {
    if (error.code === 20 && error.message.includes('Transaction numbers are only allowed')) {
      throw httpError(503, 'Spremanje ispisa zahtijeva MongoDB replica set. Pogledajte upute za pokretanje u README-u.');
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

function requireVersion(body) {
  if (!Number.isSafeInteger(body?.__v) || body.__v < 0) {
    throw httpError(400, 'Verzija ispisa nije valjana.');
  }
  return body.__v;
}

async function findEditable(id, version, user, session) {
  const record = await Record.findOne({ _id: id, ...ownerScope(user) }).session(session).lean();
  if (!record) throw httpError(404, 'Ispis nije pronađen.');
  if (record.__v !== version) throw httpError(409, 'Ispis je u međuvremenu promijenjen. Ponovno pretražite ispise.');
  return record;
}

async function saveRecord(data, oldRecord, user, session) {
  const client = await Client.findOne({
    _id: data.clientId, ...(oldRecord ? { owner: oldRecord.owner } : ownerScope(user))
  }).session(session).lean();
  if (!client) throw httpError(404, 'Odabrani klijent više ne postoji.');
  const { articleMap, missingArticles } = await changeStock(oldRecord, data.quantities, client.owner, session);
  const snapshots = data.items.map((item) => {
    const previous = oldRecord?.items.find((entry) => String(entry.articleId) === item.articleId);
    const source = previous || articleMap.get(item.articleId);
    return {
      articleId: item.articleId, serialNumber: serialNumbersOf(source.serialNumber).join(', '), name: source.name,
      manufacturer: source.manufacturer, model: source.model, quantity: item.quantity, price: source.price,
      oeNumbers: source.oeNumbers, note: source.note
    };
  });
  const snapshot = oldRecord && String(oldRecord.clientId) === data.clientId ? oldRecord.client : client;
  const values = {
    owner: client.owner,
    clientId: data.clientId,
    client: {
      firstName: snapshot.firstName, lastName: snapshot.lastName, company: snapshot.company,
      phone: snapshot.phone, address: snapshot.address, note: snapshot.note, vehicles: snapshot.vehicles
    },
    items: snapshots, date: data.date, note: data.note, stockApplied: true
  };
  if (!oldRecord) {
    const [record] = await Record.create([values], { session });
    return { record, missingArticles };
  }
  const record = await Record.findOneAndUpdate(
    { _id: oldRecord._id, __v: oldRecord.__v, owner: oldRecord.owner },
    { $set: values, $inc: { __v: 1 } },
    { session, returnDocument: 'after', runValidators: true }
  );
  if (!record) throw httpError(409, 'Ispis je u međuvremenu promijenjen. Ponovno pretražite ispise.');
  return { record, missingArticles };
}

exports.create = async (req, res) => {
  const data = parseRecord(req.body);
  const { record } = await transaction((session) => saveRecord(data, null, req.user, session));
  res.status(201).json(record);
};

exports.update = async (req, res) => {
  const data = parseRecord(req.body);
  const version = requireVersion(req.body);
  const result = await transaction(async (session) => {
    const oldRecord = await findEditable(req.params.id, version, req.user, session);
    return saveRecord(data, oldRecord, req.user, session);
  });
  res.json(result);
};

exports.remove = async (req, res) => {
  const version = requireVersion(req.body);
  const result = await transaction(async (session) => {
    const record = await findEditable(req.params.id, version, req.user, session);
    const { missingArticles } = await changeStock(record, new Map(), record.owner, session);
    const deleted = await Record.findOneAndDelete({ _id: record._id, __v: version, owner: record.owner }, { session });
    if (!deleted) throw httpError(409, 'Ispis je u međuvremenu promijenjen. Ponovno pretražite ispise.');
    return { missingArticles };
  });
  res.json(result);
};
