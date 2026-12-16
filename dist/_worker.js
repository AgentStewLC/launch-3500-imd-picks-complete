// Shared, read-only Pages endpoint. Only these senior competitions can reach the free provider.
const competitions = new Set(["20371", "20372", "190921"]);
const DAY = 86400000;
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const reply = (body, status, seconds) => Response.json(body, { status, headers: { "Cache-Control": "public, max-age=" + seconds } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/pepe-run/practice") return freeScores(request, env, url);
    if (url.pathname === "/api/checkout/direct-uniswap") {
      return Response.json({ available: request.method === "GET" }, {
        status: request.method === "GET" ? 200 : 405,
        headers: { "Cache-Control": "private, no-store", "Allow": "GET" }
      });
    }
    if (!url.pathname.startsWith("/api/fixtures/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET" || url.search) return reply({ error: "Invalid request" }, 400, 60);
    const parts = /^\/api\/fixtures\/(\d+)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(url.pathname);
    if (!parts || !competitions.has(parts[1])) return reply({ error: "Unknown competition" }, 404, 60);
    const now = Date.now(), today = isoDay(now);
    const day = parts[2], from = day || today;
    const time = Date.parse(from + "T00:00:00Z");
    if (!Number.isFinite(time) || isoDay(time) !== from || from < isoDay(now - 7 * DAY) || from > isoDay(now + 28 * DAY))
      return reply({ error: "Outside provider coverage" }, 422, 300);
    const key = new Request(url.origin + url.pathname + "?cacheDay=" + today);
    const cached = await caches.default.match(key);
    if (cached) return cached;
    const query = new URLSearchParams({ tournament_id: parts[1], from, to: isoDay(time + (day ? 1 : 14) * DAY), limit: day ? "20" : "4" });
    let response;
    try {
      const read = () => fetch("https://sportsevents24.com/api/v1/events?" + query, { signal: AbortSignal.timeout(8000) });
      let upstream = await read();
      let page = upstream.ok ? await upstream.json() : null;
      if (!day && page?.nextCursor && Array.isArray(page.data) && page.data.length && page.data.every(row => Date.parse(row.startsAt) <= now)) {
        query.set("from", isoDay(now + DAY));
        upstream = await read();
        page = upstream.ok ? await upstream.json() : null;
      }
      if (!upstream.ok) {
        const retry = Number(upstream.headers.get("Retry-After"));
        response = reply({ error: "Fixture feed unavailable" }, 503, upstream.status === 429 ? Math.max(600, Math.min(retry || 3600, 86400)) : 120);
      } else {
        if (!Array.isArray(page.data)) throw Error("Invalid fixture feed");
        response = reply({ data: page.data.filter(row => row.tournamentId === Number(parts[1])), partial: !!page.nextCursor,
          checkedAt: new Date(now).toISOString() }, 200, day ? 600 : 86400);
      }
    } catch { response = reply({ error: "Fixture feed unavailable" }, 503, 120); }
    ctx.waitUntil(caches.default.put(key, response.clone()));
    return response;
  }
};

// Free practice only. No wallet, IMD, paid verifier, secret signers, or transfers.
const freeWeek = t => Math.floor((t-331200000)/604800000);
const freeReply = (body,status=200) => Response.json(body,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'
}});
let readyScores;
const practiceBursts = new Map();
async function digestFree(value) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function modestTraffic(request,now) {
  // Short in-memory burst limiter. No client IP is written to the database.
  const ip=request.headers.get('CF-Connecting-IP') || 'local';
  if(practiceBursts.size>=2048) practiceBursts.clear();
  const prev=practiceBursts.get(ip);
  if(!prev || now>=prev.until) {practiceBursts.set(ip,{count:1,until:now+60000});return true;}
  return ++prev.count<=12;
}
async function freeScores(request,env,url) {
  // Only the game's public origin may read or publish to this board.
  // Older preview builds have their own table and cannot submit practice results here.
  if (url.origin !== 'https://play.imdpicks.com') return freeReply({error:'NOT_FOUND'},404);
  const db=env.PEPE_PRACTICE;
  const now=Date.now(), week=freeWeek(now), end=331200000+(week+1)*604800000;
  const method=request.method;
  if(url.search || !['GET','POST'].includes(method)) return freeReply({error:'METHOD'},405);
  if (!db) return freeReply({error:'OFFLINE'},503);
  let change;
  if (method==='POST') {
    if(request.headers.get('Origin')!==url.origin ||
       (request.headers.has('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site')!=='same-origin')) return freeReply({error:'ORIGIN'},403);
    if(!modestTraffic(request,now)) return freeReply({error:'SLOW_DOWN'},429);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||'')) return freeReply({error:'FORMAT'},415);
    const length=Number(request.headers.get('Content-Length'));
    if(!Number.isSafeInteger(length)||length<2||length>24576) return freeReply({error:'LENGTH'},413);
    let body;
    try {body=JSON.parse(await request.text());}catch{return freeReply({error:'FORMAT'},400);}
    if(!body||typeof body.key!=='string'||!/^[a-f0-9]{64}$/.test(body.key))return freeReply({error:'KEY'},400);
    const player=await digestFree('practice:'+week+':'+body.key);
    if(body.remove===true) change={player,remove:true};
    else {
      if(body.week!==week)return freeReply({error:'WEEK'},409);
      if(typeof body.name!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,15}$/.test(body.name)||
         /^(0x|admin|support|moderator|official|peperun|imdpicks)/i.test(body.name))return freeReply({error:'NAME'},400);
      if(!Number.isInteger(body.seed)||body.seed<0||body.seed>4294967295||typeof body.inputs!=='string')return freeReply({error:'RUN'},400);
      try {
        // Free scores never accept a submitted distance or a client-supplied state.
        const inputs=practiceEngine.decodeInputs(body.inputs,practiceEngine.MAX_RUN_TICKS);
        const run=practiceEngine.replay(body.seed,false,inputs);
        if(run.trailingInputs||run.state.alive||run.ticks!==inputs.length)throw Error('Incomplete');
        const meters=Math.floor(run.state.distanceMm/1000);
        if(!Number.isSafeInteger(meters)||meters<=0)throw Error('Distance');
        change={player,meters,name:body.name,replay:await digestFree(week+':'+body.seed+':'+body.inputs)};
      } catch {return freeReply({error:'RUN'},400);}
    }
  }
  try {
    if(!readyScores) readyScores=db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS play_practice_v1 (week INTEGER NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, meters INTEGER NOT NULL, replay TEXT NOT NULL, posted INTEGER NOT NULL, PRIMARY KEY(week,player), UNIQUE(week,name), UNIQUE(week,replay))'),
      db.prepare('CREATE INDEX IF NOT EXISTS play_weekly_best_v1 ON play_practice_v1(week,meters DESC,posted ASC)')
    ]).catch(err=>{readyScores=null;throw err;});
    await readyScores;
    let best;
    if(change) {
      if(change.remove) {
        await db.prepare('DELETE FROM play_practice_v1 WHERE week=? AND player=?').bind(week,change.player).run();
      } else {
        // A new name never grants another spot. Keep the best result and its original timestamp.
        const result=await db.prepare(
          'INSERT INTO play_practice_v1(week,player,name,meters,replay,posted) VALUES(?,?,?,?,?,?) '+
          'ON CONFLICT(week,player) DO UPDATE SET name=excluded.name, '+
          'replay=CASE WHEN excluded.meters>meters THEN excluded.replay ELSE replay END, '+
          'posted=CASE WHEN excluded.meters>meters THEN excluded.posted ELSE posted END, '+
          'meters=MAX(meters,excluded.meters) RETURNING meters'
        ).bind(week,change.player,change.name,change.meters,change.replay,now).first();
        best=result.meters;
      }
      // Bounded cleanup after rollover. No replay, device key or wallet address is stored in clear.
      await db.prepare('DELETE FROM play_practice_v1 WHERE rowid IN (SELECT rowid FROM play_practice_v1 WHERE week < ? LIMIT 10)').bind(week).run().catch(()=>{});
    }
    const {results}=await db.prepare('SELECT name,meters FROM play_practice_v1 WHERE week=? ORDER BY meters DESC,posted ASC LIMIT 25').bind(week).all();
    let rank=0;
    const rows=results.map(({name,meters},i)=>{
      if(i===0 || meters!==results[i-1].meters)rank=i+1;
      return {rank,name,meters};
    });
    const data={week,end,rows};
    return freeReply({...data,best});
  } catch(error) {
    const reason=String(error?.message||'');
    if(/UNIQUE constraint failed.*\.name/i.test(reason)) return freeReply({error:'TAKEN'},409);
    if(/UNIQUE constraint failed.*\.replay/i.test(reason)) return freeReply({error:'REPEAT'},409);
    return freeReply({error:'OFFLINE'},503);
  }
}

