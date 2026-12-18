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
    matches.push({
      $and: [
        { [firstName]: { $regex: escapeRegex(names[0]), $options: 'i' } },
        { [lastName]: { $regex: escapeRegex(names.slice(1).join(' ')), $options: 'i' } }
      ]
    });
  }
  return { $or: matches };
}

function recordFilter(query) {
  return textFilters(query, [
    'client.firstName', 'client.lastName', 'client.company',
    'items.name', 'items.serialNumber', 'items.manufacturer', 'items.model'
  ], 'client.firstName', 'client.lastName');
}

module.exports = { searchTerm, textFilters, recordFilter };
