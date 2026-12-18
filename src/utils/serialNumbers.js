const { httpError } = require('./validation');

const collator = new Intl.Collator('hr', { sensitivity: 'accent' });

function validSerialNumbers(numbers) {
  return Array.isArray(numbers) && numbers.length > 0 && numbers.length <= 100 &&
    numbers.every((number, index) => typeof number === 'string' && number.length > 0 && number.length <= 100 &&
      !number.includes(',') && numbers.findIndex((other) => collator.compare(number, other) === 0) === index);
}

function parseSerialNumbers(value) {
  const numbers = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(numbers) || numbers.some((number) => typeof number !== 'string')) {
    throw httpError(400, 'Unesite serijske brojeve odvojene zarezom.');
  }
  const trimmed = numbers.map((number) => number.trim());
  if (!validSerialNumbers(trimmed)) {
    throw httpError(400, 'Unesite 1 do 100 različitih serijskih brojeva, svaki do 100 znakova, bez praznih vrijednosti.');
  }
  return trimmed;
}

function serialNumbersOf(value) {
  return Array.isArray(value) ? value : [value];
}

function serializeArticle(article) {
  return { ...article, serialNumber: serialNumbersOf(article.serialNumber) };
}

module.exports = { validSerialNumbers, parseSerialNumbers, serialNumbersOf, serializeArticle };
