const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const { test } = require('node:test');
const vm = require('node:vm');
const jwt = require('jsonwebtoken');
const serialize = require('serialize-javascript');
const async = require('async');

test('async mapValues does not turn an own __proto__ key into a prototype', async () => {
    const input = JSON.parse('{"__proto__":{"polluted":true},"team":"engineering"}');
    const result = await new Promise((resolve, reject) => {
        async.mapValues(input, (value, key, callback) => callback(null, value), (error, values) => {
            if (error) reject(error);
            else resolve(values);
        });
    });

    assert.equal(Object.getPrototypeOf(result), Object.prototype);
    assert.equal(result.polluted, undefined);
    assert.equal(result.team, 'engineering');
});

test('JWT verification accepts RSA keys but rejects DSA keys for RS256', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const token = jwt.sign({ sub: 'teams-user' }, rsa.privateKey, { algorithm: 'RS256' });
    assert.equal(jwt.verify(token, rsa.publicKey, { algorithms: ['RS256'] }).sub, 'teams-user');

    const dsa = generateKeyPairSync('dsa', { modulusLength: 1024, divisorLength: 160 });
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'teams-user' })).toString('base64url');
    const input = `${header}.${payload}`;
    const signature = sign('sha256', Buffer.from(input), dsa.privateKey).toString('base64url');
    assert.throws(
        () => jwt.verify(`${input}.${signature}`, dsa.publicKey, { algorithms: ['RS256'] }),
        /Unknown key type "dsa"/
    );
});

test('serialization escapes overridden RegExp flags instead of evaluating them', () => {
    const expression = /teams/;
    const flags = '"+(globalThis.injected=true)+"';
    Object.defineProperty(expression, 'flags', { value: flags });
    const output = serialize({ expression });
    const context = {};
    assert.throws(() => vm.runInNewContext(`(${output})`, context), /Invalid flags/);
    assert.equal(context.injected, undefined);
});

test('serialization rejects malformed Date strings and preserves ordinary values', () => {
    const date = new Date('2026-01-01T00:00:00.000Z');
    date.toISOString = () => '"+(globalThis.injected=true)+"';
    assert.throws(() => serialize({ date }), /Invalid Date ISO string/);

    const ordinary = { date: new Date('2026-01-01T00:00:00.000Z'), expression: /teams/gi };
    const restored = vm.runInNewContext(`(${serialize(ordinary)})`);
    assert.equal(restored.date.toISOString(), ordinary.date.toISOString());
    assert.equal(restored.expression.source, ordinary.expression.source);
    assert.equal(restored.expression.flags, ordinary.expression.flags);
});
