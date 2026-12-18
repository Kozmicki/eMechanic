const Client = require('../models/Client');
const Article = require('../models/Article');
const Record = require('../models/Record');
const { searchTerm, textFilters, recordFilter } = require('../utils/search');
const { serializeArticle } = require('../utils/serialNumbers');

exports.list = async (req, res) => {
  const q = searchTerm(req.query.q ?? '');
  const clientsFilter = textFilters(q, [
    'firstName', 'lastName', 'company', 'phone', 'address', 'note', 'vehicles.name', 'vehicles.registration', 'vehicles.vin'
  ], 'firstName', 'lastName');
  const articlesFilter = textFilters(q, ['name', 'serialNumber', 'oeNumbers', 'manufacturer', 'model', 'note']);
  const [clients, articles, records] = await Promise.all([
    Client.find(clientsFilter).sort({ lastName: 1, firstName: 1 }).lean(),
    Article.find(articlesFilter).sort({ name: 1, model: 1 }).lean(),
    Record.find(recordFilter(q)).sort({ date: -1, createdAt: -1 }).lean()
  ]);
  res.json({ clients, articles: articles.map(serializeArticle), records });
};
