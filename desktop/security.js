'use strict';
const { streamUrl } = require('./app/core.js');
const dns = require('node:dns');
const net = require('node:net');
function blockedAddress(a) {
  a = String(a).toLowerCase();
  if (net.isIP(a) === 4) {
    const [x,y] = a.split('.').map(Number);
    return x === 0 || x === 127 || (x === 169 && y === 254) || x >= 224;
  }
  if (net.isIP(a) === 6) return a === '::' || a === '::1' || /^fe[89ab]/.test(a) || a.startsWith('ff') || a.startsWith('::ffff:');
  return true;
}
// Check resolved addresses and give the HTTP client the checked addresses, not another DNS lookup.
function checkedLookup(host, opts, cb) {
  dns.lookup(host, { all: true, family: opts.family || 0, hints: opts.hints || 0 }, (err, list) => {
    if (err || !list.length || list.some(x => blockedAddress(x.address))) return cb(err || new Error('Rejected network address'));
    if (opts.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}
function redirect(from, value, allowHttp, hops) {
  if (hops >= 5 || typeof value !== 'string') return null;
  try {
    const target = streamUrl(new URL(value, from).href, allowHttp);
    if (!target || (new URL(from).protocol === 'https:' && new URL(target).protocol !== 'https:')) return null;
    return target;
  } catch { return null; }
}
function icyInterval(value) {
  if (!/^\d+$/.test(String(value || ''))) return 0;
  const n = Number(value); return n > 0 && n <= 512000 ? n : 0;
}
module.exports = { streamUrl, blockedAddress, checkedLookup, redirect, icyInterval };
