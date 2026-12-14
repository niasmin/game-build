import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { classes, zones, enemies, quests } from '../public/data.js';

async function start(t) {
  const SAVE_DIR = mkdtempSync(join(tmpdir(), 'aetherfall-'));
  const child = spawn(process.execPath, ['server.mjs'], {
    env:{ ...process.env,SUPABASE_DB_URL:'', PORT:'0', SAVE_DIR }, stdio:['ignore','pipe','inherit']
  });
  const sockets = [];
  t.after(async () => {
    for (const s of sockets) s.terminate();
    if (child.exitCode === null && child.kill()) await once(child,'exit');
    rmSync(SAVE_DIR,{ recursive:true, force:true });
  });
  const port = String((await once(child.stdout,'data'))[0]).match(/on (\d+)/)[1];
  const base = 'http://127.0.0.1:' + port;
  async function client(cls, name, token = randomUUID()) {
    const socket = new WebSocket(base.replace('http','ws') + '/ws');
    sockets.push(socket);
    const messages = [];
    const send = data => socket.send(JSON.stringify(data));
    socket.on('message', raw => messages.push(JSON.parse(String(raw))));
    async function wait(type, fn = () => true) {
      const start = Date.now();
      while (Date.now() - start < 4500) {
        while (messages.length) {
          const msg = messages.shift();
          if (msg.type === type && fn(msg)) return msg;
        }
        await delay(10);
      }
      throw new Error('Timed out waiting for ' + type + ' from ' + name);
    }
    await wait('hello');
    send({ type:'join', cls, name, token });
    const {id} = await wait('welcome');
    return { id, send, wait, token, socket, state:fn => wait('state',fn) };
  }
  return {base,client};
}

test('catalog links all skills, maps, enemies and quest targets', () => {
  assert.equal(classes.length,3);
  for (const cls of classes) {
    assert.deepEqual(cls.skills.map(s => s.lv),[1,1,1,2,4]);
    assert.equal(cls.skills[0].mp,0);
  }
  assert.equal(zones.length,12);
  assert.equal(quests.length,27);
  for (const q of quests) assert.ok(q.desc.includes(enemies[q.kind].name));
});

test('combat is authoritative and shared, private rewards persist per class', { timeout:18000 }, async t => {
  const {client,base} = await start(t);
  assert.equal((await fetch(base + '/data.js')).status,200);
  assert.equal((await fetch(base + '/server.mjs')).status,404);
  const a = await client(1,'เมฆา');
  const b = await client(2,'นที');
  const both = await a.state(s => s.players.length === 2);
  assert.equal(both.online,2);
  assert.equal(both.players.find(p => p.id === b.id).bag,undefined);
  assert.equal(JSON.stringify(both).includes(a.token), false);
  a.send({ type:'chat', text:'สวัสดีสหาย' });
  await b.state(s => s.events.some(e => e.id === a.id && e.text === 'สวัสดีสหาย'));
  const target = both.enemies.find(m => m.kind === 0 && Math.hypot(m.x - 1050,m.y - 700) < 325).id;
  a.send({ type:'cast', slot:0, target });
  await b.state(s => s.events.some(e => e.type === 'hit' && e.id === target));
  b.send({ type:'cast', slot:1, target });
  b.send({ type:'cast', slot:2, target });
  const {me} = await a.state(s => s.me.progress === 1);
  assert.equal(me.bag.length,1);
  assert.equal((await b.state(s => s.me.progress === 1)).me.xp,me.xp);
  const item = me.bag[0];
  a.send({ type:'equip', id:item.id });
  a.send({ type:'buy' });
  a.send({ type:'travel', zone:2 });
  a.send({ type:'cast', slot:4 });
  a.send({ type:'claim' });
  const equipped = await a.state(s => s.me.potions === 6);
  assert.equal(equipped.me.gear[item.slot].id,item.id);
  assert.equal(equipped.me.gold,me.gold - 15);
  assert.equal(equipped.me.zone,0);
  assert.equal(equipped.me.cd[4],0);
  assert.equal(equipped.me.quest,0);
  const takeover = await client(1,'ชื่อใหม่',a.token);
  const restored = (await takeover.state()).me;
  assert.equal(restored.name,'เมฆา');
  assert.equal(restored.gear[item.slot].id,item.id);
  assert.equal(restored.progress,1);
  const other = await client(0,'นักดาบ',a.token);
  const untouched = (await other.state()).me;
  assert.equal(untouched.gold,50);
  assert.equal(untouched.progress,0);
  assert.equal(untouched.gear[item.slot],null);
  other.send({ type:'cast', slot:0, target:'e2-0' });
  await other.state(s => s.me.x > untouched.x + 10);
  other.send({ type:'move', dx:0, dy:0 });
  await delay(150);
  const x = (await other.state()).me.x;
  await delay(150);
  assert.equal((await other.state()).me.x,x);
});

test('HTTP fallback shares the WebSocket world and supports disconnect', {timeout:10000}, async t => {
  const {base,client} = await start(t);
  const a = await client(0,'อรุณ');
  const post = (url, body) => fetch(base+url,{method:'POST',body:JSON.stringify(body)});
  const {key} = await (await post('/connect',{})).json();
  const poll = async (messages=[],close=false) => (await post('/poll',{key,messages,close})).json();
  const connected = await poll([{type:'join',token:randomUUID(),cls:1,name:'ดาว'}]);
  assert.deepEqual(connected.map(m => m.type),['hello','welcome']);
  await a.state(s => s.players.length === 2);
  a.send({ type:'chat',text:'ทดสอบ' });
  await a.state(s => s.events.some(e => e.type === 'chat'));
  await delay(130);
  const received = await poll();
  assert.equal(received.length,1);
  assert.equal(received[0].players.length,2);
  assert.ok(received[0].events.some(e => e.text === 'ทดสอบ'));
  await poll([],true);
  assert.equal((await post('/poll',{key,messages:[]})).status,410);
  assert.equal((await a.state(s => s.players.length === 1)).online,1);
});
