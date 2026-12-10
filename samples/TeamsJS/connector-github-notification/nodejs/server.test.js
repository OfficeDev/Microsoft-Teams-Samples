const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

function loadServer({ findOne, save, connect = () => Promise.resolve() } = {}) {
  const routes = {};
  const events = [];
  const errors = [];
  const process = { env: { MONGODB_URI: 'mongodb://localhost/test' } };
  class Config {
    static findOne(filter) {
      return { exec: () => findOne(filter) };
    }

    save() {
      return save(this);
    }
  }
  const app = {
    set() {},
    use() {},
    get() {},
    post(route, handler) { routes[route] = handler; },
    listen() { events.push('listen'); }
  };
  const express = () => app;
  express.static = () => {};
  const modules = {
    express,
    restler: { postJson() { events.push('post'); return { on() {} }; } },
    'body-parser': { json() {}, urlencoded() {} },
    'cookie-parser': () => {},
    'express-session': () => {},
    async: {},
    passport: { serializeUser() {}, deserializeUser() {}, use() {}, initialize() {}, session() {} },
    'passport-github2': { Strategy: function () {} },
    './models/config.js': Config,
    './models/user.js': function () {},
    './utils/util.js': { createWelcomeMessage() {} },
    mongoose: { connect },
    'node-uuid': { v1: () => 'test-guid' },
    config: { get: () => 'https://example.invalid' },
    xmlhttprequest: { XMLHttpRequest: function () {} }
  };
  const context = vm.createContext({
    require(name) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected module: ${name}`);
      return modules[name];
    },
    __dirname,
    process,
    console: { log() {}, error(...args) { errors.push(args); } }
  });
  vm.runInContext(source, context);
  return { context, routes, events, errors, process };
}

function findOrCreate(context) {
  return new Promise((resolve, reject) => {
    context.findOrCreateConfig('team', 'https://example.invalid/webhook', 'repo', (error, config) => {
      if (error) reject(error);
      else resolve(config);
    });
  });
}

test('configuration creation waits for the promise-based save', async () => {
  let finishSave;
  let saved;
  const { context } = loadServer({
    findOne: async (filter) => {
      assert.equal(filter.guid, 'test-guid');
      return null;
    },
    save: (config) => {
      saved = config;
      return new Promise((resolve) => { finishSave = () => resolve(config); });
    }
  });
  let completed = false;
  const result = findOrCreate(context).then((config) => { completed = true; return config; });
  await new Promise(setImmediate);
  assert.equal(completed, false);
  assert.equal(saved.groupName, 'team');
  assert.equal(saved.webhookUrl, 'https://example.invalid/webhook');
  assert.equal(saved.repoName, 'repo');
  finishSave();
  assert.equal(await result, saved);
});

test('an existing configuration is returned without saving', async () => {
  const existing = { guid: 'test-guid' };
  const { context } = loadServer({
    findOne: async () => existing,
    save: () => assert.fail('Unexpected save')
  });
  assert.equal(await findOrCreate(context), existing);
});

test('query and save failures reach the configuration callback', async () => {
  const error = new Error('Database operation failed');
  for (const findOne of [() => Promise.reject(error), async () => null]) {
    const { context } = loadServer({ findOne, save: () => Promise.reject(error) });
    await assert.rejects(findOrCreate(context), (actual) => actual === error);
  }
});

test('configuration lookups return results and propagate rejected queries', async () => {
  const existing = { guid: 'test-guid' };
  const error = new Error('Query failed');
  for (const method of ['getGitConfiguration', 'getConfig']) {
    for (const outcome of [existing, null, error]) {
      const { context } = loadServer({
        findOne: (filter) => {
          assert.equal(Object.values(filter)[0], 'test-guid');
          return outcome === error ? Promise.reject(error) : Promise.resolve(outcome);
        }
      });
      const result = new Promise((resolve, reject) => {
        context[method]('test-guid', (error, config) => error ? reject(error) : resolve(config));
      });
      if (outcome === error) await assert.rejects(result, (actual) => actual === error);
      else assert.equal(await result, outcome);
    }
  }
});

test('failed configuration saves reach Express without posting a welcome message', async () => {
  const error = new Error('Save failed');
  const { routes, events } = loadServer({
    findOne: async () => null,
    save: () => Promise.reject(error)
  });
  const forwarded = new Promise((resolve) => {
    routes['/config']({ body: { selectpicker: 'repo' }, session: {} }, {}, resolve);
  });
  assert.equal(await forwarded, error);
  assert.equal(events.includes('post'), false);
});

test('notification lookups forward errors and return 404 for missing configurations', async () => {
  const error = new Error('Query failed');
  const request = { query: { id: 'test-guid' }, body: { pull_request: {} } };
  const failed = loadServer({ findOne: () => Promise.reject(error) });
  assert.equal(await new Promise((resolve) => {
    failed.routes['/notify'](request, {}, resolve);
  }), error);

  const missing = loadServer({ findOne: async () => null });
  assert.equal(await new Promise((resolve) => {
    missing.routes['/notify'](request, { sendStatus: resolve }, assert.fail);
  }), 404);
});

test('the server waits for MongoDB and reports connection failures', async () => {
  let connected;
  const pending = loadServer({
    connect: () => new Promise((resolve) => { connected = resolve; })
  });
  assert.equal(pending.events.includes('listen'), false);
  connected();
  await new Promise(setImmediate);
  assert.equal(pending.events.includes('listen'), true);

  const error = new Error('Connection failed');
  const failed = loadServer({ connect: () => Promise.reject(error) });
  await new Promise(setImmediate);
  assert.equal(failed.events.includes('listen'), false);
  assert.equal(failed.process.exitCode, 1);
  assert.equal(failed.errors[0][1], error);
});
