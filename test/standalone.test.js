const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const createApp = require('../src/app');
const { bootstrapAdmin } = require('../src/utils/users');
const { prepareOwnership } = require('../src/utils/prepareOwnership');

test('samostalni MongoDB odbija ispis bez promjene zaliha', { skip: !process.env.TEST_STANDALONE_URI }, async () => {
  const dbName = `emechanic_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(process.env.TEST_STANDALONE_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  await bootstrapAdmin('admin', 'test-admin-password');
  await prepareOwnership();
  const server = createApp({ sessionSecret: 'test-session-secret-with-at-least-32-characters' }).listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    let cookie = '';
    async function request(path, body) {
      const response = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return { status: response.status, body: await response.json() };
    }
    await request('/auth/login', { username: 'admin', password: 'test-admin-password' });
    const client = (await request('/clients', { firstName: 'Ana', lastName: 'Test', phone: '123', address: 'Adresa' })).body;
    const preview = await request(`/transfers/clients/${client._id}`);
    const adminId = client.owner;
    const transfer = await request(`/transfers/clients/${client._id}`, { owner: adminId, fingerprint: preview.body.fingerprint });
    assert.equal(transfer.status, 503);
    const article = (await request('/articles', {
      serialNumber: '1', name: 'Test', manufacturer: 'Test', model: 'A', quantity: 3, price: 1
    })).body;
    const result = await request('/records', {
      clientId: client._id, date: '2024-01-01', items: [{ articleId: article._id, quantity: 1 }]
    });
    assert.equal(result.status, 503);
    assert.match(result.body.message, /replica set/);
    assert.equal((await request('/articles')).body[0].quantity, 3);
    assert.equal((await request('/records')).body.length, 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