// PEPE RUN practice verifier. Rebuild with tools/pepe-scores/build.mjs.
/*
The MIT License (MIT)

Copyright (c) 2022 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
const practiceEngine = (()=>{
const U64=(()=>{
/**
 * Internal helpers for u64. BigUint64Array is too slow as per 2025, so we implement it using Uint32Array.
 * @todo re-check https://issues.chromium.org/issues/42212588
 * @module
 */
const U32_MASK64 = /* @__PURE__ */ BigInt(2 ** 32 - 1);
const _32n = /* @__PURE__ */ BigInt(32);
function fromBig(n, le = false) {
    if (le)
        return { h: Number(n & U32_MASK64), l: Number((n >> _32n) & U32_MASK64) };
    return { h: Number((n >> _32n) & U32_MASK64) | 0, l: Number(n & U32_MASK64) | 0 };
}
function split(lst, le = false) {
    const len = lst.length;
    let Ah = new Uint32Array(len);
    let Al = new Uint32Array(len);
    for (let i = 0; i < len; i++) {
        const { h, l } = fromBig(lst[i], le);
        [Ah[i], Al[i]] = [h, l];
    }
    return [Ah, Al];
}
const toBig = (h, l) => (BigInt(h >>> 0) << _32n) | BigInt(l >>> 0);
// for Shift in [0, 32)
const shrSH = (h, _l, s) => h >>> s;
const shrSL = (h, l, s) => (h << (32 - s)) | (l >>> s);
// Right rotate for Shift in [1, 32)
const rotrSH = (h, l, s) => (h >>> s) | (l << (32 - s));
const rotrSL = (h, l, s) => (h << (32 - s)) | (l >>> s);
// Right rotate for Shift in (32, 64), NOTE: 32 is special case.
const rotrBH = (h, l, s) => (h << (64 - s)) | (l >>> (s - 32));
const rotrBL = (h, l, s) => (h >>> (s - 32)) | (l << (64 - s));
// Right rotate for shift===32 (just swaps l&h)
const rotr32H = (_h, l) => l;
const rotr32L = (h, _l) => h;
// Left rotate for Shift in [1, 32)
const rotlSH = (h, l, s) => (h << s) | (l >>> (32 - s));
const rotlSL = (h, l, s) => (l << s) | (h >>> (32 - s));
// Left rotate for Shift in (32, 64), NOTE: 32 is special case.
const rotlBH = (h, l, s) => (l << (s - 32)) | (h >>> (64 - s));
const rotlBL = (h, l, s) => (h << (s - 32)) | (l >>> (64 - s));
// JS uses 32-bit signed integers for bitwise operations which means we cannot
// simple take carry out of low bit sum by shift, we need to use division.
function add(Ah, Al, Bh, Bl) {
    const l = (Al >>> 0) + (Bl >>> 0);
    return { h: (Ah + Bh + ((l / 2 ** 32) | 0)) | 0, l: l | 0 };
}
// Addition with more than 2 elements
const add3L = (Al, Bl, Cl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0);
const add3H = (low, Ah, Bh, Ch) => (Ah + Bh + Ch + ((low / 2 ** 32) | 0)) | 0;
const add4L = (Al, Bl, Cl, Dl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0);
const add4H = (low, Ah, Bh, Ch, Dh) => (Ah + Bh + Ch + Dh + ((low / 2 ** 32) | 0)) | 0;
const add5L = (Al, Bl, Cl, Dl, El) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0) + (El >>> 0);
const add5H = (low, Ah, Bh, Ch, Dh, Eh) => (Ah + Bh + Ch + Dh + Eh + ((low / 2 ** 32) | 0)) | 0;
// prettier-ignore

// prettier-ignore
const u64 = {
    fromBig, split, toBig,
    shrSH, shrSL,
    rotrSH, rotrSL, rotrBH, rotrBL,
    rotr32H, rotr32L,
    rotlSH, rotlSL, rotlBH, rotlBL,
    add, add3L, add3H, add4L, add4H, add5H, add5L,
};

return {rotlBH,rotlBL,rotlSH,rotlSL,split};
})();
const Util=(()=>{
/**
 * Utilities for hex, bytes, CSPRNG.
 * @module
 */
/*! noble-hashes - MIT License (c) 2022 Paul Miller (paulmillr.com) */
// We use WebCrypto aka globalThis.crypto, which exists in browsers and node.js 16+.
// node.js versions earlier than v19 don't declare it in global scope.
// For node.js, package.json#exports field mapping rewrites import
// from `crypto` to `cryptoNode`, which imports native module.
// Makes the utils un-importable in browsers without a bundler.
// Once node.js 18 is deprecated (2025-04-30), we can just drop the import.
const crypto = globalThis.crypto; // vendored: was '@noble/hashes/crypto'
/** Checks if something is Uint8Array. Be careful: nodejs Buffer will return true. */
function isBytes(a) {
    return a instanceof Uint8Array || (ArrayBuffer.isView(a) && a.constructor.name === 'Uint8Array');
}
/** Asserts something is positive integer. */
function anumber(n) {
    if (!Number.isSafeInteger(n) || n < 0)
        throw new Error('positive integer expected, got ' + n);
}
/** Asserts something is Uint8Array. */
function abytes(b, ...lengths) {
    if (!isBytes(b))
        throw new Error('Uint8Array expected');
    if (lengths.length > 0 && !lengths.includes(b.length))
        throw new Error('Uint8Array expected of length ' + lengths + ', got length=' + b.length);
}
/** Asserts something is hash */
function ahash(h) {
    if (typeof h !== 'function' || typeof h.create !== 'function')
        throw new Error('Hash should be wrapped by utils.createHasher');
    anumber(h.outputLen);
    anumber(h.blockLen);
}
/** Asserts a hash instance has not been destroyed / finished */
function aexists(instance, checkFinished = true) {
    if (instance.destroyed)
        throw new Error('Hash instance has been destroyed');
    if (checkFinished && instance.finished)
        throw new Error('Hash#digest() has already been called');
}
/** Asserts output is properly-sized byte array */
function aoutput(out, instance) {
    abytes(out);
    const min = instance.outputLen;
    if (out.length < min) {
        throw new Error('digestInto() expects output buffer of length at least ' + min);
    }
}
/** Cast u8 / u16 / u32 to u8. */
function u8(arr) {
    return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
/** Cast u8 / u16 / u32 to u32. */
function u32(arr) {
    return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
/** Zeroize a byte array. Warning: JS provides no guarantees. */
function clean(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
        arrays[i].fill(0);
    }
}
/** Create DataView of an array for easy byte-level manipulation. */
function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
/** The rotate right (circular right shift) operation for uint32 */
function rotr(word, shift) {
    return (word << (32 - shift)) | (word >>> shift);
}
/** The rotate left (circular left shift) operation for uint32 */
function rotl(word, shift) {
    return (word << shift) | ((word >>> (32 - shift)) >>> 0);
}
/** Is current platform little-endian? Most are. Big-Endian platform: IBM */
const isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44)();
/** The byte swap operation for uint32 */
function byteSwap(word) {
    return (((word << 24) & 0xff000000) |
        ((word << 8) & 0xff0000) |
        ((word >>> 8) & 0xff00) |
        ((word >>> 24) & 0xff));
}
/** Conditionally byte swap if on a big-endian platform */
const swap8IfBE = isLE
    ? (n) => n
    : (n) => byteSwap(n);
/** @deprecated */
const byteSwapIfBE = swap8IfBE;
/** In place byte swap for Uint32Array */
function byteSwap32(arr) {
    for (let i = 0; i < arr.length; i++) {
        arr[i] = byteSwap(arr[i]);
    }
    return arr;
}
const swap32IfBE = isLE
    ? (u) => u
    : byteSwap32;
// Built-in hex conversion https://caniuse.com/mdn-javascript_builtins_uint8array_fromhex
const hasHexBuiltin = /* @__PURE__ */ (() => 
// @ts-ignore
typeof Uint8Array.from([]).toHex === 'function' && typeof Uint8Array.fromHex === 'function')();
// Array where index 0xf0 (240) is mapped to string 'f0'
const hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
/**
 * Convert byte array to hex string. Uses built-in function, when available.
 * @example bytesToHex(Uint8Array.from([0xca, 0xfe, 0x01, 0x23])) // 'cafe0123'
 */
function bytesToHex(bytes) {
    abytes(bytes);
    // @ts-ignore
    if (hasHexBuiltin)
        return bytes.toHex();
    // pre-caching improves the speed 6x
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
        hex += hexes[bytes[i]];
    }
    return hex;
}
// We use optimized technique to convert hex string to byte array
const asciis = { _0: 48, _9: 57, A: 65, F: 70, a: 97, f: 102 };
function asciiToBase16(ch) {
    if (ch >= asciis._0 && ch <= asciis._9)
        return ch - asciis._0; // '2' => 50-48
    if (ch >= asciis.A && ch <= asciis.F)
        return ch - (asciis.A - 10); // 'B' => 66-(65-10)
    if (ch >= asciis.a && ch <= asciis.f)
        return ch - (asciis.a - 10); // 'b' => 98-(97-10)
    return;
}
/**
 * Convert hex string to byte array. Uses built-in function, when available.
 * @example hexToBytes('cafe0123') // Uint8Array.from([0xca, 0xfe, 0x01, 0x23])
 */
function hexToBytes(hex) {
    if (typeof hex !== 'string')
        throw new Error('hex string expected, got ' + typeof hex);
    // @ts-ignore
    if (hasHexBuiltin)
        return Uint8Array.fromHex(hex);
    const hl = hex.length;
    const al = hl / 2;
    if (hl % 2)
        throw new Error('hex string expected, got unpadded hex of length ' + hl);
    const array = new Uint8Array(al);
    for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
        const n1 = asciiToBase16(hex.charCodeAt(hi));
        const n2 = asciiToBase16(hex.charCodeAt(hi + 1));
        if (n1 === undefined || n2 === undefined) {
            const char = hex[hi] + hex[hi + 1];
            throw new Error('hex string expected, got non-hex character "' + char + '" at index ' + hi);
        }
        array[ai] = n1 * 16 + n2; // multiply first octet, e.g. 'a3' => 10*16+3 => 160 + 3 => 163
    }
    return array;
}
/**
 * There is no setImmediate in browser and setTimeout is slow.
 * Call of async fn will return Promise, which will be fullfiled only on
 * next scheduler queue processing step and this is exactly what we need.
 */
