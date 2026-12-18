const Client = require('../models/Client');
const Article = require('../models/Article');
const Record = require('../models/Record');
const { searchTerm, clientFilter, articleFilter, recordFilter } = require('../utils/search');
const { serializeArticle } = require('../utils/serialNumbers');
const { ownerScope } = require('../utils/ownership');

exports.list = async (req, res) => {
  const q = searchTerm(req.query.q ?? '');
  const [clients, articles] = await Promise.all([
    Client.find({ ...clientFilter(q), ...ownerScope(req.user) }).sort({ lastName: 1, firstName: 1 }).lean(),
    Article.find({ ...articleFilter(q), ...ownerScope(req.user) }).sort({ name: 1, model: 1 }).lean()
  ]);
  const records = await Record.find({ ...recordFilter(q, clients.map((client) => client._id), articles.map((article) => article._id)), ...ownerScope(req.user) })
    .sort({ date: -1, createdAt: -1 }).lean();
  res.json({ clients, articles: articles.map(serializeArticle), records });
};
