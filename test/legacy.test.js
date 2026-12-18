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
  const Client = require('../src/models/Client');
  const { prepareClientVinIndex } = require('../src/utils/clientVins');
  const { prepareOwnership } = require('../src/utils/prepareOwnership');
  const { bootstrapAdmin } = require('../src/utils/users');
  const User = require('../src/models/User');
  const clients = mongoose.connection.db.collection('clients');
  await clients.createIndex({ vinKeys: 1 }, { unique: true, partialFilterExpression: { vinKeys: { $type: 'string' } } });
  const oldClient = await clients.insertOne({
    firstName: 'Stari', lastName: 'Klijent', phone: '1', address: 'A',
    vehicles: [{ name: 'Auto', registration: 'ZG', vin: ' vin-stari ' }, { name: 'Bez VIN', registration: 'ST', vin: '' }]
  });
  await clients.insertOne({ firstName: 'Drugi', lastName: 'Klijent', phone: '2', address: 'B', vehicles: [{ name: 'Auto', registration: 'RI' }] });
  const oldRecord = await mongoose.connection.db.collection('records').insertOne({
    client: { firstName: 'Stari', lastName: 'Klijent' }, items: [{ name: 'Stari artikal', quantity: 1 }], date: '2024-01-01'
  });
  await bootstrapAdmin('admin', 'test-admin-password');
  await prepareOwnership();
  await prepareOwnership();
  const admin = await User.findOne({ username: 'admin' }).lean();
  assert.equal(String((await collection.findOne({ _id: old.insertedId })).owner), String(admin._id));
  assert.equal(String((await clients.findOne({ _id: oldClient.insertedId })).owner), String(admin._id));
  assert.equal(String((await mongoose.connection.db.collection('records').findOne({ _id: oldRecord.insertedId })).owner), String(admin._id));
  assert.equal((await collection.indexes()).some((index) => index.name === 'serialNumber_1' || index.name === 'name_1'), false);
  assert.equal((await clients.indexes()).some((index) => index.name === 'vinKeys_1'), false);
  await prepareClientVinIndex(Client);
  await prepareClientVinIndex(Client);
  assert.deepEqual((await clients.findOne({ _id: oldClient.insertedId })).vinKeys, ['VIN-STARI']);
  const duplicateClient = await clients.insertOne({
    owner: admin._id, firstName: 'Treći', lastName: 'Klijent', phone: '3', address: 'C', vehicles: [{ name: 'Auto', registration: 'PU', vin: 'VIN-STARI' }]
  });
  await assert.rejects(prepareClientVinIndex(Client), /isti VIN broj kod više klijenata/);
  await clients.deleteOne({ _id: duplicateClient.insertedId });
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
    const oldWithoutDetails = await clients.insertOne({
      owner: admin._id, firstName: 'Stariji', lastName: 'Klijent', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'OLD-WITHOUT-DETAILS' }]
    });
    const partialUpdate = await request(`/clients/${oldWithoutDetails.insertedId}`, 'PUT', {
      firstName: 'Stariji', lastName: 'Klijent', phone: '2', address: 'A'
    });
    assert.equal(partialUpdate.status, 200);
    assert.equal(partialUpdate.body.vehicles[0].vin, 'OLD-WITHOUT-DETAILS');
    assert.equal((await request(`/clients/${oldWithoutDetails.insertedId}`, 'PUT', {
      firstName: 'Stariji', lastName: 'Klijent', phone: '2', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'OLD-WITHOUT-DETAILS' }]
    })).status, 400);
    const oldService = await clients.insertOne({
      owner: admin._id, firstName: 'Stari', lastName: 'Servis', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'OLD-SERVICE', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: ['Veliki servis', 'Ulje i filteri', 'Ostali filteri', 'Kočnice naprijed', 'Kočnice nazad'], serviceDate: '2022-05-01' }]
    });
    const untouchedService = await request(`/clients/${oldService.insertedId}`, 'PUT', {
      firstName: 'Stari', lastName: 'Servis', phone: '2', address: 'A'
    });
    assert.equal(untouchedService.status, 200);
    assert.equal(untouchedService.body.vehicles[0].serviceDate, '2022-05-01');
    const migratedService = await request(`/clients/${oldService.insertedId}`, 'PUT', {
      firstName: 'Stari', lastName: 'Servis', phone: '2', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'OLD-SERVICE', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: ['Veliki servis', 'Ulje i filteri', 'Ostali filteri', 'Kočnice naprijed', 'Kočnice nazad'],
        serviceDate: '2022-05-01', majorService: { kilometers: 120000, date: '2022-05-01' }, minorService: null,
        oilAndFilters: { kilometers: 120001, date: '2022-05-01' }, otherFilters: { kilometers: 120002, date: '2022-05-01' },
        frontBrakes: { kilometers: 120003, date: '2022-05-01' }, rearBrakes: { kilometers: 120004, date: '2022-05-01' } }]
    });
    assert.equal(migratedService.status, 200);
    assert.deepEqual(migratedService.body.vehicles[0].majorService, { kilometers: 120000, date: '2022-05-01' });
    assert.equal(migratedService.body.vehicles[0].serviceDate, '2022-05-01');
    assert.equal(migratedService.body.vehicles[0].rearBrakes.kilometers, 120004);
    assert.equal((await request(`/clients/${oldService.insertedId}`, 'PUT', {
      firstName: 'Stari', lastName: 'Servis', phone: '2', address: 'A',
      vehicles: [{ ...migratedService.body.vehicles[0], serviceDate: '' }]
    })).status, 400);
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
