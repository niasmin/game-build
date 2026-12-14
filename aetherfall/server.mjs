import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { storage } from './storage.mjs';
import { createSocial } from './public/social.js';
import { createSimulation } from './public/simulation.js';
import { EventEmitter } from 'node:events';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = resolve(ROOT, 'public');
const SAVE = resolve(process.env.SAVE_DIR || resolve(ROOT, 'saves'));
mkdirSync(SAVE, { recursive: true, mode: 0o700 });
const store = storage(SAVE);
const social = createSocial(store);
const remote=process.env.SUPABASE_DB_URL ? await (await import('./cloud.mjs')).cloud(store,process.env.SUPABASE_DB_URL) : null
let adminName = null;
if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
  // Seed before accepting connections. A pre-existing user cannot acquire the
  // admin role just because an operator selected the same account name.
  const { ADMIN_USERNAME:name, ADMIN_PASSWORD:password } = process.env;
  let result = await store.authenticate(false, name, password);
  if (result.error) result = await store.authenticate(true, name, password);
  if (result.error) throw Error('Admin bootstrap refused: ' + result.error);
  adminName = result.username;
  store.revoke(result.token);
}
const limits = new Map();
const cookie = req => req.headers.cookie?.match(/(?:^|;\s*)aetherfall_sid=([0-9a-f]{64})(?:;|$)/)?.[1];
function foreign(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site !== 'same-origin' && site !== 'none';
  if (!req.headers.origin) return false;
  try {
    const origin = new URL(req.headers.origin);
    return origin.host !== req.headers.host && origin.host !== req.headers['x-forwarded-host'];
  } catch { return true; }
}
function describe(account) {
  if (!account) return {};
  const chars = {};
  for (let cls = 0; cls < 3; cls++) {
    const char = store.readSave(store.saveFile(account.savekey, cls));
    if (char) chars[cls] = {name:char.name,lv:char.lv,look:char.look,job:char.job};
  }
  return { username:account.username, chars, admin:account.username === adminName };
}
function logout(token) {
  if (!token) return;
  store.revoke(token);
  for (const socket of [...ws.clients,...polling.values()]) {
    if (socket.sessionToken === token) socket.close(4001,'Session ended');
  }
}
async function auth(req, res) {
  const reply = (data,status = 200) => {
    res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  const fail = (error,status = 400) => reply({error},status);
  try {
    if (foreign(req)) return fail('ไม่อนุญาตการเชื่อมต่อจากเว็บไซต์อื่น',403);
    const path = req.url.split('?')[0];
    const old = cookie(req);
    if(req.method==='GET'&&path==='/api/gm'){
      if(!adminName||store.session(old)?.username!==adminName)return fail('GM only',403)
      return reply({online:world.online,minutes:Math.floor(process.uptime()/60),store:remote?'Supabase':'SQLite',
        characters:store.db.prepare('SELECT count(*) n FROM characters').get().n,
        reports:store.db.prepare('SELECT name,reason,stamp FROM reports JOIN characters ON target=file ORDER BY stamp DESC LIMIT 50').all()})
    }
    if (req.method === 'GET' && path === '/api/session') return reply(describe(store.session(old)));
    if (req.method !== 'POST' || !['/api/register','/api/login','/api/logout'].includes(path))
      return fail('ไม่พบหน้านี้',404);
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
    const issue = token => res.setHeader('Set-Cookie',
      'aetherfall_sid=' + (token || '') + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
      (token ? store.sessionAge : 0) + (secure ? '; Secure' : ''));
    if (path === '/api/logout') {
      logout(old);
      issue(null);
      return reply({});
    }
    const ip = req.socket.remoteAddress;
    const now = Date.now();
    if (!limits.has(ip) || limits.get(ip).until <= now) limits.set(ip,{count:0,until:now+60_000});
    if (++limits.get(ip).count > 40) return fail('ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอหนึ่งนาที',429);
    let body = '', data;
    req.setEncoding('utf8');
    for await (const part of req) {
      body += part;
      if (body.length > 4096) return fail('ข้อมูลมีขนาดใหญ่เกินไป',413);
    }
    try { data = JSON.parse(body); } catch { return fail('ข้อมูลไม่ถูกต้อง'); }
    const result = await store.authenticate(path === '/api/register', data?.username, data?.password);
    if (result.error) return fail(result.error);
    logout(old);
    issue(result.token);
    reply(describe(store.session(result.token)));
  } catch (e) {
    console.error('Account operation failed', e.code);
    if (!res.headersSent) fail('ไม่สามารถดำเนินการได้ กรุณาลองใหม่',500);
  }
}

const mime = {
  webmanifest:'application/manifest+json',html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml',
  json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  png: 'image/png', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
  ico: 'image/x-icon', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4:'video/mp4'
};
const http = createServer((req, res) => {
  if (req.url.startsWith('/api/')) return auth(req,res);
  if (req.method === 'POST') return handlePoll(req, res);
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(url.pathname);
    const file = resolve(PUBLIC, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(PUBLIC + sep)) return res.writeHead(403).end();
    const stat = statSync(file);
    if (!stat.isFile()) return res.writeHead(404).end();
    const ext = file.split('.').pop().toLowerCase();
    const type = mime[ext] || 'application/octet-stream';
    const tag = '"' + stat.size + '-' + stat.mtimeMs + '"';
    if (req.headers['if-none-match'] === tag) return res.writeHead(304).end();
    res.writeHead(200, {
      'Content-Type': type + (/^(text\/|image\/svg|application\/json)/.test(type) ? '; charset=utf-8' : ''),
      'Content-Length': stat.size,
      'ETag': tag,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});
const ws = new WebSocketServer({ server: http, maxPayload: 4096, perMessageDeflate: false,
  verifyClient:({req}) => !foreign(req) });

const send = (socket, data) => {
  if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 262144)
    socket.send(typeof data === 'string' ? data : JSON.stringify(data));
};


const world = createSimulation({ send, ...store, randomUUID, social });
const { join, order, disconnect, update, saveAll, tickSeconds } = world;
function onConnection(socket,req) {
  socket.sessionToken = cookie(req);
  send(socket, { type:'hello', online:world.online });
  socket.alive = true;
  socket.on('pong', () => { socket.alive = true; });
  socket.on('error', () => socket.terminate());
  socket.on('close', () => disconnect(socket.player));
  let credit = 120, last = performance.now();
  socket.on('message', raw => {
    const now = performance.now();
    credit = Math.min(120, credit + (now - last) / 10);
    last = now;
    if (credit < 1 || socket.readyState !== WebSocket.OPEN) return;
    credit--;
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;
    if (socket.player) order(socket.player, msg);
    else if (msg.type === 'join') {
      const account = store.session(socket.sessionToken);
      socket.admin = !!account && account.username === adminName;
      socket.authed = !!account;
      if (account) socket.expiry = account.expires;
      else if (msg.account) return send(socket, {type:'error',text:'เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง'});
      join(socket, account ? {...msg,token:account.savekey} : msg);
    }
  });
}
ws.on('connection', onConnection);

// Fallback for web previews that cannot tunnel a WebSocket. Keep only
// the newest world snapshot between polls while preserving transient events.
const polling = new Map();
class PollSocket extends EventEmitter {
  key = randomUUID();
  readyState = WebSocket.OPEN;
  bufferedAmount = 0;
  seen = performance.now();
  queue = [];
  send(raw) {
    const msg = JSON.parse(raw);
    const prev = this.queue.at(-1);
    if (msg.type === 'state' && prev?.type === 'state') {
      msg.events = prev.events.concat(msg.events).slice(-128);
      this.queue.pop();
    }
    if (this.queue.length === 32) this.queue.shift();
    this.queue.push(msg);
  }
  close() {
    this.readyState = WebSocket.CLOSED;
    polling.delete(this.key);
    this.emit('close');
  }
  terminate() { this.close(); }
}
function handlePoll(req, res) {
  const path = req.url.split('?')[0];
  if (!['/connect','/poll'].includes(path)) return res.writeHead(404).end();
  if (foreign(req)) return res.writeHead(403).end();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  let body = '';
  req.setEncoding('utf8');
  req.on('error', () => res.destroy());
  req.on('data', chunk => {
    if (res.writableEnded) return;
    body += chunk;
    if (body.length > 16384) res.writeHead(413).end('{}');
  });
  req.on('end', () => {
    if (res.writableEnded) return;
    if (path === '/connect') {
      if (polling.size >= 300) return res.writeHead(503).end('{}');
      const socket = new PollSocket();
      polling.set(socket.key,socket);
      onConnection(socket,req);
      return res.end(JSON.stringify({ key:socket.key }));
    }
    let data;
    try { data = JSON.parse(body); } catch { return res.writeHead(400).end('{}'); }
    const socket = polling.get(data?.key);
    if (!socket) return res.writeHead(410).end('{}');
    if (!Array.isArray(data.messages) || data.messages.length > 128) return res.writeHead(400).end('{}');
    socket.seen = performance.now();
    for (const message of data.messages) socket.emit('message', JSON.stringify(message));
    res.end(JSON.stringify(socket.queue));
    socket.queue = [];
    if (data.close) socket.close();
  });
}
setInterval(() => {
  for (const socket of polling.values()) if (performance.now() - socket.seen > 20000) socket.close();
  for (const socket of [...polling.values(), ...ws.clients]) {
    if (socket.expiry && socket.expiry <= Date.now()) socket.close(4001,'Session expired');
  }
  for (const [ip,entry] of limits) if (entry.until < Date.now()) limits.delete(ip);
}, 1000);
setInterval(update, tickSeconds * 1000);
const autosave=setInterval(()=>{saveAll();remote?.flush().catch(()=>{console.error("Cloud save failed");process.exit(1)})},2000);
setInterval(() => {
  for (const socket of ws.clients) {
    if (!socket.alive) socket.terminate();
    else {
      socket.alive = false;
      socket.ping();
    }
  }
}, 15000);
async function shutdown() {
  clearInterval(autosave);
  saveAll();
  if(remote){await remote.flush();await remote.close()}
  store.db.close();
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
http.listen(Number(process.env.PORT ?? 3000), '0.0.0.0', () => {
  const port = http.address().port;
  console.log('Aetherfall listening on ' + port);
  console.log('Open http://localhost:' + port);
  for (const adapter of Object.values(networkInterfaces()).flat()) {
    if (adapter.family === 'IPv4' && !adapter.internal)
      console.log('LAN  http://' + adapter.address + ':' + port);
  }
});
