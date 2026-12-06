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

// A llamafarm-companion:// link is untrusted input (any web page can open
// one). It may only PROPOSE a farm: the user confirms the exact origin, the
// link can never enable the terminal harness or pick the workspace, and the
// pairing exchange must not move the connection to another origin.
function pairLinkTarget(rawUrl, currentUrl) {
  const base = normalizeUrl(rawUrl);
  if (!base) return null;
  const origin = originOf(base);
  if (!origin) return null;
  const cur = originOf(normalizeUrl(currentUrl));
  return {
    base,
    origin,
    sameFarm: !!cur && cur === origin,
    replaces: cur && cur !== origin ? cur : '',
  };
}

// URL returned by the farm's pair/exchange endpoint: accepted only when it
// stays on the origin the user confirmed; anything else keeps the confirmed URL.
function sameOriginUrl(confirmedBase, candidate) {
  const c = normalizeUrl(candidate);
  return c && originOf(c) === originOf(confirmedBase) ? c : confirmedBase;
}

module.exports = {
  normalizeUrl, originOf, companionFarmUrl, sessionCookieFrom, effectiveWorkspace,
  pairLinkTarget, sameOriginUrl,
};