const nextTick = async () => { };
/** Returns control to thread each 'tick' ms to avoid blocking. */
async function asyncLoop(iters, tick, cb) {
    let ts = Date.now();
    for (let i = 0; i < iters; i++) {
        cb(i);
        // Date.now() is not monotonic, so in case if clock goes backwards we return return control too
        const diff = Date.now() - ts;
        if (diff >= 0 && diff < tick)
            continue;
        await nextTick();
        ts += diff;
    }
}
/**
 * Converts string to bytes using UTF8 encoding.
 * @example utf8ToBytes('abc') // Uint8Array.from([97, 98, 99])
 */
function utf8ToBytes(str) {
    if (typeof str !== 'string')
        throw new Error('string expected');
    return new Uint8Array(new TextEncoder().encode(str)); // https://bugzil.la/1681809
}
/**
 * Converts bytes to string using UTF8 encoding.
 * @example bytesToUtf8(Uint8Array.from([97, 98, 99])) // 'abc'
 */
function bytesToUtf8(bytes) {
    return new TextDecoder().decode(bytes);
}
/**
 * Normalizes (non-hex) string or Uint8Array to Uint8Array.
 * Warning: when Uint8Array is passed, it would NOT get copied.
 * Keep in mind for future mutable operations.
 */
function toBytes(data) {
    if (typeof data === 'string')
        data = utf8ToBytes(data);
    abytes(data);
    return data;
}
/**
 * Helper for KDFs: consumes uint8array or string.
 * When string is passed, does utf8 decoding, using TextDecoder.
 */
function kdfInputToBytes(data) {
    if (typeof data === 'string')
        data = utf8ToBytes(data);
    abytes(data);
    return data;
}
/** Copies several Uint8Arrays into one. */
function concatBytes(...arrays) {
    let sum = 0;
    for (let i = 0; i < arrays.length; i++) {
        const a = arrays[i];
        abytes(a);
        sum += a.length;
    }
    const res = new Uint8Array(sum);
    for (let i = 0, pad = 0; i < arrays.length; i++) {
        const a = arrays[i];
        res.set(a, pad);
        pad += a.length;
    }
    return res;
}
function checkOpts(defaults, opts) {
    if (opts !== undefined && {}.toString.call(opts) !== '[object Object]')
        throw new Error('options should be object or undefined');
    const merged = Object.assign(defaults, opts);
    return merged;
}
/** For runtime check if class implements interface */
class Hash {
}
/** Wraps hash function, creating an interface on top of it */
function createHasher(hashCons) {
    const hashC = (msg) => hashCons().update(toBytes(msg)).digest();
    const tmp = hashCons();
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = () => hashCons();
    return hashC;
}
function createOptHasher(hashCons) {
    const hashC = (msg, opts) => hashCons(opts).update(toBytes(msg)).digest();
    const tmp = hashCons({});
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = (opts) => hashCons(opts);
    return hashC;
}
function createXOFer(hashCons) {
    const hashC = (msg, opts) => hashCons(opts).update(toBytes(msg)).digest();
    const tmp = hashCons({});
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = (opts) => hashCons(opts);
    return hashC;
}
const wrapConstructor = createHasher;
const wrapConstructorWithOpts = createOptHasher;
const wrapXOFConstructorWithOpts = createXOFer;
/** Cryptographically secure PRNG. Uses internal OS-level `crypto.getRandomValues`. */
function randomBytes(bytesLength = 32) {
    if (crypto && typeof crypto.getRandomValues === 'function') {
        return crypto.getRandomValues(new Uint8Array(bytesLength));
    }
    // Legacy Node.js compatibility
    if (crypto && typeof crypto.randomBytes === 'function') {
        return Uint8Array.from(crypto.randomBytes(bytesLength));
    }
    throw new Error('crypto.getRandomValues must be defined');
}

