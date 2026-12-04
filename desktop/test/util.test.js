'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeUrl, originOf, companionFarmUrl, sessionCookieFrom } = require('../lib/util');

test('normalizeUrl adds http:// when missing', () => {
  assert.equal(normalizeUrl('100.64.0.5:8199'), 'http://100.64.0.5:8199');
});
test('normalizeUrl keeps https and strips trailing slashes', () => {
  assert.equal(normalizeUrl('https://farm.example.com/'), 'https://farm.example.com');
  assert.equal(normalizeUrl('https://farm.example.com/base///'), 'https://farm.example.com/base');
});
test('normalizeUrl rejects non-http(s) and credentials', () => {
  assert.equal(normalizeUrl('ftp://x'), '');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  assert.equal(normalizeUrl('http://user:pass@host:8199'), '');
  assert.equal(normalizeUrl(''), '');
});
test('originOf extracts origin', () => {
  assert.equal(originOf('http://10.0.0.104:8199/path'), 'http://10.0.0.104:8199');
  assert.equal(originOf('nope'), '');
});
test('sessionCookieFrom reads getSetCookie', () => {
  const res = { headers: { getSetCookie: () => ['a=1; Path=/', 'farm_session=sid123; HttpOnly'] } };
  assert.equal(sessionCookieFrom(res), 'farm_session=sid123');
});
test('sessionCookieFrom falls back to set-cookie splitting', () => {
  const res = { headers: { get: () => 'a=1; Path=/, farm_session=sid456; HttpOnly' } };
  assert.equal(sessionCookieFrom(res), 'farm_session=sid456');
});
test('sessionCookieFrom returns null when absent', () => {
  assert.equal(sessionCookieFrom({ headers: { getSetCookie: () => [] } }), null);
});

test('companionFarmUrl adds the companion boot flag', () => {
  assert.equal(companionFarmUrl('https://farm.example.com'), 'https://farm.example.com/?companion=1');
  assert.equal(companionFarmUrl('https://farm.example.com/base/'), 'https://farm.example.com/base/?companion=1');
  assert.equal(companionFarmUrl('http://localhost:8199'), 'http://localhost:8199/?companion=1');
  assert.equal(companionFarmUrl(''), '');
});
