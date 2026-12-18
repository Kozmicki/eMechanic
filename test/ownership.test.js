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
      vehicles: [{ name: 'Auto', registration: 'ZG-TEST', vin: 'ISTI-VIN', powerKw: 70, engineCc: 1600, productionYear: 2011, serviceTypes: ['Ostali filteri'], serviceDate: '', otherFilters: { kilometers: 12345, date: '2024-01-03' } }]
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

test('administrator prenosi cijelu povezanu grupu bez promjene zaliha', { skip: !process.env.TEST_MONGODB_URI }, async () => {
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
      return { status: response.status, body: response.status === 204 ? null : await response.json(),
        cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }
    const admin = (await request('/auth/login', 'POST', { username: 'admin', password: 'test-admin-password' })).cookie;
    const first = (await request('/users', 'POST', { username: 'prvi', password: 'test-user-password', role: 'user' }, admin)).body;
    const second = (await request('/users', 'POST', { username: 'drugi', password: 'test-user-password', role: 'user' }, admin)).body;
    const firstCookie = (await request('/auth/login', 'POST', { username: 'prvi', password: 'test-user-password' })).cookie;
    const secondCookie = (await request('/auth/login', 'POST', { username: 'drugi', password: 'test-user-password' })).cookie;
    const vehicle = { name: 'Auto', registration: 'ZG', vin: 'VIN-TRANSFER', powerKw: 70, engineCc: 1600, productionYear: 2011 };
    const clientData = (firstName, vehicles = []) => ({ firstName, lastName: 'Test', phone: '1', address: 'A', vehicles });
    const articleData = (name, serialNumber) => ({ name, serialNumber, manufacturer: 'M', model: 'A', quantity: 5 });
    const c1 = (await request('/clients', 'POST', clientData('Prvi', [vehicle]), firstCookie)).body;
    const c2 = (await request('/clients', 'POST', clientData('Drugi'), firstCookie)).body;
    const conflictClient = (await request('/clients', 'POST', clientData('Sukob', [vehicle]), secondCookie)).body;
    const a1 = (await request('/articles', 'POST', articleData('Artikal A', 'A'), firstCookie)).body;
    const a2 = (await request('/articles', 'POST', articleData('Artikal B', 'B'), firstCookie)).body;
    const conflictArticle = (await request('/articles', 'POST', articleData('Artikal A', 'C'), secondCookie)).body;
    const record = (clientId, ids) => ({ clientId, date: '2024-01-01', items: ids.map((articleId) => ({ articleId, quantity: 1 })) });
    const r1 = (await request('/records', 'POST', record(c1._id, [a1._id, a2._id]), firstCookie)).body;
    const r2 = (await request('/records', 'POST', record(c2._id, [a2._id]), firstCookie)).body;
    assert.ok(r1._id && r2._id);
    assert.equal((await request(`/transfers/clients/${c1._id}`, 'GET', undefined, firstCookie)).status, 403);
    assert.equal((await request(`/clients/${c1._id}`, 'PUT', { ...clientData('Prvi', [vehicle]), owner: second._id }, firstCookie)).status, 403);
    assert.equal((await request(`/articles/${a1._id}`, 'PUT', { ...articleData('Artikal A', 'A'), owner: second._id }, firstCookie)).status, 403);
    assert.equal((await request('/transfers/constructor/123456789012345678901234', 'GET', undefined, admin)).status, 400);
    let preview = await request(`/transfers/clients/${c1._id}`, 'GET', undefined, admin);
    assert.equal(preview.status, 200);
    assert.deepEqual([preview.body.clients.length, preview.body.articles.length, preview.body.records.length], [2, 2, 2]);
    for (const [type, id] of [['articles', a2._id], ['records', r2._id]]) {
      const linked = await request(`/transfers/${type}/${id}`, 'GET', undefined, admin);
      assert.equal(linked.body.fingerprint, preview.body.fingerprint);
    }
    const transfer = () => request(`/transfers/clients/${c1._id}`, 'POST', { owner: second._id, fingerprint: preview.body.fingerprint }, admin);
    assert.equal((await request(`/transfers/clients/${c1._id}`, 'POST', { owner: second._id, fingerprint: preview.body.fingerprint }, firstCookie)).status, 403);
    assert.equal((await request(`/transfers/clients/${c1._id}`, 'POST', { owner: '123456789012345678901234', fingerprint: preview.body.fingerprint }, admin)).status, 400);
    const extra = (await request('/articles', 'POST', articleData('Dodatni', 'EXTRA'), firstCookie)).body;
    const extraRecord = (await request('/records', 'POST', record(c1._id, [extra._id]), firstCookie)).body;
    const stale = await transfer();
    assert.equal(stale.status, 409);
    assert.match(stale.body.message, /Povezani podaci promijenjeni/);
    assert.equal((await request(`/records/${extraRecord._id}`, 'DELETE', { __v: extraRecord.__v }, admin)).status, 200);
    assert.equal((await request(`/articles/${extra._id}`, 'DELETE', undefined, firstCookie)).status, 204);
    preview = await request(`/transfers/clients/${c1._id}`, 'GET', undefined, admin);
    const vinConflict = await transfer();
    assert.equal(vinConflict.status, 409);
    assert.match(vinConflict.body.message, /VIN/);
    assert.equal((await request('/clients', 'GET', undefined, firstCookie)).body.length, 2);
    assert.equal((await request('/articles', 'GET', undefined, firstCookie)).body.find((article) => article._id === a2._id).quantity, 3);
    await request(`/clients/${conflictClient._id}`, 'DELETE', undefined, secondCookie);
    const articleConflict = await transfer();
    assert.equal(articleConflict.status, 409);
    assert.match(articleConflict.body.message, /nazivom/);
    await request(`/articles/${conflictArticle._id}`, 'DELETE', undefined, secondCookie);
    const serialConflictArticle = (await request('/articles', 'POST', articleData('Drugi naziv', 'A'), secondCookie)).body;
    const serialConflict = await transfer();
    assert.equal(serialConflict.status, 409);
    assert.match(serialConflict.body.message, /serijskim brojem/);
    await request(`/articles/${serialConflictArticle._id}`, 'DELETE', undefined, secondCookie);
    const result = await transfer();
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.counts, { clients: 2, articles: 2, records: 2 });
    assert.deepEqual((await request('/clients', 'GET', undefined, firstCookie)).body, []);
    assert.deepEqual((await request('/articles', 'GET', undefined, firstCookie)).body, []);
    assert.deepEqual((await request('/records', 'GET', undefined, firstCookie)).body, []);
    assert.equal((await request('/clients', 'GET', undefined, secondCookie)).body.length, 2);
    const movedArticles = (await request('/articles', 'GET', undefined, secondCookie)).body;
    assert.equal(movedArticles.find((article) => article._id === a1._id).quantity, 4);
    assert.equal(movedArticles.find((article) => article._id === a2._id).quantity, 3);
    const movedRecords = (await request('/records', 'GET', undefined, secondCookie)).body;
    assert.equal(movedRecords.length, 2);
    assert.equal((await transfer()).status, 409);
    const movedR1 = movedRecords.find((entry) => entry._id === r1._id);
    assert.equal((await request(`/records/${r1._id}`, 'DELETE', { __v: movedR1.__v }, admin)).status, 200);
    assert.equal((await request('/articles', 'GET', undefined, secondCookie)).body.find((article) => article._id === a1._id).quantity, 5);
    const movedR2 = movedRecords.find((entry) => entry._id === r2._id);
    const edit = await request(`/records/${r2._id}`, 'PUT', { ...record(c2._id, [a2._id]), __v: movedR2.__v }, admin);
    assert.equal(edit.status, 200);
    assert.equal(edit.body.record.owner, second._id);
    assert.equal((await request(`/articles/${a2._id}`, 'DELETE', undefined, admin)).status, 204);
    const orphanedPreview = await request(`/transfers/records/${r2._id}`, 'GET', undefined, admin);
    assert.deepEqual([orphanedPreview.body.clients.length, orphanedPreview.body.articles.length, orphanedPreview.body.records.length], [1, 0, 1]);
    const orphanedTransfer = await request(`/transfers/records/${r2._id}`, 'POST', {
      owner: first._id, fingerprint: orphanedPreview.body.fingerprint
    }, admin);
    assert.equal(orphanedTransfer.status, 200);
    const orphanedRecord = (await request('/records', 'GET', undefined, firstCookie)).body[0];
    const deleteOrphan = await request(`/records/${r2._id}`, 'DELETE', { __v: orphanedRecord.__v }, admin);
    assert.deepEqual(deleteOrphan.body.missingArticles, ['Artikal B']);

    const concurrentClient = (await request('/clients', 'POST', clientData('Istodobni'), firstCookie)).body;
    const concurrentArticle = (await request('/articles', 'POST', articleData('Istodobni', 'RACE'), firstCookie)).body;
    const concurrentPreview = (await request(`/transfers/clients/${concurrentClient._id}`, 'GET', undefined, admin)).body;
    const [concurrentTransfer, concurrentRecord] = await Promise.all([
      request(`/transfers/clients/${concurrentClient._id}`, 'POST', { owner: second._id, fingerprint: concurrentPreview.fingerprint }, admin),
      request('/records', 'POST', record(concurrentClient._id, [concurrentArticle._id]), firstCookie)
    ]);
    assert.ok((concurrentTransfer.status === 200 && concurrentRecord.status === 404) ||
      (concurrentTransfer.status === 409 && concurrentRecord.status === 201),
    `prijenos: ${concurrentTransfer.status}, ispis: ${concurrentRecord.status}`);
    const orphanedArticle = (await request('/articles', 'POST', articleData('Artikal obrisanog korisnika', 'DELETED-OWNER'), firstCookie)).body;
    assert.equal((await request(`/users/${first._id}`, 'DELETE', undefined, admin)).status, 204);
    const orphanedOwnerPreview = (await request(`/transfers/articles/${orphanedArticle._id}`, 'GET', undefined, admin)).body;
    const orphanedOwnerTransfer = await request(`/transfers/articles/${orphanedArticle._id}`, 'POST', {
      owner: second._id, fingerprint: orphanedOwnerPreview.fingerprint
    }, admin);
    assert.deepEqual(orphanedOwnerTransfer.body.counts, { clients: 0, articles: 1, records: 0 });
    assert.equal((await request('/articles', 'GET', undefined, secondCookie)).body.some((item) => item._id === orphanedArticle._id), true);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
