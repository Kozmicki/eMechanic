const Article = require('../models/Article');
const { httpError } = require('../utils/validation');
const { parseSerialNumbers, parseOeNumbers, serializeArticle } = require('../utils/serialNumbers');
const { ownerScope, creationOwner } = require('../utils/ownership');

const fields = ['serialNumber', 'name', 'manufacturer', 'model', 'quantity', 'price', 'note'];
const dataFrom = (body) => ({
  ...Object.fromEntries(fields.map((field) => [field, body[field]])),
  serialNumber: parseSerialNumbers(body.serialNumber),
  ...(body.oeNumbers !== undefined ? { oeNumbers: parseOeNumbers(body.oeNumbers) } : {})
});

exports.list = async (req, res) => {
  const articles = await Article.find(ownerScope(req.user)).sort({ name: 1, model: 1 }).lean();
  res.json(articles.map(serializeArticle));
};

exports.create = async (req, res) => {
  const article = await Article.create({ ...dataFrom(req.body || {}), owner: await creationOwner(req) });
  res.status(201).json(article);
};

exports.update = async (req, res) => {
  if (Object.hasOwn(req.body || {}, 'owner')) {
    throw httpError(req.user.role === 'admin' ? 400 : 403, 'Vlasništvo može promijeniti samo administrator putem prijenosa.');
  }
  const article = await Article.findOne({ _id: req.params.id, ...ownerScope(req.user) });
  if (!article) throw httpError(404, 'Artikal nije pronađen.');
  const version = req.body?.__v === undefined ? article.__v : req.body.__v;
  if (!Number.isSafeInteger(version) || version < 0) throw httpError(400, 'Verzija artikla nije valjana.');
  const data = dataFrom(req.body || {});
  article.set(data);
  await article.validate();
  const updated = await Article.findOneAndUpdate(
    { _id: article._id, __v: version, ...ownerScope(req.user) },
    { $set: data, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw httpError(409, 'Artikal je u međuvremenu promijenjen. Ponovno učitajte stranicu prije spremanja.');
  res.json(updated);
};

exports.remove = async (req, res) => {
  if (!await Article.findOneAndDelete({ _id: req.params.id, ...ownerScope(req.user) })) throw httpError(404, 'Artikal nije pronađen.');
  res.status(204).end();
};
