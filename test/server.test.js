const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../server'), 'utf8');

for (const host of [undefined, '127.0.0.1']) {
  test(`server sluša na ${host || 'svim IPv4 adresama'}`, async () => {
    let server;
    const logs = [];
    const env = {
      MONGODB_URI: 'mongodb://test/emechanic',
      SESSION_SECRET: 'test-session-secret-with-at-least-32-characters',
      PORT: '8080',
      ...(host ? { HOST: host } : {})
    };
    const listening = new Promise((resolve, reject) => {
      const dependencies = {
        dotenv: { config() {} },
        mongoose: { async connect() {}, async disconnect() {} },
        './src/utils/users': { async bootstrapAdmin() {} },
        './src/utils/prepareOwnership': { async prepareOwnership() {} },
        './src/app': () => ({
          listen(port, address, callback) {
            assert.equal(port, '8080');
            server = http.createServer((req, res) => res.end('ready'));
            server.once('error', reject);
            server.listen(0, address, () => {
              callback();
              resolve();
            });
            return server;
          }
        })
      };
      vm.runInNewContext(source, {
        require(name) {
          assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
          return dependencies[name];
        },
        process: { env },
        console: { log: (message) => logs.push(message), error: reject }
      }, { filename: 'server.js' });
    });
    try {
      await listening;
      assert.equal(server.address().address, host || '0.0.0.0');
      const response = await fetch(`http://127.0.0.1:${server.address().port}`);
      assert.equal(response.status, 200);
      assert.equal(await response.text(), 'ready');
      assert.equal(logs.length, 1);
    } finally {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
    }
  });
}
