const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isDate, escapeRegex } = require('../src/utils/validation');

test('validira stvarne kalendarske datume', () => {
  assert.equal(isDate('2024-02-29'), true);
  assert.equal(isDate('2023-02-29'), false);
  assert.equal(isDate('2024-2-29'), false);
  assert.equal(isDate(['2024-02-29']), false);
});

test('pojam pretrage tretira kao doslovni tekst', () => {
  const regex = new RegExp(escapeRegex('A.*[1]'), 'i');
  assert.equal(regex.test('a.*[1]'), true);
  assert.equal(regex.test('ABC1'), false);
});
