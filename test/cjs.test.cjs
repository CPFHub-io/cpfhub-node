const test = require('node:test');
const assert = require('node:assert/strict');
const sdk = require('../dist/index.js');

test('CommonJS build exports the client and errors', () => {
  assert.equal(typeof sdk.CPFHub, 'function');
  assert.equal(typeof sdk.NotFoundError, 'function');
  assert.equal(sdk.default, sdk.CPFHub);
  assert.equal(new sdk.NotFoundError('x', 404).name, 'NotFoundError');
});
