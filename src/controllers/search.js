const Client = require('../models/Client');
const Article = require('../models/Article');
const Record = require('../models/Record');
const { searchTerm, clientFilter, articleFilter, recordFilter } = require('../utils/search');
const { serializeArticle } = require('../utils/serialNumbers');

exports.list = async (req, res) => {
  const q = searchTerm(req.query.q ?? '');
  const [clients, articles] = await Promise.all([
    Client.find(clientFilter(q)).sort({ lastName: 1, firstName: 1 }).lean(),
    Article.find(articleFilter(q)).sort({ name: 1, model: 1 }).lean()
  ]);
  const records = await Record.find(recordFilter(q, clients.map((client) => client._id), articles.map((article) => article._id)))
    .sort({ date: -1, createdAt: -1 }).lean();
  res.json({ clients, articles: articles.map(serializeArticle), records });
};
