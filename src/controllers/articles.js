const Article = require('../models/Article');
const { httpError } = require('../utils/validation');

const fields = ['serialNumber', 'name', 'manufacturer', 'model', 'quantity', 'price', 'note'];
const dataFrom = (body) => Object.fromEntries(fields.map((field) => [field, body[field]]));

exports.list = async (req, res) => {
  res.json(await Article.find().sort({ name: 1, model: 1 }).lean());
};

exports.create = async (req, res) => {
  const article = await Article.create(dataFrom(req.body || {}));
  res.status(201).json(article);
};

exports.update = async (req, res) => {
  const article = await Article.findById(req.params.id);
  if (!article) throw httpError(404, 'Artikal nije pronađen.');
  const version = req.body?.__v === undefined ? article.__v : req.body.__v;
  if (!Number.isSafeInteger(version) || version < 0) throw httpError(400, 'Verzija artikla nije valjana.');
  article.set(dataFrom(req.body || {}));
  await article.validate();
  const updated = await Article.findOneAndUpdate(
    { _id: article._id, __v: version },
    { $set: dataFrom(req.body || {}), $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw httpError(409, 'Artikal je u međuvremenu promijenjen. Ponovno učitajte stranicu prije spremanja.');
  res.json(updated);
};

exports.remove = async (req, res) => {
  if (!await Article.findByIdAndDelete(req.params.id)) throw httpError(404, 'Artikal nije pronađen.');
  res.status(204).end();
};
