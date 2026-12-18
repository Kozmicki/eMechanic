const { httpError } = require('./validation');

const collator = new Intl.Collator('hr', { sensitivity: 'accent' });

function validSerialNumbers(numbers) {
  return Array.isArray(numbers) && numbers.length > 0 && numbers.length <= 100 &&
    numbers.every((number, index) => typeof number === 'string' && number.length > 0 && number.length <= 100 &&
      !number.includes(',') && numbers.findIndex((other) => collator.compare(number, other) === 0) === index);
}

function parseNumbers(value, label) {
  const numbers = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(numbers) || numbers.some((number) => typeof number !== 'string')) {
    throw httpError(400, `Polje za ${label} mora sadržavati brojeve odvojene zarezom.`);
  }
  const trimmed = numbers.map((number) => number.trim());
  if (!validSerialNumbers(trimmed)) {
    throw httpError(400, `Unesite 1 do 100 različitih ${label}, svaki do 100 znakova, bez praznih vrijednosti.`);
  }
  return trimmed;
}

function parseSerialNumbers(value) {
  return parseNumbers(value, 'serijskih brojeva');
}

function parseOeNumbers(value) {
  if ((typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0)) return [];
  return parseNumbers(value, 'OE brojeva');
}

function serialNumbersOf(value) {
  return Array.isArray(value) ? value : [value];
}

function serializeArticle(article) {
  return { ...article, serialNumber: serialNumbersOf(article.serialNumber) };
}

module.exports = { validSerialNumbers, parseSerialNumbers, parseOeNumbers, serialNumbersOf, serializeArticle };
