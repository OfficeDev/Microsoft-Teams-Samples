const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadServer(Config) {
  const middleware = () => () => {};
  const app = { set() {}, use() {}, get() {}, post() {}, listen() {} };
  const express = Object.assign(() => app, { static: middleware });
  const modules = {
    express,
    restler: {},
    'body-parser': { json: middleware, urlencoded: middleware },
    'cookie-parser': middleware,
    'express-session': middleware,
    async: {},
    passport: {
      serializeUser() {}, deserializeUser() {}, use() {},
      initialize: middleware, session: middleware
    },
    'passport-github2': { Strategy: function () {} },
    './models/config.js': Config,
    './utils/util.js': {},
    mongoose: { connect: () => Promise.resolve() },
    'node-uuid': { v1: () => 'configuration-id' },
    './models/user.js': function () {},
    config: { get: () => 'test-value' },
    xmlhttprequest: {}
  };
  const context = vm.createContext({
    require(name) {
      assert(Object.hasOwn(modules, name), `Unexpected module: ${name}`);
      return modules[name];
    },
    __dirname: path.join(__dirname, '..'),
    process: { env: { MONGODB_URI: 'mongodb://localhost/test' } },
    console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8'), context);
  return context;
}

function invoke(context, method, ...args) {
  return new Promise((resolve, reject) => {
    context[method](...args, (error, value) => error ? reject(error) : resolve(value));
  });
}

test('existing configurations are returned through promise-based queries', async () => {
  const config = { guid: 'existing-id' };
  const context = loadServer({
    findOne(...args) {
      assert.equal(args.length, 1);
      return { exec: () => Promise.resolve(config) };
    }
  });
  assert.equal(await invoke(context, 'findOrCreateConfig', 'group', 'url', 'repo'), config);
  assert.equal(await invoke(context, 'getGitConfiguration', 'existing-id'), config);
  assert.equal(await invoke(context, 'getConfig', 'group'), config);
});

test('new configurations are saved before returning to the caller', async () => {
  let saved = false;
  class Config {
    static findOne() { return { exec: () => Promise.resolve(null) }; }
    async save() { await Promise.resolve(); saved = true; return this; }
  }
  const context = loadServer(Config);
  const config = await invoke(context, 'findOrCreateConfig', 'group', 'url', 'repo');
  assert.equal(saved, true);
  assert.equal(config.guid, 'configuration-id');
  assert.equal(config.groupName, 'group');
  assert.equal(config.webhookUrl, 'url');
  assert.equal(config.repoName, 'repo');
});

test('query and save failures reach the callback', async () => {
  const failure = new Error('Database operation failed');
  const context = loadServer({ findOne: () => ({ exec: () => Promise.reject(failure) }) });
  await assert.rejects(invoke(context, 'findOrCreateConfig', 'group', 'url', 'repo'), failure);
  await assert.rejects(invoke(context, 'getGitConfiguration', 'id'), failure);
  await assert.rejects(invoke(context, 'getConfig', 'group'), failure);

  class Config {
    static findOne() { return { exec: () => Promise.resolve(null) }; }
    save() { return Promise.reject(failure); }
  }
  await assert.rejects(
    invoke(loadServer(Config), 'findOrCreateConfig', 'group', 'url', 'repo'), failure
  );
});
