require('dotenv').config();
const mongoose = require('mongoose');
const createApp = require('./src/app');
const { bootstrapAdmin } = require('./src/utils/users');
const Article = require('./src/models/Article');
const Client = require('./src/models/Client');
const { prepareClientVinIndex } = require('./src/utils/clientVins');

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI nije postavljen u .env datoteci.');
  }
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 || process.env.SESSION_SECRET === 'PROMIJENI_OVAJ_TAJNI_KLJUC_OD_NAJMANJE_32_ZNAKA') {
    throw new Error('Postavite jedinstveni SESSION_SECRET od najmanje 32 znaka u .env datoteci.');
  }
  const port = process.env.PORT || 3000;
  const host = process.env.HOST || '127.0.0.1';
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    await Article.init();
  } catch (error) {
    if (error.code === 11000) {
      throw new Error('Baza sadrži artikle s istim nazivom ili serijskim brojem. Uklonite duplikate prije pokretanja aplikacije.');
    }
    await prepareClientVinIndex(Client);
    throw error;
  }
  await bootstrapAdmin(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD);
  const app = createApp({
    sessionSecret: process.env.SESSION_SECRET,
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    trustProxy: process.env.TRUST_PROXY === 'true'
  });
  const server = app.listen(port, host, () => {
    console.log(`eMechanic je dostupan na http://${host}:${port}`);
  });
  server.on('error', (error) => {
    console.error('Pokretanje poslužitelja nije uspjelo:', error.message);
    process.exitCode = 1;
    mongoose.disconnect();
  });
}

start().catch((error) => {
  console.error('Pokretanje aplikacije nije uspjelo:', error.message);
  process.exitCode = 1;
  mongoose.disconnect();
});