return {abytes,aexists,anumber,aoutput,clean,createHasher,createXOFer,Hash,swap32IfBE,toBytes,u32};
})();
const HashLib=(()=>{
/**
 * SHA3 (keccak) hash function, based on a new "Sponge function" design.
 * Different from older hashes, the internal state is bigger than output size.
 *
 * Check out [FIPS-202](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.202.pdf),
 * [Website](https://keccak.team/keccak.html),
 * [the differences between SHA-3 and Keccak](https://crypto.stackexchange.com/questions/15727/what-are-the-key-differences-between-the-draft-sha-3-standard-and-the-keccak-sub).
 *
 * Check out `sha3-addons` module for cSHAKE, k12, and others.
 * @module
 */
const { rotlBH, rotlBL, rotlSH, rotlSL, split }=U64;
// prettier-ignore
const { abytes, aexists, anumber, aoutput, clean, createHasher, createXOFer, Hash, swap32IfBE, toBytes, u32 }=Util;
// No __PURE__ annotations in sha3 header:
// EVERYTHING is in fact used on every export.
// Various per round constants calculations
const _0n = BigInt(0);
const _1n = BigInt(1);
const _2n = BigInt(2);
const _7n = BigInt(7);
const _256n = BigInt(256);
const _0x71n = BigInt(0x71);
const SHA3_PI = [];
const SHA3_ROTL = [];
const _SHA3_IOTA = [];
for (let round = 0, R = _1n, x = 1, y = 0; round < 24; round++) {
    // Pi
    [x, y] = [y, (2 * x + 3 * y) % 5];
    SHA3_PI.push(2 * (5 * y + x));
    // Rotational
    SHA3_ROTL.push((((round + 1) * (round + 2)) / 2) % 64);
    // Iota
    let t = _0n;
    for (let j = 0; j < 7; j++) {
        R = ((R << _1n) ^ ((R >> _7n) * _0x71n)) % _256n;
        if (R & _2n)
            t ^= _1n << ((_1n << /* @__PURE__ */ BigInt(j)) - _1n);
    }
    _SHA3_IOTA.push(t);
}
const IOTAS = split(_SHA3_IOTA, true);
const SHA3_IOTA_H = IOTAS[0];
const SHA3_IOTA_L = IOTAS[1];
// Left rotation (without 0, 32, 64)
const rotlH = (h, l, s) => (s > 32 ? rotlBH(h, l, s) : rotlSH(h, l, s));
const rotlL = (h, l, s) => (s > 32 ? rotlBL(h, l, s) : rotlSL(h, l, s));
/** `keccakf1600` internal function, additionally allows to adjust round count. */
function keccakP(s, rounds = 24) {
    const B = new Uint32Array(5 * 2);
    // NOTE: all indices are x2 since we store state as u32 instead of u64 (bigints to slow in js)
    for (let round = 24 - rounds; round < 24; round++) {
        // Theta θ
        for (let x = 0; x < 10; x++)
            B[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40];
        for (let x = 0; x < 10; x += 2) {
            const idx1 = (x + 8) % 10;
            const idx0 = (x + 2) % 10;
            const B0 = B[idx0];
            const B1 = B[idx0 + 1];
            const Th = rotlH(B0, B1, 1) ^ B[idx1];
            const Tl = rotlL(B0, B1, 1) ^ B[idx1 + 1];
            for (let y = 0; y < 50; y += 10) {
                s[x + y] ^= Th;
                s[x + y + 1] ^= Tl;
            }
        }
        // Rho (ρ) and Pi (π)
        let curH = s[2];
        let curL = s[3];
        for (let t = 0; t < 24; t++) {
            const shift = SHA3_ROTL[t];
            const Th = rotlH(curH, curL, shift);
            const Tl = rotlL(curH, curL, shift);
            const PI = SHA3_PI[t];
            curH = s[PI];
            curL = s[PI + 1];
            s[PI] = Th;
            s[PI + 1] = Tl;
        }
        // Chi (χ)
        for (let y = 0; y < 50; y += 10) {
            for (let x = 0; x < 10; x++)
                B[x] = s[y + x];
            for (let x = 0; x < 10; x++)
                s[y + x] ^= ~B[(x + 2) % 10] & B[(x + 4) % 10];
        }
        // Iota (ι)
        s[0] ^= SHA3_IOTA_H[round];
        s[1] ^= SHA3_IOTA_L[round];
    }
    clean(B);
}
/** Keccak sponge function. */
class Keccak extends Hash {
    // NOTE: we accept arguments in bytes instead of bits here.
    constructor(blockLen, suffix, outputLen, enableXOF = false, rounds = 24) {
        super();
        this.pos = 0;
        this.posOut = 0;
        this.finished = false;
        this.destroyed = false;
        this.enableXOF = false;
        this.blockLen = blockLen;
        this.suffix = suffix;
        this.outputLen = outputLen;
        this.enableXOF = enableXOF;
        this.rounds = rounds;
        // Can be passed from user as dkLen
        anumber(outputLen);
        // 1600 = 5x5 matrix of 64bit.  1600 bits === 200 bytes
        // 0 < blockLen < 200
        if (!(0 < blockLen && blockLen < 200))
            throw new Error('only keccak-f1600 function is supported');
        this.state = new Uint8Array(200);
        this.state32 = u32(this.state);
    }
    clone() {
        return this._cloneInto();
    }
    keccak() {
        swap32IfBE(this.state32);
        keccakP(this.state32, this.rounds);
        swap32IfBE(this.state32);
        this.posOut = 0;
        this.pos = 0;
    }
    update(data) {
        aexists(this);
        data = toBytes(data);
        abytes(data);
        const { blockLen, state } = this;
        const len = data.length;
        for (let pos = 0; pos < len;) {
            const take = Math.min(blockLen - this.pos, len - pos);
            for (let i = 0; i < take; i++)
                state[this.pos++] ^= data[pos++];
            if (this.pos === blockLen)
                this.keccak();
        }
        return this;
    }
    finish() {
        if (this.finished)
            return;
        this.finished = true;
        const { state, suffix, pos, blockLen } = this;
        // Do the padding
        state[pos] ^= suffix;
        if ((suffix & 0x80) !== 0 && pos === blockLen - 1)
            this.keccak();
        state[blockLen - 1] ^= 0x80;
        this.keccak();
    }
    writeInto(out) {
        aexists(this, false);
        abytes(out);
        this.finish();
        const bufferOut = this.state;
        const { blockLen } = this;
        for (let pos = 0, len = out.length; pos < len;) {
            if (this.posOut >= blockLen)
                this.keccak();
            const take = Math.min(blockLen - this.posOut, len - pos);
            out.set(bufferOut.subarray(this.posOut, this.posOut + take), pos);
            this.posOut += take;
            pos += take;
        }
        return out;
    }
    xofInto(out) {
        // Sha3/Keccak usage with XOF is probably mistake, only SHAKE instances can do XOF
        if (!this.enableXOF)
            throw new Error('XOF is not possible for this instance');
        return this.writeInto(out);
    }
    xof(bytes) {
        anumber(bytes);
        return this.xofInto(new Uint8Array(bytes));
    }
    digestInto(out) {
        aoutput(out, this);
        if (this.finished)
            throw new Error('digest() was already called');
        this.writeInto(out);
        this.destroy();
        return out;
    }
    digest() {
        return this.digestInto(new Uint8Array(this.outputLen));
    }
    destroy() {
        this.destroyed = true;
        clean(this.state);
    }
    _cloneInto(to) {
        const { blockLen, suffix, outputLen, rounds, enableXOF } = this;
        to || (to = new Keccak(blockLen, suffix, outputLen, enableXOF, rounds));
        to.state32.set(this.state32);
        to.pos = this.pos;
        to.posOut = this.posOut;
        to.finished = this.finished;
        to.rounds = rounds;
        // Suffix can change in cSHAKE
        to.suffix = suffix;
        to.outputLen = outputLen;
        to.enableXOF = enableXOF;
        to.destroyed = this.destroyed;
        return to;
    }
}
const gen = (suffix, blockLen, outputLen) => createHasher(() => new Keccak(blockLen, suffix, outputLen));
/** SHA3-224 hash function. */
const sha3_224 = /* @__PURE__ */ (() => gen(0x06, 144, 224 / 8))();
/** SHA3-256 hash function. Different from keccak-256. */
const sha3_256 = /* @__PURE__ */ (() => gen(0x06, 136, 256 / 8))();
/** SHA3-384 hash function. */
const sha3_384 = /* @__PURE__ */ (() => gen(0x06, 104, 384 / 8))();
/** SHA3-512 hash function. */
const sha3_512 = /* @__PURE__ */ (() => gen(0x06, 72, 512 / 8))();
/** keccak-224 hash function. */
const keccak_224 = /* @__PURE__ */ (() => gen(0x01, 144, 224 / 8))();
/** keccak-256 hash function. Different from SHA3-256. */
const keccak_256 = /* @__PURE__ */ (() => gen(0x01, 136, 256 / 8))();
/** keccak-384 hash function. */
const keccak_384 = /* @__PURE__ */ (() => gen(0x01, 104, 384 / 8))();
/** keccak-512 hash function. */
const keccak_512 = /* @__PURE__ */ (() => gen(0x01, 72, 512 / 8))();
const genShake = (suffix, blockLen, outputLen) => createXOFer((opts = {}) => new Keccak(blockLen, suffix, opts.dkLen === undefined ? outputLen : opts.dkLen, true));
/** SHAKE128 XOF with 128-bit security. */
const shake128 = /* @__PURE__ */ (() => genShake(0x1f, 168, 128 / 8))();
/** SHAKE256 XOF with 256-bit security. */
const shake256 = /* @__PURE__ */ (() => genShake(0x1f, 136, 256 / 8))();

return {keccak_256};
})();
const Rng=(()=>{
// Synchronous, browser-compatible keyed PRF. The only primitive is the existing
// vendored noble Keccak-256. ABI words are fixed-width, big-endian, unambiguous.
const { keccak_256 }=HashLib;

const COURSE_PRF_TAG = 'PEPE_RUN_COURSE_PRF_V2';
const SEED_DERIVATION_VERSION = 2;
const SEED_ENCODING = 'bytes32-hex-lowercase';
const hex = (b) => '0x' + Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const tag = keccak_256(new TextEncoder().encode(COURSE_PRF_TAG));
const practiceTag = keccak_256(new TextEncoder().encode('PEPE_RUN_PRACTICE_SEED_V2'));

function assertCourseSeed(seed) {
  if (typeof seed !== 'string' || !/^0x[0-9a-f]{64}$/.test(seed)) {
    throw new RangeError('course seed must be 32 bytes of lowercase 0x hex');
  }
  return seed;
}
function seedBytes(seed) {
  assertCourseSeed(seed);
  return Uint8Array.from(seed.slice(2).match(/../g), x => Number.parseInt(x, 16));
}
function word(n) {
  if (!Number.isSafeInteger(n) || n < 0 || Object.is(n, -0)) throw new RangeError('invalid PRF counter');
  const b = new Uint8Array(32);
  for (let i = 31; n > 0; i--) { b[i] = n % 256; n = Math.floor(n / 256); }
  return b;
}
/** keccak256(abi.encode(keccak256(COURSE_PRF_TAG), bytes32(seed), uint256(counter))). */
function courseBlock(seed, counter) {
  const message = new Uint8Array(96);
  message.set(tag); message.set(seedBytes(seed), 32); message.set(word(counter), 64);
  return keccak_256(message);
}
const courseBlockHex = (seed, counter) => hex(courseBlock(seed, counter));
/** First four digest bytes as a big-endian uint32. Key entropy is never truncated. */
function courseDraw(seed, counter) {
  const b = courseBlock(seed, counter);
  return b[0] * 0x1000000 + b[1] * 0x10000 + b[2] * 0x100 + b[3];
}
/** Compatibility for free practice's uint32 seed API; NEVER derive a paid seed this way. */
function practiceSeed(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed >= 2 ** 32 || Object.is(seed, -0)) {
    throw new RangeError('practice seed must be uint32');
  }
  const message = new Uint8Array(64);
  message.set(practiceTag); message.set(word(seed), 32);
  return hex(keccak_256(message));
}


return {assertCourseSeed,courseDraw,practiceSeed};
})();
const Codec=(()=>{
// Fixed protocol resource bounds, checked before allocating or simulating.
const MAX_RUN_TICKS = 60 * 60 * 60 * 2;
const MAX_REPLAY_BYTES = MAX_RUN_TICKS * 4 - 1;
const MAX_CHECKPOINT_BYTES = 16384;
const MAX_OBSTACLES = 16;

/** Bounded JSON with unambiguous tokens: optional whitespace/key order, but no duplicate keys,
 * alternate numeric encodings or escaped aliases. Compare to the parsed object's own key order.
 */
function parseBoundedJSON(text, maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > MAX_REPLAY_BYTES) throw new RangeError('invalid JSON byte limit');
  if (typeof text !== 'string' || text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes) throw new RangeError('JSON exceeds byte limit');
  const value = JSON.parse(text);
  let compact = '', quoted = false, escaped = false;
  for (const ch of text) {
    if (quoted) {
      compact += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
    } else if (ch !== ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t') {
      compact += ch; if (ch === '"') quoted = true;
    }
  }
  if (compact !== JSON.stringify(value)) throw new Error('noncanonical JSON tokens or duplicate keys');
  return value;
}

function tickLimit(n = MAX_RUN_TICKS) {
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_RUN_TICKS || Object.is(n, -0)) {
    throw new RangeError('maxTicks must be an integer in [0, MAX_RUN_TICKS]');
  }
  return n;
}
function validateInputs(masks, maxTicks = MAX_RUN_TICKS) {
  tickLimit(maxTicks);
  if ((!Array.isArray(masks) && !(masks instanceof Uint8Array)) || masks.length > maxTicks) {
    throw new RangeError('bounded array or Uint8Array of input masks required');
  }
  for (let i = 0; i < masks.length; i++) {
    if (!Number.isInteger(masks[i]) || masks[i] < 0 || masks[i] > 3 || Object.is(masks[i], -0)) {
      throw new RangeError('buttons must be an integer mask 0..3');
    }
  }
  return masks;
}
/** Unique RLE: no adjacent identical masks, leading zeroes, whitespace or suffixes. */
function encodeInputs(masks) {
  validateInputs(masks);
  const runs = [];
  for (let i = 0; i < masks.length;) {
    let j = i + 1;
    while (j < masks.length && masks[j] === masks[i]) j++;
    runs.push(`${masks[i]}:${j - i}`); i = j;
  }
  return runs.join(',');
}
function decodeInputs(text, maxTicks = MAX_RUN_TICKS) {
  tickLimit(maxTicks);
  if (typeof text !== 'string' || text.length > MAX_REPLAY_BYTES) throw new RangeError('replay text too large or not a string');
  if (text === '') return new Uint8Array(0);
  let total = 0, prev = -1, pos = 0;
  // First pass validates all bytes and the expanded length. No split or output allocation.
  const run = /([0-3]):([1-9][0-9]{0,5})(,|$)/y;
  while (pos < text.length) {
    run.lastIndex = pos;
    const m = run.exec(text);
    if (!m || Number(m[1]) === prev || (m[3] === ',' && run.lastIndex === text.length)) throw new Error('noncanonical input run');
    total += Number(m[2]);
    if (total > maxTicks) throw new RangeError('input longer than maxTicks');
    prev = Number(m[1]); pos = run.lastIndex;
  }
  const out = new Uint8Array(total);
  pos = 0; let offset = 0;
  while (pos < text.length) {
    run.lastIndex = pos; const m = run.exec(text); const n = Number(m[2]);
    out.fill(Number(m[1]), offset, offset + n); offset += n; pos = run.lastIndex;
  }
  return out;
}

