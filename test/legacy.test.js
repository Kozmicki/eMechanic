const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

test('postojeći jedinstveni indeks štiti stare i nove serijske brojeve', { skip: !process.env.TEST_STANDALONE_URI }, async () => {
  const dbName = `emechanic_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(process.env.TEST_STANDALONE_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  const collection = mongoose.connection.db.collection('articles');
  await collection.createIndex({ serialNumber: 1 }, { unique: true, collation: { locale: 'hr', strength: 2 } });
  await collection.createIndex({ name: 1 }, { unique: true, collation: { locale: 'hr', strength: 2 } });
  const old = await collection.insertOne({
    serialNumber: 'LEGACY', name: 'Stari artikal', manufacturer: 'Test', model: 'A', quantity: 1, price: 5, __v: 0
  });
  const Article = require('../src/models/Article');
  await Article.init();
  const Client = require('../src/models/Client');
  const { prepareClientVinIndex } = require('../src/utils/clientVins');
  const clients = mongoose.connection.db.collection('clients');
  const oldClient = await clients.insertOne({
    firstName: 'Stari', lastName: 'Klijent', phone: '1', address: 'A',
    vehicles: [{ name: 'Auto', registration: 'ZG', vin: ' vin-stari ' }, { name: 'Bez VIN', registration: 'ST', vin: '' }]
  });
  await clients.insertOne({ firstName: 'Drugi', lastName: 'Klijent', phone: '2', address: 'B', vehicles: [{ name: 'Auto', registration: 'RI' }] });
  await prepareClientVinIndex(Client);
  await prepareClientVinIndex(Client);
  assert.deepEqual((await clients.findOne({ _id: oldClient.insertedId })).vinKeys, ['VIN-STARI']);
  const duplicateClient = await clients.insertOne({
    firstName: 'Treći', lastName: 'Klijent', phone: '3', address: 'C', vehicles: [{ name: 'Auto', registration: 'PU', vin: 'VIN-STARI' }]
  });
  await assert.rejects(prepareClientVinIndex(Client), /isti VIN broj kod više klijenata/);
  await clients.deleteOne({ _id: duplicateClient.insertedId });
  const { bootstrapAdmin } = require('../src/utils/users');
  await bootstrapAdmin('admin', 'test-admin-password');
  const server = require('../src/app')({ sessionSecret: 'test-session-secret-with-at-least-32-characters' }).listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    let cookie = '';
    async function request(path, method = 'GET', body) {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', Cookie: cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return { status: response.status, body: await response.json() };
    }
    await request('/auth/login', 'POST', { username: 'admin', password: 'test-admin-password' });
    const missingVin = await request(`/clients/${oldClient.insertedId}`, 'PUT', {
      firstName: 'Stari', lastName: 'Klijent', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'VIN-STARI' }, { name: 'Bez VIN', registration: 'ST', vin: '' }]
    });
    assert.equal(missingVin.status, 400);
    const duplicate = await request('/articles', 'POST', {
      serialNumber: 'NOVI, legacy', name: 'Novi artikal', manufacturer: 'Test', model: 'A', quantity: 1
    });
    assert.equal(duplicate.status, 409);
    const updated = await request(`/articles/${old.insertedId}`, 'PUT', {
      serialNumber: 'LEGACY, DRUGI', name: 'Stari artikal', manufacturer: 'Test', model: 'A', quantity: 1, price: 5
    });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.body.serialNumber, ['LEGACY', 'DRUGI']);
    const duplicateNew = await request('/articles', 'POST', {
      serialNumber: 'drugi', name: 'Drugi artikal', manufacturer: 'Test', model: 'A', quantity: 1
    });
    assert.equal(duplicateNew.status, 409);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
