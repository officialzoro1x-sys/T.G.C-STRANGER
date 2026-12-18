import { DurableObject } from "cloudflare:workers";
import { CONTENT, WORDS } from "./defaults.js";
const enc = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function hmac(key, data){ const k = await crypto.subtle.importKey('raw', enc.encode(key), {name:'HMAC',hash:'SHA-256'}, false, ['sign']); return b64(await crypto.subtle.sign('HMAC', k, enc.encode(data))); }
const eq = (a,b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const room = (a, b) => [a, b].sort().join(':');
const GENDERS = ['Male', 'Female', 'Other'];

export default {
  async fetch(req, env) {
    const url = new URL(req.url), c = req.cf && req.cf.country;
    if (c && c !== 'BD') return new Response('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><body style="font:18px sans-serif;background:#000;color:#eee;display:grid;place-items:center;height:100vh;text-align:center;margin:0"><h2>T.G.C STRANGER is only available in Bangladesh.</h2>', { status: 403, headers: { 'content-type': 'text/html;charset=utf-8' } });
    const club = env.CLUB.get(env.CLUB.idFromName('main'));
    const secret = env.TOKEN_SECRET || env.ADMIN_PASSWORD || 'unset';
    if (url.pathname === '/ws') return club.fetch(req);
    if (url.pathname === '/api/admin/login' && req.method === 'POST') {
      const ip = req.headers.get('CF-Connecting-IP') || 'x';
      const lock = async ok => (await club.fetch('https://club/lock', { method: 'POST', body: JSON.stringify({ ip, ok }) })).json();
      if ((await lock()).locked) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
      const b = await req.json().catch(() => ({}));
      const good = env.ADMIN_EMAIL && env.ADMIN_PASSWORD && eq(String(b.email || '').trim().toLowerCase(), env.ADMIN_EMAIL.trim().toLowerCase()) && eq(String(b.password || ''), env.ADMIN_PASSWORD);
      await lock(!!good);
      if (!good) return json({ error: 'Wrong email or password' }, 401);
      const exp = String(Date.now() + 12 * 3600e3);
      return json({ token: exp + '.' + await hmac(secret, exp) });
    }
    if (url.pathname.startsWith('/api/admin/')) {
      const [exp, sig] = (req.headers.get('Authorization') || '').replace('Bearer ', '').split('.');
      if (!exp || !sig || Number(exp) < Date.now() || !eq(sig, await hmac(secret, exp))) return json({ error: 'Unauthorized' }, 401);
      return club.fetch(new Request('https://club/admin/' + url.pathname.slice(11), req));
    }
    return env.ASSETS.fetch(req);
  }
};

export class Club extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.lo = 0;
    ['CREATE TABLE IF NOT EXISTS cfg(k TEXT PRIMARY KEY,v TEXT)',
     'CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT,gender TEXT,photo TEXT,seen INT)',
     'CREATE TABLE IF NOT EXISTS banned(id TEXT PRIMARY KEY)',
     'CREATE TABLE IF NOT EXISTS blocks(a TEXT,b TEXT,PRIMARY KEY(a,b))',
     'CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT,rby TEXT,target TEXT,why TEXT,t INT,msgs TEXT)',
     'CREATE TABLE IF NOT EXISTS msgs(room TEXT,frm TEXT,txt TEXT,ts INT)',
     'CREATE TABLE IF NOT EXISTS daily(day TEXT PRIMARY KEY,msgs INT DEFAULT 0,voice INT DEFAULT 0,chats INT DEFAULT 0,secs INT DEFAULT 0,vis INT DEFAULT 0,peak INT DEFAULT 0,m INT DEFAULT 0,f INT DEFAULT 0,o INT DEFAULT 0)',
     'CREATE TABLE IF NOT EXISTS hours(k TEXT PRIMARY KEY,n INT)',
     'CREATE TABLE IF NOT EXISTS seen(day TEXT,id TEXT,PRIMARY KEY(day,id))',
     'CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v INT)',
     'CREATE TABLE IF NOT EXISTS fails(ip TEXT PRIMARY KEY,n INT,t INT)'].forEach(q => this.sql.exec(q));
    const kv = k => (this.sql.exec('SELECT v FROM kv WHERE k=?', k).toArray()[0] || { v: 0 }).v;
    this.peak = kv('peakOnline'); this.pm = kv('peakMpm'); this.mm = { min: 0, n: 0 }; this.vs = new Set(); this.h = {}; this.fl = false; this.zero();
    if (!this.cfg().seeded) this.setCfg({ ...CONTENT, badWords: WORDS, maintenance: false, seeded: true });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  zero() { this.c = { msgs: 0, voice: 0, chats: 0, secs: 0, vis: 0, peak: 0, m: 0, f: 0, o: 0, dirty: false }; this.h = {}; }
  mark() { this.c.dirty = true; if (!this.fl) { this.fl = true; this.ctx.storage.setAlarm(Date.now() + 8000); } }
  tick() { const t = Date.now() + 6 * 3600e3; return { d: new Date(t).toISOString().slice(0, 10), h: new Date(t).toISOString().slice(11, 13) }; }
  flush() {
    const c = this.c; if (!c.dirty) return; const d = this.tick().d, s = this.sql;
    s.exec('INSERT OR IGNORE INTO daily(day) VALUES(?)', d);
    s.exec('UPDATE daily SET msgs=msgs+?,voice=voice+?,chats=chats+?,secs=secs+?,vis=vis+?,peak=MAX(peak,?),m=m+?,f=f+?,o=o+? WHERE day=?', c.msgs, c.voice, c.chats, c.secs, c.vis, c.peak, c.m, c.f, c.o, d);
    for (const k in this.h) s.exec('INSERT INTO hours VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET n=n+?2', k, this.h[k]);
    s.exec('INSERT OR REPLACE INTO kv VALUES(?,?)', 'peakOnline', this.peak); s.exec('INSERT OR REPLACE INTO kv VALUES(?,?)', 'peakMpm', this.pm);
    this.zero();
  }
  count(kind) {
    const t = this.tick(), c = this.c; c.msgs++; if (kind === 'voice') c.voice++;
    const k = t.d + ' ' + t.h; this.h[k] = (this.h[k] || 0) + 1;
    const min = Math.floor(Date.now() / 60000); if (this.mm.min !== min) this.mm = { min, n: 0 };
    if (++this.mm.n > this.pm) this.pm = this.mm.n; this.mark();
  }
  analytics() {
    this.flush(); const q = (s, ...a) => this.sql.exec(s, ...a).toArray(), d = this.tick().d, kv = k => (q('SELECT v FROM kv WHERE k=?', k)[0] || { v: 0 }).v;
    const hrs = Array(24).fill(0); for (const r of q('SELECT k,n FROM hours WHERE k LIKE ?', d + ' %')) hrs[Number(r.k.slice(11))] = r.n;
    return {
      day: d, today: q('SELECT * FROM daily WHERE day=?', d)[0] || { msgs: 0, voice: 0, chats: 0, secs: 0, vis: 0, peak: 0, m: 0, f: 0, o: 0 },
      days: q('SELECT * FROM daily ORDER BY day DESC LIMIT 7').reverse(),
      total: q('SELECT COALESCE(SUM(msgs),0) msgs,COALESCE(SUM(voice),0) voice,COALESCE(SUM(chats),0) chats,COALESCE(SUM(secs),0) secs,COUNT(*) days FROM daily')[0],
      hours: hrs, peakOnline: Math.max(kv('peakOnline'), this.peak), peakMpm: Math.max(kv('peakMpm'), this.pm),
      mpm: this.mm.min === Math.floor(Date.now() / 60000) ? this.mm.n : 0
    };
  }
  cfg() { const o = {}; for (const r of this.sql.exec('SELECT k,v FROM cfg')) o[r.k] = JSON.parse(r.v); return o; }
  setCfg(o) { for (const k in o) this.sql.exec('INSERT OR REPLACE INTO cfg VALUES(?,?)', k, JSON.stringify(o[k])); }
  pub() { const c = this.cfg(); delete c.badWords; delete c.seeded; return c; }
  att(w) { return w.deserializeAttachment() || {}; }
  put(w, a) { w.serializeAttachment(a); }
  find(id) { return this.ctx.getWebSockets().find(w => this.att(w).id === id); }
  send(w, o) { try { w.send(JSON.stringify(o)); } catch {} }
  all(o) { const s = JSON.stringify(o); for (const w of this.ctx.getWebSockets()) try { w.send(s); } catch {} }
  banned(id) { return this.sql.exec('SELECT 1 FROM banned WHERE id=?', id).toArray().length > 0; }
  blocked(a, b) { return this.sql.exec('SELECT 1 FROM blocks WHERE (a=?1 AND b=?2) OR (a=?2 AND b=?1)', a, b).toArray().length > 0; }
  online(force) { const n = this.ctx.getWebSockets().length; if (n > this.peak) { this.peak = n; this.mark(); } if (n > this.c.peak) { this.c.peak = n; this.mark(); }
    if (!force && Date.now() - this.lo < 2000) return; this.lo = Date.now(); this.all({ t: 'online', n }); }
  clean(t) {
    for (const x of (this.cfg().badWords || '').split(',').map(s => s.trim()).filter(Boolean))
      t = t.replace(new RegExp('(?<![\\p{L}\\p{M}])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{M}])', 'giu'), '***');
    return t.replace(/(https?:\/\/|www\.)\S+/gi, '[link]').replace(/(\+?88)?0?1[3-9][\d\s-]{8,11}/g, '[number]');
  }
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
      const [c, s] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(s); this.put(s, { st: 'idle' });
      this.send(s, { t: 'config', cfg: this.pub() }); this.send(s, { t: 'online', n: this.ctx.getWebSockets().length }); this.online();
      return new Response(null, { status: 101, webSocket: c });
    }
    if (u.pathname === '/lock') {
      const { ip, ok } = await req.json(), now = Date.now(), r = this.sql.exec('SELECT n,t FROM fails WHERE ip=?', ip).toArray()[0];
      if (ok === undefined) return json({ locked: !!r && r.n >= 5 && now - r.t < 900000 });
      if (ok) this.sql.exec('DELETE FROM fails WHERE ip=?', ip);
      else this.sql.exec('INSERT INTO fails(ip,n,t) VALUES(?1,1,?2) ON CONFLICT(ip) DO UPDATE SET n=CASE WHEN ?2-t>900000 THEN 1 ELSE n+1 END,t=?2', ip, now);
      return json({ ok: true });
    }
    if (u.pathname.startsWith('/admin/')) return this.admin(req, u.pathname.slice(7));
    return new Response('Not found', { status: 404 });
  }
  profile(p) {
    p = p || {}; const name = String(p.name || '').trim().slice(0, 20);
    if (!name || this.clean(name) !== name || !GENDERS.includes(p.gender)) return null;
    const photo = typeof p.photo === 'string' && p.photo.startsWith('data:image/') && p.photo.length < 30000 ? p.photo : '';
    return { name, gender: p.gender, photo };
  }
  peer(id) { return this.sql.exec('SELECT id,name,gender,photo FROM users WHERE id=?', id).toArray()[0] || { id, name: 'Stranger', gender: '', photo: '' }; }
  end(ws) {
    const a = this.att(ws);
    if (a.st === 'chat' && a.peer) {
      const o = this.find(a.peer);
      if (o) { const b = this.att(o); if (b.peer === a.id) { b.st = 'idle'; b.peer = null; this.put(o, b); this.send(o, { t: 'ended' }); } }
      if (a.cs) this.c.secs += Math.min(10800, Math.round((Date.now() - a.cs) / 1000)), this.mark();
      if (!this.fl) { this.fl = true; this.ctx.storage.setAlarm(Date.now() + 8000); }
    }
    a.st = 'idle'; a.peer = null; this.put(ws, a);
  }
  async alarm() {
    this.fl = false; this.flush();
    const s = this.sql, t = Date.now(); s.exec('DELETE FROM msgs WHERE ts<?', t - 600000);
    s.exec('DELETE FROM seen WHERE day<?', new Date(t + 6 * 3600e3 - 3 * 864e5).toISOString().slice(0, 10));
    s.exec('DELETE FROM hours WHERE k<?', new Date(t + 6 * 3600e3 - 8 * 864e5).toISOString().slice(0, 10));
    if (s.exec('SELECT COUNT(*) n FROM msgs').toArray()[0].n > 0) { this.fl = true; this.ctx.storage.setAlarm(t + 60000); }
  }
  match(ws) {
    const a = this.att(ws), ok = (w, g) => w === 'any' || w === g;
    for (const o of this.ctx.getWebSockets()) {
      if (o === ws) continue; const b = this.att(o);
      if (b.st !== 'wait' || b.id === a.id || !ok(a.w, b.g) || !ok(b.w, a.g) || this.blocked(a.id, b.id)) continue;
      a.st = b.st = 'chat'; a.peer = b.id; b.peer = a.id; a.cs = b.cs = Date.now(); this.c.chats++; this.mark(); this.put(ws, a); this.put(o, b);
      this.send(ws, { t: 'matched', peer: this.peer(b.id) }); this.send(o, { t: 'matched', peer: this.peer(a.id) }); return;
    }
  }
  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    let a = this.att(ws);
    if (m.t === 'hello') {
      const id = String(m.id || ''); if (!/^[\w-]{8,40}$/.test(id)) return;
      a.id = id; this.put(ws, a);
      const d = this.tick().d, key = d + id;
      if (!this.vs.has(key)) { this.vs.add(key); if (this.sql.exec('INSERT OR IGNORE INTO seen VALUES(?,?)', d, id).rowsWritten > 0) { this.c.vis++; this.mark(); } }
      if (this.banned(id)) this.send(ws, { t: 'banned' }); return;
    }
    if (!a.id) return;
    const now = Date.now(); if (now - (a.l || 0) < 350) return; a.l = now; this.put(ws, a);
    if (this.banned(a.id)) return this.send(ws, { t: 'banned' });
    if (this.cfg().maintenance) return this.send(ws, { t: 'config', cfg: this.pub() });
    if (m.t === 'leave') { this.end(ws); return; }
    if (m.t === 'find') {
      const p = this.profile(m.p); if (!p) return this.send(ws, { t: 'error', e: 'name' });
      this.end(ws); a = this.att(ws); a.st = 'wait'; a.g = p.gender; a.w = ['Male', 'Female'].includes(m.want) ? m.want : 'any'; this.put(ws, a);
      this.sql.exec('INSERT OR REPLACE INTO users VALUES(?,?,?,?,?)', a.id, p.name, p.gender, p.photo, now);
      this.c[{ Male: 'm', Female: 'f' }[p.gender] || 'o']++; this.mark();
      this.send(ws, { t: 'searching' }); this.match(ws); return;
    }
    const o = a.st === 'chat' ? this.find(a.peer) : null;
    if (m.t === 'msg' || m.t === 'voice') {
      if (!o || this.att(o).peer !== a.id) return this.end(ws);
      if (m.t === 'msg') {
        const text = this.clean(String(m.text || '').slice(0, 500)).trim(); if (!text) return;
        this.sql.exec('INSERT INTO msgs VALUES(?,?,?,?)', room(a.id, a.peer), a.id, text, now); this.send(o, { t: 'msg', text }); this.count('msg');
      } else if (typeof m.audio === 'string' && m.audio.startsWith('data:audio/') && m.audio.length < 400000) { this.send(o, { t: 'msg', audio: m.audio }); this.count('voice'); }
      return;
    }
    const pid = String(m.peer || '').slice(0, 40);
    if (m.t === 'report' && pid) {
      const rows = this.sql.exec('SELECT frm,txt FROM msgs WHERE room=? AND ts>? ORDER BY ts DESC LIMIT 15', room(a.id, pid), now - 600000).toArray().reverse();
      this.sql.exec('INSERT INTO reports(rby,target,why,t,msgs) VALUES(?,?,?,?,?)', a.id, pid, String(m.why || '').slice(0, 200), now, JSON.stringify(rows));
      return this.send(ws, { t: 'reported' });
    }
    if (m.t === 'block' && pid) { this.sql.exec('INSERT OR IGNORE INTO blocks VALUES(?,?)', a.id, pid); this.end(ws); }
  }
  webSocketClose(ws) { this.end(ws); this.online(); }
  webSocketError(ws) { this.end(ws); this.online(); }
  async admin(req, p) {
    const b = req.method === 'POST' ? await req.json().catch(() => ({})) : {}, id = String(b.id || '').slice(0, 40);
    if (p === 'state') {
      const at = this.ctx.getWebSockets().map(w => this.att(w)), q = this.sql, rows = s => q.exec(s).toArray();
      return json({
        stats: { online: at.length, waiting: at.filter(x => x.st === 'wait').length, chatting: at.filter(x => x.st === 'chat').length >> 1, users: rows('SELECT COUNT(*) n FROM users')[0].n, blocked: rows('SELECT COUNT(*) n FROM banned')[0].n, reports: rows('SELECT COUNT(*) n FROM reports')[0].n },
        users: rows('SELECT id,name,gender,photo,seen FROM users ORDER BY seen DESC LIMIT 300'),
        banned: rows('SELECT id FROM banned').map(r => r.id),
        reports: rows('SELECT id,rby,target,why,t,msgs FROM reports ORDER BY id DESC LIMIT 100').map(r => ({ ...r, msgs: JSON.parse(r.msgs) })),
        config: this.cfg(), an: this.analytics()
      });
    }
    if (p === 'config') {
      const o = {}, strs = ['siteName', 'heading', 'tagline', 'rules', 'notice', 'support', 'credit', 'mTitle', 'mText', 'badWords'];
      for (const k of strs) if (typeof b[k] === 'string') o[k] = b[k].slice(0, 5000);
      if (o.support && !/^https:\/\//.test(o.support)) delete o.support;
      if (typeof b.maintenance === 'boolean') o.maintenance = b.maintenance;
      this.setCfg(o);
      if (o.maintenance) for (const w of this.ctx.getWebSockets()) this.end(w);
      this.all({ t: 'config', cfg: this.pub() }); return json({ ok: true });
    }
    if (p === 'user') {
      if (b.del) this.sql.exec('DELETE FROM users WHERE id=?', id);
      else {
        if (typeof b.name === 'string') this.sql.exec('UPDATE users SET name=? WHERE id=?', b.name.trim().slice(0, 20) || 'Stranger', id);
        if (GENDERS.includes(b.gender)) this.sql.exec('UPDATE users SET gender=? WHERE id=?', b.gender, id);
        if (b.removePhoto) this.sql.exec("UPDATE users SET photo='' WHERE id=?", id);
      }
      return json({ ok: true });
    }
    if (p === 'ban') {
      if (b.on) { this.sql.exec('INSERT OR IGNORE INTO banned VALUES(?)', id); const w = this.find(id); if (w) { this.end(w); this.send(w, { t: 'banned' }); } }
      else this.sql.exec('DELETE FROM banned WHERE id=?', id);
      return json({ ok: true });
    }
    if (p === 'report/delete') { this.sql.exec('DELETE FROM reports WHERE id=?', Number(b.id)); return json({ ok: true }); }
    return json({ error: 'Not found' }, 404);
  }
}