return {MAX_RUN_TICKS,MAX_CHECKPOINT_BYTES,MAX_OBSTACLES,validateInputs,parseBoundedJSON,decodeInputs};
})();
const Physics=(()=>{
// PEPE RUN deterministic simulation — rules version "peperun-physics/3".
//
// One module is shared by free practice (browser), the authoritative game
// server and the independent replay verifier. Physics uses only
// integer arithmetic (every value stays far below 2^53), so any conforming
// implementation that follows game/ENGINE.md reproduces the same states bit
// for bit.
//
//   createRun(seed, royal = false) -> state      seed: bytes32 hex (uint32 for practice)
//   stepRun(state, buttons)        -> next state  buttons: 0..3 (1 jump, 2 duck)
//
// One stepRun call is exactly one tick of 1/60 s. stepRun never mutates its
// input; it returns a fresh state object.

const { assertCourseSeed, courseDraw, practiceSeed }=Rng;
const { MAX_RUN_TICKS, MAX_CHECKPOINT_BYTES, MAX_OBSTACLES, validateInputs, parseBoundedJSON }=Codec;


const RULES_VERSION = 'peperun-physics/3';
const TICK_RATE = 60; // ticks per second
const MM_PER_PX = 20; // 1 px of world space is 20 mm
const SUBPX = 256; // vertical sub-pixel units per px (Q8)

const BUTTON_JUMP = 1;
const BUTTON_DUCK = 2;

// Horizontal speed (mm per second) is a pure function of distance run.
const BASE_SPEED_MM_S = 7000;
const MAX_SPEED_MM_S = 36000;
const SPEED_RAMP_MM = 80; // +1 mm/s for every 80 mm run

// Vertical motion, Q8 px per tick (and per tick^2).
const JUMP_VY_Q8 = 2458; // ≈ 9.60 px/tick take-off
const GRAVITY_Q8 = 123; // ≈ 0.48 px/tick^2
const FAST_FALL_GRAVITY_Q8 = 369; // duck held in the air
const JUMP_CUT_VY_Q8 = 768; // released jump caps rise at 3 px/tick
const JUMP_BUFFER_TICKS = 6; // a held press made up to 6 ticks before the first grounded tick still jumps

// Player hitbox: identical for Classic (skin 0) and premium skins 1..20.
const SKIN_COUNT = 20;
const PLAYER_WIDTH_PX = 32;
const PLAYER_WIDTH_MM = PLAYER_WIDTH_PX * MM_PER_PX;
const PLAYER_STAND_HEIGHT_PX = 44;
const PLAYER_DUCK_HEIGHT_PX = 24;

// Obstacle geometry. bottomPx is height of the obstacle's underside above ground.
const OBSTACLE_KINDS = Object.freeze({
  ground_small: Object.freeze({ widthPx: 24, bottomPx: 0, heightPx: 30, overhead: false }),
  ground_tall: Object.freeze({ widthPx: 22, bottomPx: 0, heightPx: 46, overhead: false }),
  ground_wide: Object.freeze({ widthPx: 56, bottomPx: 0, heightPx: 28, overhead: false }),
  overhead: Object.freeze({ widthPx: 64, bottomPx: 30, heightPx: 120, overhead: true }),
});
const KIND_CODES = Object.freeze(['ground_small', 'ground_tall', 'ground_wide', 'overhead']);

// Course generation.
const FIRST_OBSTACLE_MM = 30000; // first obstacle's leading edge (30 m)
const VIEW_AHEAD_MM = 800 * MM_PER_PX; // obstacles are on screen within 800 px of the player
const SPAWN_AHEAD_MM = 1000 * MM_PER_PX; // spawned 1000 px ahead, i.e. off screen
const DESPAWN_BEHIND_MM = 200 * MM_PER_PX; // kept 200 px behind the player's back for rendering
const LEVEL_LENGTH_MM = 150000; // difficulty level rises every 150 m
const MAX_LEVEL = 6;
const MIN_GAP_TICKS = Object.freeze([72, 66, 60, 56, 52, 48, 46]);
const EXTRA_GAP_TICKS = Object.freeze([48, 44, 40, 36, 32, 28, 24]);
// Cumulative weights out of 100, in KIND_CODES order.
const KIND_WEIGHTS = Object.freeze([
  Object.freeze([60, 40, 0, 0]),
  Object.freeze([40, 30, 0, 30]),
  Object.freeze([30, 25, 20, 25]),
  Object.freeze([30, 25, 20, 25]),
  Object.freeze([28, 25, 22, 25]),
  Object.freeze([26, 25, 22, 27]),
  Object.freeze([25, 25, 22, 28]),
]);

const UINT32 = 4294967296;
const engineStates = new WeakSet();
function sealState(state) {
  for (const ob of state.obstacles) Object.freeze(ob);
  Object.freeze(state.obstacles); Object.freeze(state); engineStates.add(state);
  return state;
}

const normalizeSeed = seed => typeof seed === 'number' ? practiceSeed(seed) : assertCourseSeed(seed);

function floorDiv(a, b) {
  return Math.floor(a / b);
}

/** PRF draw and next counter; rngState is a counter in v2, NEVER a secret key. */
function rngNext(seed, counter) {
  if (!Number.isSafeInteger(counter) || counter < 0 || counter >= MAX_RUN_TICKS * 2) throw new RangeError('invalid draw counter');
  return [courseDraw(seed, counter), counter + 1];
}

/** Uniform integer in [0, n) from one uint32 draw: floor(u * n / 2^32). n < 2^21. */
function drawInt(u, n) {
  return Math.floor((u * n) / UINT32);
}

/** Speed in mm/s applied to the tick that starts at `distanceMm`. */
function speedAt(distanceMm) {
  const s = BASE_SPEED_MM_S + floorDiv(distanceMm, SPEED_RAMP_MM);
  return s > MAX_SPEED_MM_S ? MAX_SPEED_MM_S : s;
}

/** Difficulty level of an obstacle whose leading edge is at world `xMm`. */
function levelAt(xMm) {
  const l = floorDiv(xMm, LEVEL_LENGTH_MM);
  return l > MAX_LEVEL ? MAX_LEVEL : l;
}

/** Collision geometry for a skin. Skins are cosmetic: every skin gets the same box. */
function playerHitbox(skinId = 0, ducking = false) {
  if (!Number.isInteger(skinId) || skinId < 0 || skinId > SKIN_COUNT) {
    throw new RangeError(`skinId must be 0 (Classic) .. ${SKIN_COUNT}`);
  }
  return {
    widthPx: PLAYER_WIDTH_PX,
    widthMm: PLAYER_WIDTH_MM,
    heightPx: ducking ? PLAYER_DUCK_HEIGHT_PX : PLAYER_STAND_HEIGHT_PX,
  };
}

/**
 * Exact collision test. Player box: x in [-PLAYER_WIDTH_MM, 0) relative to its
 * leading edge, y in [heightPx, heightPx + h). Obstacle box: x in [xMm, xMm + widthPx*20),
 * y in [bottomPx, bottomPx + heightPx). Half-open intervals: touching is not a hit.
 */
function overlapsPlayer(ob, heightPx, ducking) {
  const playerTop = heightPx + (ducking ? PLAYER_DUCK_HEIGHT_PX : PLAYER_STAND_HEIGHT_PX);
  return (
    ob.xMm < 0 &&
    ob.xMm + ob.widthPx * MM_PER_PX > -PLAYER_WIDTH_MM &&
    ob.bottomPx < playerTop &&
    ob.bottomPx + ob.heightPx > heightPx
  );
}

/**
 * Generate the obstacle placed at gen.nextSpawnMm and advance the generator.
 * Content depends only on the seed and the order of spawns, never on input.
 */
function spawnObstacle(gen) {
  const xMm = gen.nextSpawnMm;
  const level = levelAt(xMm);
  let draw;
  [draw, gen.rngState] = rngNext(gen.seed, gen.rngState);
  const roll = drawInt(draw, 100);
  const weights = KIND_WEIGHTS[level];
  let k = 0;
  let acc = weights[0];
  while (roll >= acc) {
    k += 1;
    acc += weights[k];
  }
  const kind = KIND_CODES[k];
  const g = OBSTACLE_KINDS[kind];
  [draw, gen.rngState] = rngNext(gen.seed, gen.rngState);
  const gapTicks = MIN_GAP_TICKS[level] + drawInt(draw, EXTRA_GAP_TICKS[level] + 1);
  const endMm = xMm + g.widthPx * MM_PER_PX;
  // Conservative speed: the fastest the player can be while crossing this gap.
  const v = speedAt(endMm + Math.ceil((gapTicks * MAX_SPEED_MM_S) / TICK_RATE));
  const gapMm = Math.ceil((gapTicks * v) / TICK_RATE);
  const ob = {
    id: gen.nextObstacleId,
    kind,
    worldMm: xMm,
    widthPx: g.widthPx,
    bottomPx: g.bottomPx,
    heightPx: g.heightPx,
    gapTicks,
  };
  gen.nextObstacleId += 1;
  gen.nextSpawnMm = endMm + gapMm;
  return ob;
}

/** Course without a player: every obstacle with leading edge before untilMm. */
function generateCourse(seed, untilMm) {
  seed = normalizeSeed(seed);
  if (!Number.isSafeInteger(untilMm) || untilMm < 0 || untilMm > MAX_RUN_TICKS * 300 + SPAWN_AHEAD_MM) throw new RangeError('course distance out of bounds');
  const gen = { seed, rngState: 0, nextSpawnMm: FIRST_OBSTACLE_MM, nextObstacleId: 1 };
  const out = [];
  while (gen.nextSpawnMm < untilMm) out.push(spawnObstacle(gen));
  return out;
}

function viewObstacle(ob, distanceMm) {
  const xMm = ob.worldMm - distanceMm;
  return {
    id: ob.id,
    kind: ob.kind,
    xPx: floorDiv(xMm, MM_PER_PX),
    widthPx: ob.widthPx,
    bottomPx: ob.bottomPx,
    heightPx: ob.heightPx,
    xMm,
    worldMm: ob.worldMm,
    gapTicks: ob.gapTicks,
  };
}

function fillCourse(gen, obstacles, distanceMm) {
  while (gen.nextSpawnMm < distanceMm + SPAWN_AHEAD_MM) {
    obstacles.push(viewObstacle(spawnObstacle(gen), distanceMm));
  }
}

/** A fresh run. royal = one automatic save from the first lethal contact. */
function createRun(seed, royal = false) {
  seed = normalizeSeed(seed);
  if (typeof royal !== 'boolean') throw new TypeError('royal must be a boolean');
  const state = {
    rulesVersion: RULES_VERSION,
    seed,
    royal,
    tick: 0,
    distanceMm: 0,
    distanceRem: 0, // fraction of a mm, in 1/60 mm (0..59)
    speedMmPerSec: speedAt(0),
    heightPx: 0,
    yQ8: 0,
    vyQ8: 0,
    airborne: false,
    ducking: false,
    alive: true,
    livesLeft: royal ? 1 : 0,
    prevButtons: 0,
    jumpBuffer: 0,
    jumps: 0,
    savedAtTick: -1,
    deathTick: -1,
    killedBy: 0,
    rngState: 0,
    nextSpawnMm: FIRST_OBSTACLE_MM,
    nextObstacleId: 1,
    obstacles: [],
  };
  fillCourse(state, state.obstacles, 0);
  return sealState(state);
}

/** Paid entry point: rejects low-entropy numeric practice seeds. */
function createPaidRun(seed, royal = false) {
  assertCourseSeed(seed);
  return createRun(seed, royal);
}

/** Advance exactly one tick (1/60 s). buttons is the held mask: 1 jump, 2 duck. */
function stepRun(state, buttons) {
  if (!Number.isInteger(buttons) || buttons < 0 || buttons > 3 || Object.is(buttons, -0)) {
    throw new RangeError('buttons must be an integer mask 0..3');
  }
  // Frozen states produced here need no repeated structural scan. External objects never bypass validation.
  if (!engineStates.has(state)) validateState(state);
  if (state?.rulesVersion !== RULES_VERSION) throw new Error('unsupported rules version');
  if (!Number.isSafeInteger(state.tick) || state.tick < 0 || state.tick > MAX_RUN_TICKS) throw new RangeError('tick out of bounds');
  if (!state.alive) return state; // terminal
  if (state.tick === MAX_RUN_TICKS) throw new RangeError('run tick limit reached');

  // 1. Input edges.
  const jumpHeld = (buttons & BUTTON_JUMP) !== 0;
  const duckHeld = (buttons & BUTTON_DUCK) !== 0;
  const jumpEdge = jumpHeld && (state.prevButtons & BUTTON_JUMP) === 0;
  // jumpBuffer = ticks, including this one, in which the held press may still start a jump.
  let jumpBuffer = !jumpHeld ? 0 : jumpEdge ? JUMP_BUFFER_TICKS + 1 : Math.max(0, state.jumpBuffer - 1);

  // 2. Vertical motion.
  let y = state.yQ8;
  let vy = state.vyQ8;
  let airborne = state.airborne;
  let jumps = state.jumps;
  if (!airborne && jumpBuffer > 0) {
    vy = JUMP_VY_Q8;
    airborne = true;
    jumpBuffer = 0;
    jumps += 1;
  }
  if (airborne) {
    if (!jumpHeld && vy > JUMP_CUT_VY_Q8) vy = JUMP_CUT_VY_Q8;
    y += vy;
    vy -= duckHeld ? FAST_FALL_GRAVITY_Q8 : GRAVITY_Q8;
    if (y <= 0) {
      y = 0;
      vy = 0;
      airborne = false;
    }
  }
  const ducking = !airborne && duckHeld;
  const heightPx = y >> 8;

  // 3. Horizontal motion at the speed fixed by distance at the start of the tick.
  const v = speedAt(state.distanceMm);
  const total = state.distanceRem + v;
  const distanceMm = state.distanceMm + Math.floor(total / TICK_RATE);
  const distanceRem = total % TICK_RATE;

  // 4. Course: re-position, spawn ahead, drop obstacles far behind.
  const gen = {
    seed: state.seed,
    rngState: state.rngState,
    nextSpawnMm: state.nextSpawnMm,
    nextObstacleId: state.nextObstacleId,
  };
  let obstacles = [];
  for (const ob of state.obstacles) {
    const view = viewObstacle(ob, distanceMm);
    if (view.xMm + view.widthPx * MM_PER_PX >= -(PLAYER_WIDTH_MM + DESPAWN_BEHIND_MM)) obstacles.push(view);
  }
  fillCourse(gen, obstacles, distanceMm);

  // 5. Collision.
  const tick = state.tick + 1;
  let alive = true;
  let livesLeft = state.livesLeft;
  let savedAtTick = state.savedAtTick;
  let deathTick = -1;
  let killedBy = 0;
  let hitIds = null;
  for (const ob of obstacles) {
    if (overlapsPlayer(ob, heightPx, ducking)) (hitIds ??= []).push(ob.id);
  }
  if (hitIds) {
    if (livesLeft > 0) {
      livesLeft -= 1;
      savedAtTick = tick;
      obstacles = obstacles.filter((ob) => !hitIds.includes(ob.id));
    } else {
      alive = false;
      deathTick = tick;
      killedBy = hitIds[0];
    }
  }

  return sealState({
    rulesVersion: RULES_VERSION,
    seed: state.seed,
    royal: state.royal,
    tick,
    distanceMm,
    distanceRem,
    speedMmPerSec: speedAt(distanceMm),
    heightPx,
    yQ8: y,
    vyQ8: vy,
    airborne,
    ducking,
    alive,
    livesLeft,
    prevButtons: buttons,
    jumpBuffer,
    jumps,
    savedAtTick,
    deathTick,
    killedBy,
    rngState: gen.rngState,
    nextSpawnMm: gen.nextSpawnMm,
    nextObstacleId: gen.nextObstacleId,
    obstacles,
  });
}

/** Score: whole metres run. */
function scoreOf(state) {
  return {
    distanceM: Math.floor(state.distanceMm / 1000),
    distanceMm: state.distanceMm,
    tick: state.tick,
    alive: state.alive,
    royalUsed: state.savedAtTick >= 0,
  };
}

// ---------------------------------------------------------------- serialization

const STATE_KEYS = Object.freeze([
  'rulesVersion', 'seed', 'royal', 'tick', 'distanceMm', 'distanceRem', 'speedMmPerSec',
  'heightPx', 'yQ8', 'vyQ8', 'airborne', 'ducking', 'alive', 'livesLeft', 'prevButtons',
  'jumpBuffer', 'jumps', 'savedAtTick', 'deathTick', 'killedBy', 'rngState', 'nextSpawnMm',
  'nextObstacleId', 'obstacles',
]);
const OBSTACLE_KEYS = Object.freeze([
  'id', 'kind', 'xPx', 'widthPx', 'bottomPx', 'heightPx', 'xMm', 'worldMm', 'gapTicks',
]);

/** Canonical JSON: fixed key order, no whitespace. */
function serializeState(state) {
  const parts = [];
  for (const k of STATE_KEYS) {
    let v;
    if (k === 'obstacles') {
      v = '[' + state.obstacles.map((ob) => '{' + OBSTACLE_KEYS.map((ok) => JSON.stringify(ok) + ':' + JSON.stringify(ob[ok])).join(',') + '}').join(',') + ']';
    } else {
      v = JSON.stringify(state[k]);
    }
    parts.push(JSON.stringify(k) + ':' + v);
  }
  return '{' + parts.join(',') + '}';
}

function deserializeState(json) {
  const raw = parseBoundedJSON(json, MAX_CHECKPOINT_BYTES);
  validateState(raw);
  return sealState(raw);
}

/** FNV-1a 64 over the canonical serialization (ASCII), as 16 lowercase hex digits. */
function hashState(state) {
  const s = serializeState(state);
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i) & 0xff);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

// ---------------------------------------------------------------- inputs & replay

/**
 * Replay inputs from a fresh run. Stops at death; trailingInputs counts masks
 * supplied after the death tick (a valid submission has none).
 */
function replay(seed, royal, inputs) {
  validateInputs(inputs);
  let state = createRun(seed, royal);
  let i = 0;
  for (; i < inputs.length; i++) {
    if (!state.alive) break;
    state = stepRun(state, inputs[i]);
  }
  return { state, ticks: state.tick, trailingInputs: inputs.length - i };
}

/** Never start verification from a supplied checkpoint. Rebuild from the trusted seed and tick zero. */
function verifyCheckpoint(seed, royal, inputs, checkpoint) {
  const supplied = typeof checkpoint === 'string' ? deserializeState(checkpoint) : validateState(checkpoint);
  const result = replay(seed, royal, inputs);
  if (result.trailingInputs || serializeState(result.state) !== serializeState(supplied)) throw new Error('checkpoint replay mismatch');
  return result.state;
}

/** Structural validation is necessary for loading; ONLY verifyCheckpoint proves reachability. */
function validateState(s) {
  const bad = key => { throw new RangeError(`invalid checkpoint ${key}`); };
  const keys = (v, expected) => {
    if (!v || Object.getPrototypeOf(v) !== Object.prototype) bad('object');
    const actual = Reflect.ownKeys(v);
    if (actual.length !== expected.length || actual.some(k => !expected.includes(k))) bad('keys');
    for (const k of expected) if (!Object.hasOwn(v, k) || !('value' in Object.getOwnPropertyDescriptor(v, k))) bad(k);
  };
  const int = (v, min, max, key) => { if (!Number.isSafeInteger(v) || Object.is(v, -0) || v < min || v > max) bad(key); };
  keys(s, STATE_KEYS);
  for (const key of STATE_KEYS) {
    if (!['rulesVersion', 'seed', 'royal', 'airborne', 'ducking', 'alive', 'obstacles'].includes(key)) {
      if (!Number.isSafeInteger(s[key]) || Object.is(s[key], -0)) bad(key);
    }
  }
  if (s.rulesVersion !== RULES_VERSION) bad('rulesVersion');
  assertCourseSeed(s.seed);
  for (const k of ['royal', 'airborne', 'ducking', 'alive']) if (typeof s[k] !== 'boolean') bad(k);
  int(s.tick, 0, MAX_RUN_TICKS, 'tick');
  int(s.distanceMm, Math.floor(s.tick * BASE_SPEED_MM_S / TICK_RATE), s.tick * 300, 'distanceMm');
  int(s.distanceRem, 0, 59, 'distanceRem');
  if (s.speedMmPerSec !== speedAt(s.distanceMm)) bad('speedMmPerSec');
  int(s.yQ8, 0, 25790, 'yQ8');
  int(s.vyQ8, -6000, JUMP_VY_Q8, 'vyQ8');
  if (s.heightPx !== Math.floor(s.yQ8 / SUBPX) || s.airborne !== (s.yQ8 > 0)) bad('height/airborne');
  if (!s.airborne && s.vyQ8 !== 0) bad('ground velocity');
  int(s.prevButtons, 0, 3, 'prevButtons');
  if (s.ducking !== (!s.airborne && !!(s.prevButtons & BUTTON_DUCK))) bad('ducking');
  int(s.jumpBuffer, 0, JUMP_BUFFER_TICKS + 1, 'jumpBuffer');
  if (!(s.prevButtons & BUTTON_JUMP) && s.jumpBuffer !== 0) bad('jumpBuffer');
  int(s.jumps, 0, s.tick, 'jumps');
  int(s.livesLeft, 0, s.royal ? 1 : 0, 'livesLeft');
  int(s.savedAtTick, -1, s.tick, 'savedAtTick');
  if (s.savedAtTick === 0 || (!s.royal && s.savedAtTick !== -1) || (s.royal && (s.livesLeft === 1) !== (s.savedAtTick === -1))) bad('royal');
  int(s.deathTick, -1, s.tick, 'deathTick');
  int(s.nextObstacleId, 1, MAX_RUN_TICKS, 'nextObstacleId');
  int(s.killedBy, 0, s.nextObstacleId - 1, 'killedBy');
  if (s.alive ? (s.deathTick !== -1 || s.killedBy !== 0) : (s.tick === 0 || s.deathTick !== s.tick || s.killedBy === 0 || s.livesLeft !== 0)) bad('terminal');
  int(s.rngState, 0, MAX_RUN_TICKS * 2, 'rngState');
  if (s.rngState !== (s.nextObstacleId - 1) * 2) bad('rngState');
  int(s.nextSpawnMm, FIRST_OBSTACLE_MM, MAX_RUN_TICKS * 300 + SPAWN_AHEAD_MM + 40000, 'nextSpawnMm');
  if (s.nextSpawnMm < s.distanceMm + SPAWN_AHEAD_MM || s.nextSpawnMm > Math.max(FIRST_OBSTACLE_MM, s.distanceMm + SPAWN_AHEAD_MM + 40000)) bad('spawn cursor');
  if (!Array.isArray(s.obstacles) || s.obstacles.length > MAX_OBSTACLES) bad('obstacles');
  let previousId = 0, previousEnd = 0;
  for (const ob of s.obstacles) {
    keys(ob, OBSTACLE_KEYS);
    for (const key of OBSTACLE_KEYS) if (key !== 'kind' && (!Number.isSafeInteger(ob[key]) || Object.is(ob[key], -0))) bad(key);
    int(ob.id, previousId + 1, s.nextObstacleId - 1, 'obstacle id');
    if (!KIND_CODES.includes(ob.kind)) bad('kind');
    const g = OBSTACLE_KINDS[ob.kind];
    for (const k of ['widthPx', 'heightPx', 'bottomPx']) if (ob[k] !== g[k]) bad(k);
    int(ob.worldMm, Math.max(FIRST_OBSTACLE_MM, previousEnd), s.nextSpawnMm - 1, 'worldMm');
    if (ob.xMm !== ob.worldMm - s.distanceMm || ob.xPx !== Math.floor(ob.xMm / MM_PER_PX)) bad('obstacle position');
    if (ob.xMm >= SPAWN_AHEAD_MM || ob.xMm + ob.widthPx * MM_PER_PX < -(PLAYER_WIDTH_MM + DESPAWN_BEHIND_MM)) bad('obstacle window');
    const l = levelAt(ob.worldMm);
    int(ob.gapTicks, MIN_GAP_TICKS[l], MIN_GAP_TICKS[l] + EXTRA_GAP_TICKS[l], 'gapTicks');
    previousId = ob.id; previousEnd = ob.worldMm + ob.widthPx * MM_PER_PX;
  }
  if (!s.alive && !s.obstacles.some(ob => ob.id === s.killedBy && overlapsPlayer(ob, s.heightPx, s.ducking))) bad('death collision');
  if (s.tick === 0 && serializeState(s) !== serializeState(createRun(s.seed, s.royal))) bad('initial state');
  return s;
}

return {replay};
})();
return {replay:Physics.replay,decodeInputs:Codec.decodeInputs,MAX_RUN_TICKS:Codec.MAX_RUN_TICKS};
})();
