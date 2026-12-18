const { escapeRegex, httpError } = require('./validation');

function searchTerm(value) {
  if (typeof value !== 'string' || value.length > 200) throw httpError(400, 'Pojam za pretragu nije valjan.');
  return value.trim();
}

function textFilters(query, fields, firstName, lastName) {
  if (!query) return {};
  const pattern = escapeRegex(query);
  const matches = fields.map((field) => ({ [field]: { $regex: pattern, $options: 'i' } }));
  const names = query.split(/\s+/);
  if (firstName && lastName && names.length > 1) {
    matches.push({ $expr: { $regexMatch: {
      input: { $concat: [{ $ifNull: [`$${firstName}`, ''] }, ' ', { $ifNull: [`$${lastName}`, ''] }] },
      regex: names.map(escapeRegex).join('\\s+'), options: 'i'
    } } });
  }
  return { $or: matches };
}

function numericValue(query) {
  let value = query.replace(/\s*€$/, '').trim();
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(value)) value = value.replaceAll('.', '');
  if (!/^\d+(?:[.,]\d+)?$/.test(value)) return null;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

function clientFilter(query) {
  const filter = textFilters(query, [
    'firstName', 'lastName', 'company', 'phone', 'address', 'note', 'vehicles.name', 'vehicles.registration', 'vehicles.vin',
    'vehicles.serviceTypes', 'vehicles.serviceDate', 'vehicles.majorService.date', 'vehicles.minorService.date'
  ], 'firstName', 'lastName');
  const date = query.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/);
  if (date) {
    const isoDate = `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}`;
    filter.$or.push(...['serviceDate', 'majorService.date', 'minorService.date'].map((field) => ({ [`vehicles.${field}`]: isoDate })));
  }
  const number = numericValue(query);
  if (query && number !== null) filter.$or.push({ 'vehicles.powerKw': number }, { 'vehicles.engineCc': number }, { 'vehicles.productionYear': number },
    { 'vehicles.majorService.kilometers': number }, { 'vehicles.minorService.kilometers': number });
  return filter;
}

function articleFilter(query) {
  const filter = textFilters(query, ['name', 'serialNumber', 'oeNumbers', 'manufacturer', 'model', 'note']);
  const number = numericValue(query);
  if (query && number !== null) filter.$or.push({ quantity: number }, { price: number });
  return filter;
}

function recordFilter(query, clientIds = [], articleIds = []) {
  const filter = textFilters(query, [
    'client.firstName', 'client.lastName', 'client.company', 'client.phone', 'client.address', 'client.note',
    'client.vehicles.name', 'client.vehicles.registration', 'client.vehicles.vin', 'client.vehicles.serviceTypes', 'client.vehicles.serviceDate',
    'client.vehicles.majorService.date', 'client.vehicles.minorService.date',
    'items.name', 'items.serialNumber', 'items.oeNumbers', 'items.manufacturer', 'items.model', 'items.note',
    'date', 'note'
  ], 'client.firstName', 'client.lastName');
  if (!query) return filter;
  if (clientIds.length) filter.$or.push({ clientId: { $in: clientIds } });
  if (articleIds.length) filter.$or.push({ 'items.articleId': { $in: articleIds } });
  filter.$or.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: escapeRegex(query), options: 'i' } } });
  filter.$or.push({ $expr: { $regexMatch: {
    input: { $concat: [
      { $substrBytes: ['$date', 8, 2] }, '.', { $substrBytes: ['$date', 5, 2] }, '.',
      { $substrBytes: ['$date', 0, 4] }, '.'
    ] }, regex: escapeRegex(query), options: 'i'
  } } });
  const date = query.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/);
  if (date) {
    const isoDate = `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}`;
    filter.$or.push({ date: isoDate }, ...['serviceDate', 'majorService.date', 'minorService.date'].map((field) => ({ [`client.vehicles.${field}`]: isoDate })));
  }
  const number = numericValue(query);
  if (number !== null) {
    filter.$or.push({ 'client.vehicles.powerKw': number }, { 'client.vehicles.engineCc': number },
      { 'client.vehicles.productionYear': number }, { 'client.vehicles.majorService.kilometers': number },
      { 'client.vehicles.minorService.kilometers': number }, { 'items.quantity': number }, { 'items.price': number }, {
      $expr: {
        $and: [
          { $allElementsTrue: { $map: { input: '$items', as: 'item', in: { $and: [
            { $isNumber: '$$item.price' }, { $isNumber: '$$item.quantity' }
          ] } } } },
          { $eq: [
            { $round: [{ $sum: { $map: { input: '$items', as: 'item', in: {
              $multiply: [{ $ifNull: ['$$item.price', 0] }, { $ifNull: ['$$item.quantity', 0] }]
            } } } }, 2] }, number
          ] }
        ]
      }
    });
  }
  return filter;
}

module.exports = { searchTerm, textFilters, clientFilter, articleFilter, recordFilter };
