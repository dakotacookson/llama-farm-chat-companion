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
  assert.equal(companionFarmUrl('https://farm.example.com'), 'https://farm.example.com/?companion=1&sso=browser');
  assert.equal(companionFarmUrl('https://farm.example.com/base/'), 'https://farm.example.com/base/?companion=1&sso=browser');
  assert.equal(companionFarmUrl('http://localhost:8199'), 'http://localhost:8199/?companion=1&sso=browser');
  assert.equal(companionFarmUrl(''), '');
});

const { pairLinkTarget, sameOriginUrl } = require('../lib/util');
test('pairLinkTarget validates the proposed farm and flags replacement', () => {
  assert.equal(pairLinkTarget('javascript:alert(1)', ''), null);
  assert.equal(pairLinkTarget('', 'https://farm:8199'), null);
  const fresh = pairLinkTarget('https://farm.lan:8199/', '');
  assert.equal(fresh.origin, 'https://farm.lan:8199');
  assert.equal(fresh.sameFarm, false);
  assert.equal(fresh.replaces, '');
  const same = pairLinkTarget('https://farm.lan:8199', 'https://farm.lan:8199');
  assert.equal(same.sameFarm, true);
  const other = pairLinkTarget('https://evil.example:8199', 'https://farm.lan:8199');
  assert.equal(other.sameFarm, false);
  assert.equal(other.replaces, 'https://farm.lan:8199');
});
test('sameOriginUrl refuses a pair exchange that moves to another origin', () => {
  const base = 'https://farm.lan:8199';
  assert.equal(sameOriginUrl(base, 'https://farm.lan:8199/x'), 'https://farm.lan:8199/x');
  assert.equal(sameOriginUrl(base, 'https://evil.example:8199'), base);
  assert.equal(sameOriginUrl(base, 'http://farm.lan:8199'), base);
  assert.equal(sameOriginUrl(base, undefined), base);
});

test('ssoBrowserUrl sends the farm SSO start link to the browser with the hand-off page', () => {
  const { ssoBrowserUrl } = require('../lib/util');
  const base = 'https://farm.example:8199';
  assert.equal(
    ssoBrowserUrl(base, 'https://farm.example:8199/api/auth/sso/google/start?next=%2F'),
    'https://farm.example:8199/api/auth/sso/google/start?next=%2Fcompanion%2Fsso-done');
  // other farm pages, other sites and look-alike paths are left alone
  assert.equal(ssoBrowserUrl(base, 'https://farm.example:8199/api/auth/sso/google/callback'), '');
  assert.equal(ssoBrowserUrl(base, 'https://farm.example:8199/'), '');
  assert.equal(ssoBrowserUrl(base, 'https://evil.example/api/auth/sso/google/start'), '');
  assert.equal(ssoBrowserUrl(base, 'https://farm.example:8199/api/auth/sso/../x/start'), '');
  assert.equal(ssoBrowserUrl('', 'https://farm.example:8199/api/auth/sso/google/start'), '');
  assert.equal(ssoBrowserUrl(base, 'not a url'), '');
});
