'use strict';

function normalizeUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Reject non-http(s) schemes and dangerous URL schemes explicitly.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !/^https?:\/\//i.test(s)) return '';
  if (/^(javascript|data|file|ftp|mailto|blob):/i.test(s)) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (u.username || u.password) return '';
    return u.origin + (u.pathname.replace(/\/+$/, '') || '');
  } catch (_) {
    return '';
  }
}

function originOf(url) {
  try { return new URL(url).origin; } catch (_) { return ''; }
}

// Farm URL for companion clients: the ?companion=1 flag makes the farm boot
// straight into the Harness instead of flashing the dashboard first.
function companionFarmUrl(base) {
  const b = normalizeUrl(base);
  if (!b) return '';
  return b + '/?companion=1';
}

function sessionCookieFrom(res) {
  let raw = [];
  try {
    if (res && res.headers && typeof res.headers.getSetCookie === 'function') {
      raw = res.headers.getSetCookie();
    } else if (res && res.headers && typeof res.headers.get === 'function') {
      raw = String(res.headers.get('set-cookie') || '').split(/,(?=\s*[^;=]+=)/);
    }
  } catch (_) {}
  const hit = (raw || [])
    .map((c) => String(c).trim())
    .find((c) => c.includes('farm_session='));
  return hit ? hit.split(';')[0].trim() : null;
}

function effectiveWorkspace(workspace, home) {
  const raw = String(workspace || "").trim();
  const base = String(home || "");
  if (!raw) return base;
  return require("path").isAbsolute(raw) ? raw : require("path").resolve(base, raw);
}

module.exports = { normalizeUrl, originOf, companionFarmUrl, sessionCookieFrom, effectiveWorkspace };
