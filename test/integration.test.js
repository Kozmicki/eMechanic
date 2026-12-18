const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const createApp = require('../src/app');
const { bootstrapAdmin } = require('../src/utils/users');
const Record = require('../src/models/Record');
const Article = require('../src/models/Article');
const User = require('../src/models/User');
const { prepareOwnership } = require('../src/utils/prepareOwnership');

test('API čuva ispise i omogućuje pretragu nakon izmjena i brisanja', { skip: !process.env.TEST_MONGODB_URI }, async () => {
  const dbName = `emechanic_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  await bootstrapAdmin('admin', 'test-admin-password');
  await prepareOwnership();
  const adminUser = await User.findOne({ username: 'admin' }).lean();
  const server = createApp({ sessionSecret: 'test-session-secret-with-at-least-32-characters' }).listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    let cookie = '';
    async function request(path, method = 'GET', body, session = cookie) {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: session } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return { status: response.status, body: response.status === 204 ? null : await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }

    const loginPage = await fetch(`http://127.0.0.1:${server.address().port}/`);
    const html = await loginPage.text();
    assert.match(html, /Prijavite se/);
    assert.doesNotMatch(html, /Popis klijenata/);
    const protectedPage = await fetch(`http://127.0.0.1:${server.address().port}/index.html`, { redirect: 'manual' });
    assert.equal(protectedPage.status, 302);
    const encodedPage = await fetch(`http://127.0.0.1:${server.address().port}/%69ndex.html`, { redirect: 'manual' });
    assert.notEqual(encodedPage.status, 200);
    assert.equal((await request('/clients', 'GET', undefined, '')).status, 401);
    assert.equal((await request('/search?q=A', 'GET', undefined, '')).status, 401);
    assert.equal((await request('/auth/login', 'POST', { username: 'admin', password: 'pogresno' }, '')).status, 401);
    const login = await request('/auth/login', 'POST', { username: 'admin', password: 'test-admin-password' }, '');
    assert.equal(login.status, 200);
    cookie = login.cookie;
    assert.equal((await request('/auth/me')).body.role, 'admin');
    const newUser = await request('/users', 'POST', { username: 'korisnik', password: 'test-user-password', role: 'user' });
    assert.equal(newUser.status, 201);
    const regularLogin = await request('/auth/login', 'POST', { username: 'korisnik', password: 'test-user-password' }, '');
    assert.equal(regularLogin.status, 200);
    const regularCookie = regularLogin.cookie;
    assert.equal((await request('/users', 'GET', undefined, regularCookie)).status, 403);
    assert.equal((await request('/clients', 'GET', undefined, regularCookie)).status, 200);
    assert.equal((await request('/users', 'POST', { username: 'drugi', password: 'test-user-password', role: 'admin' }, regularCookie)).status, 403);
    assert.equal((await request(`/users/${newUser.body._id}/password`, 'PUT', { password: 'changed-password-123' })).status, 200);
    assert.equal((await request('/clients', 'GET', undefined, regularCookie)).status, 401);

    const client = (await request('/clients', 'POST', {
      firstName: 'Ana', lastName: 'Anić', company: 'Servis d.o.o.', phone: '123', address: 'Ulica 1', note: 'Napomena klijenta',
      vehicles: [
        { name: 'Golf', registration: 'ZG-123-AB', vin: 'WVW12345678901234', powerKw: 93.5, engineCc: 1968, productionYear: 2021,
          serviceTypes: ['Veliki servis', 'Ulje i filteri', 'Ostali filteri', 'Kočnice naprijed', 'Kočnice nazad'], serviceDate: '',
          majorService: { kilometers: 123456, date: '2023-02-11' }, oilAndFilters: { kilometers: 140001, date: '2022-01-11' },
          otherFilters: { kilometers: 140002, date: '2022-02-12' }, frontBrakes: { kilometers: 140003, date: '2022-03-13' },
          rearBrakes: { kilometers: 140004, date: '2022-04-14' } },
        { name: 'Astra', registration: 'ST-987-CD', vin: 'VIN-ASTRA', powerKw: 0, engineCc: 0, productionYear: 2011,
          serviceTypes: ['Mali servis'], serviceDate: '', minorService: { kilometers: 76543, date: '2024-01-03' } }
      ]
    })).body;
    const article = (await request('/articles', 'POST', {
      serialNumber: 'S.1, S.1-B, S.1-C', oeNumbers: ' OE-123, OE-456 ', name: 'Filter', manufacturer: 'Primjer', model: 'A', quantity: 5, price: 12.5, note: 'Napomena artikla'
    })).body;
    assert.ok(client._id);
    assert.ok(article._id);
    assert.equal(client.note, 'Napomena klijenta');
    assert.equal(client.vehicles.length, 2);
    assert.equal(client.vehicles[0].vin, 'WVW12345678901234');
    assert.equal(client.vehicles[0].powerKw, 93.5);
    assert.equal(client.vehicles[0].engineCc, 1968);
    assert.equal(client.vehicles[0].productionYear, 2021);
    assert.equal(client.vehicles[1].powerKw, 0);
    assert.deepEqual(client.vehicles[0].serviceTypes, ['Veliki servis', 'Ulje i filteri', 'Ostali filteri', 'Kočnice naprijed', 'Kočnice nazad']);
    assert.equal(client.vehicles[0].serviceDate, '');
    assert.deepEqual(client.vehicles[1].serviceTypes, ['Mali servis']);
    assert.deepEqual(client.vehicles[0].majorService, { kilometers: 123456, date: '2023-02-11' });
    assert.deepEqual(client.vehicles[1].minorService, { kilometers: 76543, date: '2024-01-03' });
    for (const serviceDate of ['', undefined]) {
      const missingDate = await request('/clients', 'POST', {
        firstName: 'N', lastName: 'N', phone: '1', address: 'A',
        vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'INVALID', powerKw: 70, engineCc: 1600, productionYear: 2011,
          serviceTypes: ['Kočnice nazad'], serviceDate }]
      });
      assert.equal(missingDate.status, 400);
      assert.match(missingDate.body.message, /kilometre i datum/);
    }
    for (const [field, type] of Object.entries({
      majorService: 'Veliki servis', minorService: 'Mali servis', oilAndFilters: 'Ulje i filteri',
      otherFilters: 'Ostali filteri', frontBrakes: 'Kočnice naprijed', rearBrakes: 'Kočnice nazad'
    })) {
      for (const detail of [undefined, { kilometers: null, date: '2024-01-01' },
        { kilometers: -1, date: '2024-01-01' }, { kilometers: 1.5, date: '2024-01-01' },
        { kilometers: 1, date: '' }, { kilometers: 1, date: '2024-02-30' }]) {
        assert.equal((await request('/clients', 'POST', {
          firstName: 'N', lastName: 'N', phone: '1', address: 'A',
          vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'INVALID', powerKw: 70, engineCc: 1600, productionYear: 2011,
            serviceTypes: [type], [field]: detail }]
        })).status, 400);
      }
    }
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'INVALID', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: [], majorService: { kilometers: 0, date: '2024-01-01' } }]
    })).status, 400);
    const bothServices = await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'BOTH-SERVICES', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: ['Veliki servis', 'Mali servis'], serviceDate: '',
        majorService: { kilometers: 0, date: '2024-02-01' }, minorService: { kilometers: 12, date: '2024-03-01' } }]
    });
    assert.equal(bothServices.status, 201);
    assert.deepEqual(bothServices.body.vehicles[0].majorService, { kilometers: 0, date: '2024-02-01' });
    assert.deepEqual(bothServices.body.vehicles[0].minorService, { kilometers: 12, date: '2024-03-01' });
    for (const fields of [
      { serviceTypes: ['Nepoznat servis'] }, { serviceTypes: ['Veliki servis', 'Veliki servis'] },
      { serviceTypes: null }, { serviceDate: '2024-02-30' }, { serviceDate: null }
    ]) {
      assert.equal((await request('/clients', 'POST', {
        firstName: 'N', lastName: 'N', phone: '1', address: 'A',
        vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'INVALID', powerKw: 70, engineCc: 1600, productionYear: 2011, ...fields }]
      })).status, 400);
    }
    for (const query of ['Kočnice naprijed', '11.02.2023', '123456', '76543', '11.01.2022', '12.02.2022', '13.03.2022', '14.04.2022', '140001', '140002', '140003', '140004']) {
      assert.equal((await request(`/search?q=${encodeURIComponent(query)}`)).body.clients.some((item) => item._id === client._id), true);
    }
    for (const [field, value] of [['powerKw', -1], ['powerKw', 'bad'], ['engineCc', -1], ['engineCc', 1.5], ['productionYear', 0], ['productionYear', 10000], ...['powerKw', 'engineCc', 'productionYear'].flatMap((field) => [[field, null], [field, undefined]])]) {
      assert.equal((await request('/clients', 'POST', {
        firstName: 'N', lastName: 'N', phone: '1', address: 'A',
        vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'INVALID', powerKw: 70, engineCc: 1600, productionYear: 2011, [field]: value }]
      })).status, 400);
    }
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'INVALID', powerKw: 70, engineCc: 1600, productionYear: 2011, serviceTypes: [], serviceDate: '2024-01-01' }]
    })).status, 400);
    for (const query of ['93,5', '1968', '2021']) {
      assert.equal((await request(`/search?q=${encodeURIComponent(query)}`)).body.clients.some((item) => item._id === client._id), true);
    }
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A', vehicles: [{ name: 'Golf', registration: 'ZG', vin: '' }]
    })).status, 400);
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A', vehicles: [{ name: 'Golf', registration: 'ZG', vin: ' wvw12345678901234 ', powerKw: 70, engineCc: 1600, productionYear: 2011 }]
    })).status, 409);
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A',
      vehicles: [{ name: 'Golf', registration: 'ZG', vin: 'ISTI', powerKw: 70, engineCc: 1600, productionYear: 2011 }, { name: 'Polo', registration: 'ST', vin: ' isti ', powerKw: 70, engineCc: 1600, productionYear: 2011 }]
    })).status, 409);
    const simultaneousVins = await Promise.all(['One', 'Two'].map((firstName) => request('/clients', 'POST', {
      firstName, lastName: 'Test', phone: '1', address: 'A', vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'IZMJENICNI', powerKw: 70, engineCc: 1600, productionYear: 2011 }]
    })));
    assert.deepEqual(simultaneousVins.map((result) => result.status).sort(), [201, 409]);
    const winner = simultaneousVins.find((result) => result.status === 201).body;
    assert.equal((await request(`/clients/${winner._id}`, 'PUT', {
      firstName: winner.firstName, lastName: 'Test', phone: '1', address: 'A',
      vehicles: [{ name: 'Auto', registration: 'ZG', vin: 'wvw12345678901234', powerKw: 70, engineCc: 1600, productionYear: 2011 }]
    })).status, 409);
    assert.equal((await request('/search?q=WVW12345678901234')).body.clients[0]._id, client._id);
    assert.equal((await request('/search?q=ZG-123-AB')).body.clients[0]._id, client._id);
    assert.equal((await request('/search?q=Golf')).body.clients[0]._id, client._id);
    assert.equal((await request('/search?q=Ana%20Ani%C4%87')).body.clients[0]._id, client._id);
    assert.equal((await request('/search?q=Filter')).body.articles[0]._id, article._id);
    assert.deepEqual((await request('/search?q=nepostojeci')).body, { clients: [], articles: [], records: [] });
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A', vehicles: [{ name: 'Golf', registration: '' }]
    })).status, 400);
    assert.equal((await request('/clients', 'POST', {
      firstName: 'N', lastName: 'N', phone: '1', address: 'A', vehicles: 'Golf'
    })).status, 400);
    assert.equal(article.note, 'Napomena artikla');
    assert.deepEqual(article.serialNumber, ['S.1', 'S.1-B', 'S.1-C']);
    assert.deepEqual(article.oeNumbers, ['OE-123', 'OE-456']);
    assert.equal((await request('/search?q=OE-456')).body.articles[0]._id, article._id);
    assert.equal((await request('/search?q=S.1-B')).body.articles[0]._id, article._id);
    const sameSecondarySerial = await request('/articles', 'POST', {
      serialNumber: 'NOVI, s.1-b', name: 'Sukob', manufacturer: 'Primjer', model: 'A', quantity: 1
    });
    assert.equal(sameSecondarySerial.status, 409);
    const repeatedSerial = await request('/articles', 'POST', {
      serialNumber: 'DUP, dup', name: 'Ponavljanje', manufacturer: 'Primjer', model: 'A', quantity: 1
    });
    assert.equal(repeatedSerial.status, 400);
    const simultaneousSerials = await Promise.all(['X-1', 'X-2'].map((serialNumber, index) => request('/articles', 'POST', {
      serialNumber: `${serialNumber}, ISTI-BROJ`, name: `Istodobni broj ${index}`, manufacturer: 'Primjer', model: 'A', quantity: 1
    })));
    assert.deepEqual(simultaneousSerials.map((result) => result.status).sort(), [201, 409]);
    assert.equal((await request('/articles', 'POST', {
      serialNumber: 'A,,B', name: 'Prazan broj', manufacturer: 'Primjer', model: 'A', quantity: 1
    })).status, 400);
    for (const oeNumbers of ['OE-1,,OE-2', 'OE-1, oe-1', ['OE-1', 42], null]) {
      assert.equal((await request('/articles', 'POST', {
        serialNumber: 'NEVALJANI-OE', oeNumbers, name: 'Nevaljani OE', manufacturer: 'Primjer', model: 'A', quantity: 1
      })).status, 400);
    }
    const noPrice = await request('/articles', 'POST', {
      serialNumber: 'BEZ-CIJENE-1, BEZ-CIJENE-2', name: 'Bez cijene', manufacturer: 'Primjer', model: 'A', quantity: 2
    });
    assert.equal(noPrice.status, 201);
    assert.equal(noPrice.body.price, null);
    assert.deepEqual(noPrice.body.oeNumbers, []);
    const formattedPrice = await request('/articles', 'POST', {
      serialNumber: 'VISOKA-CIJENA', name: 'Visoka cijena', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1234.56
    });
    assert.equal((await request(`/search?q=${encodeURIComponent('1.234,56 €')}`)).body.articles.some((item) => item._id === formattedPrice.body._id), true);
    const zeroPrice = await request('/articles', 'POST', {
      serialNumber: 'NULA-CIJENA', name: 'Cijena nula', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 0
    });
    assert.equal(zeroPrice.body.price, 0);
    assert.equal((await request('/articles', 'POST', {
      serialNumber: 'NEG-CIJENA', name: 'Negativna cijena', manufacturer: 'Primjer', model: 'A', quantity: 1, price: -1
    })).status, 400);
    const legacyArticle = await Article.collection.insertOne({
      owner: adminUser._id, serialNumber: 'STARI-BROJ', name: 'Stari artikal', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 5, __v: 0
    });
    assert.deepEqual((await request('/articles')).body.find((item) => item._id === String(legacyArticle.insertedId)).serialNumber, ['STARI-BROJ']);
    assert.equal((await request('/articles', 'POST', {
      serialNumber: 'stari-broj', name: 'Sukob starog broja', manufacturer: 'Primjer', model: 'A', quantity: 1
    })).status, 409);
    const updatedLegacy = await request(`/articles/${legacyArticle.insertedId}`, 'PUT', {
      serialNumber: 'STARI-BROJ, NOVI-BROJ', name: 'Stari artikal', manufacturer: 'Primjer', model: 'A', quantity: 1, price: null
    });
    assert.equal(updatedLegacy.status, 200);
    assert.deepEqual(updatedLegacy.body.serialNumber, ['STARI-BROJ', 'NOVI-BROJ']);
    assert.equal(updatedLegacy.body.price, null);
    const sameSerial = await request('/articles', 'POST', {
      serialNumber: ' s.1 ', name: 'Drugi', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    });
    assert.equal(sameSerial.status, 409);
    assert.match(sameSerial.body.message, /serijskim brojem/);
    const sameName = await request('/articles', 'POST', {
      serialNumber: 'S.2', name: ' FILTER ', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    });
    assert.equal(sameName.status, 409);
    assert.match(sameName.body.message, /nazivom/);
    const allowed = await request('/articles', 'POST', {
      serialNumber: 'S.2', oeNumbers: 'OE-456, OE-789', name: 'Drugi', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    });
    assert.equal(allowed.status, 201);
    assert.deepEqual((await request('/search?q=OE-456')).body.articles.map((item) => item._id).sort(), [article._id, allowed.body._id].sort());
    const oldClientUpdate = await request(`/articles/${allowed.body._id}`, 'PUT', {
      serialNumber: 'S.2', name: 'Drugi', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    });
    assert.equal(oldClientUpdate.status, 200);
    assert.deepEqual(oldClientUpdate.body.oeNumbers, ['OE-456', 'OE-789']);
    const clearOe = await request(`/articles/${allowed.body._id}`, 'PUT', {
      serialNumber: 'S.2', oeNumbers: '', name: 'Drugi', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    });
    assert.equal(clearOe.status, 200);
    assert.deepEqual(clearOe.body.oeNumbers, []);
    const updateDuplicate = await request(`/articles/${allowed.body._id}`, 'PUT', {
      serialNumber: 'S.2', name: 'filter', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    });
    assert.equal(updateDuplicate.status, 409);
    assert.match(updateDuplicate.body.message, /nazivom/);
    const simultaneousDuplicates = await Promise.all(['S.3', 'S.4'].map((serialNumber) => request('/articles', 'POST', {
      serialNumber, name: 'Istovremeno', manufacturer: 'Primjer', model: 'A', quantity: 1, price: 1
    })));
    assert.deepEqual(simultaneousDuplicates.map((result) => result.status).sort(), [201, 409]);
    assert.equal((await request(`/clients/${client._id}`, 'PUT', { firstName: 'Ana' })).status, 400);
    assert.equal((await request(`/articles/${article._id}`, 'PUT', { name: 'Filter' })).status, 400);
    assert.equal((await request('/articles', 'POST', {
      serialNumber: 'x', name: 'x', manufacturer: 'x', model: 'x', quantity: -1, price: 1
    })).status, 400);
    assert.equal((await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-30', items: [{ articleId: article._id, quantity: 1 }]
    })).status, 400);
    assert.equal((await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-29', items: [{ articleId: article._id, quantity: 0 }]
    })).status, 400);
    assert.equal((await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-29', items: [{ articleId: article._id, quantity: 6 }]
    })).status, 400);
    assert.equal((await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-29', items: [{ articleId: article._id, quantity: 3 }, { articleId: article._id, quantity: 3 }]
    })).status, 400);
    const empty = (await request('/articles', 'POST', {
      serialNumber: '0', name: 'Nedostupno', manufacturer: 'x', model: 'x', quantity: 0, price: 1
    })).body;
    assert.equal((await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-29', items: [{ articleId: empty._id, quantity: 1 }]
    })).status, 400);
    assert.equal((await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-29',
      items: [{ articleId: article._id, quantity: 1 }, { articleId: empty._id, quantity: 1 }]
    })).status, 400);
    assert.equal((await request('/articles')).body.find((item) => item._id === article._id).quantity, 5);

    const created = await request('/records', 'POST', {
      clientId: client._id, date: '2024-02-29', note: 'Zamjena',
      items: [{ articleId: article._id, quantity: 1 }, { articleId: article._id, quantity: 1 }]
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.items[0].price, 12.5);
    assert.equal(created.body.items[0].serialNumber, 'S.1, S.1-B, S.1-C');
    assert.deepEqual(created.body.items[0].oeNumbers, ['OE-123', 'OE-456']);
    assert.equal(created.body.client.vehicles[0].vin, 'WVW12345678901234');
    assert.equal(created.body.client.vehicles[0].powerKw, 93.5);
    assert.equal(created.body.client.vehicles[0].engineCc, 1968);
    assert.equal(created.body.client.vehicles[0].productionYear, 2021);
    assert.deepEqual(created.body.client.vehicles[0].serviceTypes, ['Veliki servis', 'Ulje i filteri', 'Ostali filteri', 'Kočnice naprijed', 'Kočnice nazad']);
    assert.equal(created.body.client.vehicles[0].serviceDate, '');
    assert.deepEqual(created.body.client.vehicles[0].majorService, { kilometers: 123456, date: '2023-02-11' });
    assert.deepEqual(created.body.client.vehicles[1].minorService, { kilometers: 76543, date: '2024-01-03' });
    for (const [field, kilometers, date] of [['oilAndFilters', 140001, '2022-01-11'], ['otherFilters', 140002, '2022-02-12'],
      ['frontBrakes', 140003, '2022-03-13'], ['rearBrakes', 140004, '2022-04-14']]) {
      assert.deepEqual(created.body.client.vehicles[0][field], { kilometers, date });
    }
    assert.equal(created.body.stockApplied, true);
    const multiName = (await request('/clients', 'POST', {
      firstName: 'Ana Marija', lastName: 'Marić Kovač', phone: '42', address: 'A'
    })).body;
    const multiNameRecord = (await request('/records', 'POST', {
      clientId: multiName._id, date: '2024-01-01', items: [{ articleId: article._id, quantity: 1 }]
    })).body;
    const multiNameSearch = (await request(`/search?q=${encodeURIComponent('Ana Marija Marić')}`)).body;
    assert.equal(multiNameSearch.clients.some((item) => item._id === multiName._id), true);
    assert.equal(multiNameSearch.records.some((item) => item._id === multiNameRecord._id), true);
    assert.equal((await request(`/records/${multiNameRecord._id}`, 'DELETE', { __v: multiNameRecord.__v })).status, 200);
    const oldLinked = await Record.collection.insertOne({
      owner: adminUser._id, clientId: new mongoose.Types.ObjectId(client._id), client: { firstName: 'Stari', lastName: 'Ispis' },
      items: [{ articleId: new mongoose.Types.ObjectId(article._id), name: 'Stari filter', quantity: 1, price: 1 }], date: '2023-01-01'
    });
    for (const query of ['WVW12345678901234', 'OE-456']) {
      assert.equal((await request(`/search?q=${query}`)).body.records.some((item) => item._id === String(oldLinked.insertedId)), true);
    }
    await Record.collection.deleteOne({ _id: oldLinked.insertedId });
    for (const query of ['WVW12345678901234', 'ZG-123-AB', 'Golf', 'OE-456', 'Napomena klijenta',
      'Napomena artikla', 'Zamjena', '29.02.2024.', '29.02', '12,50', '25,00', created.body._id, created.body._id.slice(5, 15)]) {
      const results = await request(`/search?q=${encodeURIComponent(query)}`);
      assert.equal(results.body.records.some((item) => item._id === created.body._id), true, query);
    }
    assert.equal((await request('/search?q=12%2C50')).body.articles.some((item) => item._id === article._id), true);
    const search = (await request('/search?q=Filter')).body;
    assert.equal(search.articles.some((item) => item._id === article._id), true);
    assert.equal(search.records.some((item) => item._id === created.body._id), true);
    assert.equal((await request('/search?q=S.1-B')).body.records.some((item) => item._id === created.body._id), true);
    const noPriceRecord = await request('/records', 'POST', {
      clientId: client._id, date: '2024-06-05', items: [{ articleId: noPrice.body._id, quantity: 1 }]
    });
    assert.equal(noPriceRecord.status, 201);
    assert.equal(noPriceRecord.body.items[0].price, null);
    assert.equal((await request('/search?q=Sx1')).body.articles.length, 0);
    assert.equal((await request('/articles')).body.find((item) => item._id === article._id).quantity, 3);
    assert.equal((await request(`/articles/${article._id}`, 'PUT', {
      serialNumber: 'S.1', name: 'Filter', manufacturer: 'Primjer', model: 'A', quantity: 5, price: 12.5, __v: article.__v
    })).status, 409);

    const concurrent = (await request('/articles', 'POST', {
      serialNumber: 'C', name: 'Konkurentni', manufacturer: 'x', model: 'x', quantity: 3, price: 1
    })).body;
    const order = { clientId: client._id, date: '2024-03-01', items: [{ articleId: concurrent._id, quantity: 3 }] };
    const simultaneous = await Promise.all([request('/records', 'POST', order), request('/records', 'POST', order)]);
    assert.deepEqual(simultaneous.map((result) => result.status).sort(), [201, 400]);
    const remaining = (await request('/articles')).body.find((item) => item._id === concurrent._id);
    assert.equal(remaining.quantity, 0);
    assert.equal((await request('/records?q=Konkurentni')).body.length, 1);
    const editableArticle = (await request('/articles', 'POST', {
      serialNumber: 'E', name: 'Za uređivanje', manufacturer: 'x', model: 'x', quantity: 5, price: 10
    })).body;
    const editPayload = {
      clientId: client._id, date: '2024-04-01', note: 'Prva', items: [{ articleId: editableArticle._id, quantity: 2 }]
    };
    const editable = (await request('/records', 'POST', editPayload)).body;
    const updatedUser = await request('/auth/login', 'POST', { username: 'korisnik', password: 'changed-password-123' }, '');
    assert.equal((await request(`/records/${editable._id}`, 'PUT', { ...editPayload, __v: editable.__v }, updatedUser.cookie)).status, 403);
    assert.equal((await request(`/records/${editable._id}`, 'DELETE', { __v: editable.__v }, updatedUser.cookie)).status, 403);
    const changed = await request(`/records/${editable._id}`, 'PUT', {
      ...editPayload, __v: editable.__v, note: 'Nova', items: [{ articleId: editableArticle._id, quantity: 4 }]
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.record.note, 'Nova');
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 1);
    assert.equal((await request(`/records/${editable._id}`, 'PUT', {
      ...editPayload, __v: editable.__v, items: [{ articleId: editableArticle._id, quantity: 1 }]
    })).status, 409);
    assert.equal((await request(`/records/${editable._id}`, 'PUT', {
      ...editPayload, __v: changed.body.record.__v, items: [{ articleId: editableArticle._id, quantity: 6 }]
    })).status, 400);
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 1);
    const reduced = await request(`/records/${editable._id}`, 'PUT', {
      ...editPayload, __v: changed.body.record.__v, items: [{ articleId: editableArticle._id, quantity: 1 }]
    });
    assert.equal(reduced.status, 200);
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 4);
    assert.equal((await request(`/records/${editable._id}`, 'DELETE', { __v: changed.body.record.__v })).status, 409);
    assert.equal((await request(`/records/${editable._id}`, 'DELETE', { __v: reduced.body.record.__v })).status, 200);
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 5);

    const legacy = await Record.collection.insertOne({
      owner: adminUser._id,
      client: { firstName: 'Stari', lastName: 'Ispis' },
      items: [{ name: 'Za uređivanje', quantity: 2, price: 10 }], date: '2024-05-01', note: '', __v: 0
    });
    assert.equal((await request(`/records/${legacy.insertedId}`, 'DELETE', { __v: 0 })).status, 200);
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 5);
    const legacyForEdit = await Record.collection.insertOne({
      owner: adminUser._id,
      client: { firstName: 'Stari', lastName: 'Ispis' },
      items: [{ name: 'Za uređivanje', quantity: 2, price: 10 }], date: '2024-05-01', note: '', __v: 0
    });
    const editedLegacy = await request(`/records/${legacyForEdit.insertedId}`, 'PUT', {
      ...editPayload, __v: 0, items: [{ articleId: editableArticle._id, quantity: 2 }]
    });
    assert.equal(editedLegacy.status, 200);
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 3);
    assert.equal((await request(`/records/${legacyForEdit.insertedId}`, 'DELETE', { __v: editedLegacy.body.record.__v })).status, 200);
    assert.equal((await request('/articles')).body.find((item) => item._id === editableArticle._id).quantity, 5);

    const missingArticle = (await request('/articles', 'POST', {
      serialNumber: 'D', name: 'Obrisani artikal', manufacturer: 'x', model: 'x', quantity: 1, price: 1
    })).body;
    const missingRecord = (await request('/records', 'POST', {
      clientId: client._id, date: '2024-06-01', items: [{ articleId: missingArticle._id, quantity: 1 }]
    })).body;
    await request(`/articles/${missingArticle._id}`, 'DELETE');
    const removed = await request(`/records/${missingRecord._id}`, 'DELETE', { __v: missingRecord.__v });
    assert.deepEqual(removed.body.missingArticles, ['Obrisani artikal']);
    const overflowArticle = (await request('/articles', 'POST', {
      serialNumber: 'O', name: 'Velika zaliha', manufacturer: 'x', model: 'x', quantity: 1, price: 1
    })).body;
    const overflowRecord = (await request('/records', 'POST', {
      clientId: client._id, date: '2024-06-02', items: [{ articleId: overflowArticle._id, quantity: 1 }]
    })).body;
    assert.equal((await request(`/articles/${overflowArticle._id}`, 'PUT', {
      serialNumber: 'O', name: 'Velika zaliha', manufacturer: 'x', model: 'x',
      quantity: Number.MAX_SAFE_INTEGER, price: 1
    })).status, 200);
    assert.equal((await request(`/records/${overflowRecord._id}`, 'DELETE', { __v: overflowRecord.__v })).status, 400);
    assert.equal((await request('/records?q=Velika%20zaliha')).body.length, 1);
    const updatedClient = await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', company: '', phone: '123', address: 'Ulica 2'
    });
    assert.equal(updatedClient.status, 200);
    assert.equal(updatedClient.body.note, 'Napomena klijenta');
    assert.equal(updatedClient.body.vehicles.length, 2);
    assert.equal(updatedClient.body.vehicles[0].vin, 'WVW12345678901234');
    assert.equal(updatedClient.body.vehicles[0].powerKw, 93.5);
    assert.deepEqual(updatedClient.body.vehicles[0].serviceTypes, ['Veliki servis', 'Ulje i filteri', 'Ostali filteri', 'Kočnice naprijed', 'Kočnice nazad']);
    assert.equal((await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Golf', registration: 'ZG-123-AB', vin: 'WVW12345678901234', powerKw: 93.5, engineCc: 1968, productionYear: 2021,
        serviceTypes: ['Kočnice naprijed'], serviceDate: '', frontBrakes: { kilometers: 140003, date: '2022-03-13' } }]
    })).status, 409);
    assert.equal((await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', company: '', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Golf', registration: 'ZG-123-AB', vin: 'WVW12345678901234', powerKw: 93.5, engineCc: 1968, productionYear: 2021 }]
    })).status, 409);
    assert.equal((await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', company: '', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Golf', registration: 'ZG-123-AB', vin: 'WVW12345678901234' }]
    })).status, 400);
    assert.equal((await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', company: '', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Golf', registration: 'ZG-123-AB' }]
    })).status, 400);
    const clientWithNewNote = await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', company: '', phone: '123', address: 'Ulica 2', note: 'Nova napomena',
      vehicles: [{ name: 'Astra', registration: 'ST-987-CD', vin: 'VIN-ASTRA', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: ['Ulje i filteri', 'Kočnice nazad'], serviceDate: '', majorService: null, minorService: null,
        oilAndFilters: { kilometers: 12345, date: '2024-01-25' }, otherFilters: null, frontBrakes: null,
        rearBrakes: { kilometers: 54321, date: '2024-03-01' } }]
    });
    assert.equal(clientWithNewNote.body.note, 'Nova napomena');
    assert.equal(clientWithNewNote.body.vehicles.length, 1);
    assert.equal(clientWithNewNote.body.vehicles[0].powerKw, 70);
    assert.equal(clientWithNewNote.body.vehicles[0].engineCc, 1600);
    assert.equal(clientWithNewNote.body.vehicles[0].productionYear, 2011);
    assert.deepEqual(clientWithNewNote.body.vehicles[0].serviceTypes, ['Ulje i filteri', 'Kočnice nazad']);
    assert.deepEqual(clientWithNewNote.body.vehicles[0].oilAndFilters, { kilometers: 12345, date: '2024-01-25' });
    assert.deepEqual(clientWithNewNote.body.vehicles[0].rearBrakes, { kilometers: 54321, date: '2024-03-01' });
    assert.equal((await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Astra', registration: 'ST-987-CD', vin: 'VIN-ASTRA', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: ['Mali servis'], serviceDate: '', majorService: null, minorService: null }]
    })).status, 400);
    assert.equal((await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Astra', registration: 'ST-987-CD', vin: 'VIN-ASTRA', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: [], serviceDate: '2024-01-25', majorService: null, minorService: null }]
    })).status, 400);
    const clearedService = await request(`/clients/${client._id}`, 'PUT', {
      firstName: 'Ana', lastName: 'Novo', company: '', phone: '123', address: 'Ulica 2',
      vehicles: [{ name: 'Astra', registration: 'ST-987-CD', vin: 'VIN-ASTRA', powerKw: 70, engineCc: 1600, productionYear: 2011,
        serviceTypes: [], serviceDate: '', majorService: null, minorService: null,
        oilAndFilters: null, otherFilters: null, frontBrakes: null, rearBrakes: null }]
    });
    assert.equal(clearedService.status, 200);
    assert.deepEqual(clearedService.body.vehicles[0].serviceTypes, []);
    assert.equal(clearedService.body.vehicles[0].serviceDate, '');
    assert.equal((await request('/search?q=ZG-123-AB')).body.clients.length, 0);
    const updated = await request(`/articles/${article._id}`, 'PUT', {
      serialNumber: 'S.1', name: 'Novi naziv', manufacturer: 'Primjer', model: 'A', quantity: 3, price: 99, note: 'Nova napomena'
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.note, 'Nova napomena');
    assert.equal((await request(`/clients/${client._id}`, 'DELETE')).status, 204);
    assert.equal((await request(`/articles/${article._id}`, 'DELETE')).status, 204);

    for (const query of ['Ana Anić', 'Servis d.o.o.', 'Filter', 'S.1', 'WVW12345678901234', 'ZG-123-AB', 'OE-456', 'Zamjena', '25,00', '93,5', '1968', '2021', 'Kočnice naprijed', '11.02.2023', '123456', '76543', '11.01.2022', '12.02.2022', '13.03.2022', '14.04.2022', '140001', '140002', '140003', '140004']) {
      const result = await request(`/records?q=${encodeURIComponent(query)}&from=2024-02-29&to=2024-02-29`);
      assert.equal(result.body.length, 1, query);
      assert.equal(result.body[0].client.lastName, 'Anić');
      assert.equal(result.body[0].items[0].price, 12.5);
    }
    assert.equal((await request('/records?q=Sx1')).body.length, 0);
    assert.equal((await request('/records?from=2024-02-29&to=2024-02-29')).body.length, 1);
    assert.equal((await request('/records?from=2024-03-02&to=2024-03-03')).body.length, 0);
    assert.equal((await request('/records?from=2024-03-02&to=2024-03-01')).status, 400);
    assert.equal((await request('/auth/logout', 'POST', {})).status, 204);
    assert.equal((await request('/records')).status, 401);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
