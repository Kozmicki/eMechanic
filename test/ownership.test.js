const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const createApp = require('../src/app');
const { bootstrapAdmin } = require('../src/utils/users');
const { prepareOwnership } = require('../src/utils/prepareOwnership');

test('korisničke evidencije i zalihe ostaju odvojene', { skip: !process.env.TEST_MONGODB_URI }, async () => {
  const dbName = `emechanic_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  await bootstrapAdmin('admin', 'test-admin-password');
  await prepareOwnership();
  const server = createApp({ sessionSecret: 'test-session-secret-with-at-least-32-characters' }).listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function request(path, method = 'GET', body, cookie = '') {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return {
        status: response.status, body: response.status === 204 ? null : await response.json(),
        cookie: response.headers.get('set-cookie')?.split(';')[0]
      };
    }
    const admin = (await request('/auth/login', 'POST', { username: 'admin', password: 'test-admin-password' })).cookie;
    const first = (await request('/users', 'POST', { username: 'prvi', password: 'test-user-password', role: 'user' }, admin)).body;
    const second = (await request('/users', 'POST', { username: 'drugi', password: 'test-user-password', role: 'user' }, admin)).body;
    const firstCookie = (await request('/auth/login', 'POST', { username: 'prvi', password: 'test-user-password' })).cookie;
    const secondCookie = (await request('/auth/login', 'POST', { username: 'drugi', password: 'test-user-password' })).cookie;
    const clientData = {
      firstName: 'Klijent', lastName: 'Test', phone: '123', address: 'Adresa',
      vehicles: [{ name: 'Auto', registration: 'ZG-TEST', vin: 'ISTI-VIN', powerKw: 70, engineCc: 1600, productionYear: 2011, serviceTypes: ['Ostali filteri'], serviceDate: '2024-01-03' }]
    };
    const articleData = { serialNumber: 'ISTI-SERIJSKI', name: 'Isti artikal', manufacturer: 'Test', model: 'A', quantity: 5, price: 2 };
    const clientA = await request('/clients', 'POST', clientData, firstCookie);
    const clientB = await request('/clients', 'POST', clientData, secondCookie);
    const articleA = await request('/articles', 'POST', articleData, firstCookie);
    const articleB = await request('/articles', 'POST', articleData, secondCookie);
    for (const result of [clientA, clientB, articleA, articleB]) assert.equal(result.status, 201);
    assert.equal(clientA.body.owner, first._id);
    assert.equal(clientB.body.owner, second._id);
    assert.equal((await request('/clients', 'POST', clientData, firstCookie)).status, 409);
    assert.equal((await request('/articles', 'POST', articleData, firstCookie)).status, 409);
    assert.equal((await request('/clients', 'POST', { ...clientData, owner: second._id }, firstCookie)).status, 403);
    assert.equal((await request('/articles', 'POST', { ...articleData, owner: second._id }, firstCookie)).status, 403);
    assert.deepEqual((await request('/clients', 'GET', undefined, firstCookie)).body.map((item) => item._id), [clientA.body._id]);
    assert.deepEqual((await request('/articles', 'GET', undefined, secondCookie)).body.map((item) => item._id), [articleB.body._id]);
    assert.equal((await request(`/clients/${clientB.body._id}`, 'PUT', clientData, firstCookie)).status, 404);
    assert.equal((await request(`/clients/${clientB.body._id}`, 'DELETE', undefined, firstCookie)).status, 404);
    assert.equal((await request(`/articles/${articleB.body._id}`, 'PUT', articleData, firstCookie)).status, 404);
    assert.equal((await request(`/articles/${articleB.body._id}`, 'DELETE', undefined, firstCookie)).status, 404);
    const data = (clientId, articleId) => ({ clientId, date: '2024-01-01', items: [{ articleId, quantity: 1 }] });
    assert.equal((await request('/records', 'POST', data(clientB.body._id, articleB.body._id), firstCookie)).status, 404);
    assert.equal((await request('/records', 'POST', data(clientA.body._id, articleB.body._id), firstCookie)).status, 404);
    assert.equal((await request('/records', 'POST', data(clientA.body._id, articleB.body._id), admin)).status, 404);
    assert.equal((await request('/articles', 'GET', undefined, secondCookie)).body[0].quantity, 5);
    const recordA = await request('/records', 'POST', data(clientA.body._id, articleA.body._id), firstCookie);
    const recordB = await request('/records', 'POST', data(clientB.body._id, articleB.body._id), secondCookie);
    assert.equal(recordA.status, 201);
    assert.equal(recordB.status, 201);
    assert.equal(recordA.body.owner, first._id);
    assert.deepEqual((await request('/records', 'GET', undefined, firstCookie)).body.map((item) => item._id), [recordA.body._id]);
    assert.deepEqual((await request('/records?from=2024-01-01&to=2024-01-01', 'GET', undefined, secondCookie)).body.map((item) => item._id), [recordB.body._id]);
    const found = (await request('/search?q=ISTI-VIN', 'GET', undefined, firstCookie)).body;
    assert.deepEqual(found.clients.map((item) => item._id), [clientA.body._id]);
    assert.deepEqual(found.records.map((item) => item._id), [recordA.body._id]);
    const serviceFound = (await request(`/search?q=${encodeURIComponent('Ostali filteri')}`, 'GET', undefined, secondCookie)).body;
    assert.deepEqual(serviceFound.clients.map((item) => item._id), [clientB.body._id]);
    assert.deepEqual(serviceFound.records.map((item) => item._id), [recordB.body._id]);
    assert.equal((await request(`/records/${recordB.body._id}`, 'DELETE', { __v: recordB.body.__v }, firstCookie)).status, 403);
    assert.equal((await request('/records', 'GET', undefined, admin)).body.length, 2);
    assert.equal((await request('/clients', 'GET', undefined, admin)).body.length, 2);
    assert.equal((await request(`/records/${recordA.body._id}`, 'PUT', {
      ...data(clientB.body._id, articleB.body._id), __v: recordA.body.__v
    }, admin)).status, 404);
    assert.equal((await request(`/records/${recordA.body._id}`, 'PUT', {
      ...data(clientA.body._id, articleB.body._id), __v: recordA.body.__v
    }, admin)).status, 404);
    const adminCreated = await request('/articles', 'POST', {
      serialNumber: 'ADMIN-ARTICLE', name: 'Admin za drugog', manufacturer: 'Test', model: 'A', quantity: 1, owner: second._id
    }, admin);
    assert.equal(adminCreated.status, 201);
    assert.equal(adminCreated.body.owner, second._id);
    const edit = await request(`/records/${recordA.body._id}`, 'PUT', {
      ...data(clientA.body._id, articleA.body._id), __v: recordA.body.__v, items: [{ articleId: articleA.body._id, quantity: 2 }]
    }, admin);
    assert.equal(edit.status, 200);
    assert.equal((await request('/articles', 'GET', undefined, firstCookie)).body[0].quantity, 3);
    assert.equal((await request(`/users/${first._id}`, 'DELETE', undefined, admin)).status, 204);
    assert.equal((await request('/clients', 'GET', undefined, firstCookie)).status, 401);
    assert.equal((await request('/clients', 'GET', undefined, admin)).body.some((item) => item._id === clientA.body._id), true);
    assert.equal((await request('/records', 'GET', undefined, admin)).body.some((item) => item._id === recordA.body._id), true);
    assert.equal((await request(`/records/${recordA.body._id}`, 'DELETE', { __v: edit.body.record.__v }, admin)).status, 200);
    assert.equal((await request('/articles', 'GET', undefined, admin)).body.find((item) => item._id === articleA.body._id).quantity, 5);
    assert.equal((await request('/users', 'POST', { username: 'prvi', password: 'new-user-password', role: 'user' }, admin)).status, 201);
    const newFirstCookie = (await request('/auth/login', 'POST', { username: 'prvi', password: 'new-user-password' })).cookie;
    assert.deepEqual((await request('/clients', 'GET', undefined, newFirstCookie)).body, []);
    assert.deepEqual((await request('/articles', 'GET', undefined, newFirstCookie)).body, []);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
