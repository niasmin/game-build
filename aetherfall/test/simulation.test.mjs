import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { offline } from '../public/offline.js';
import { createSimulation } from '../public/simulation.js';
import { classes, quests } from '../public/data.js';

test('offline transport delivers game state, closes and restores local progress', async () => {
  const messages = [];
  const join = { type:'join', cls:2, name:'ราตรี' };
  const start = () => offline(msg => messages.push(msg));
  let session = start();
  try {
    session.send(join);
    session.send({ type:'buy' });
    await delay(180);
    assert.deepEqual(messages.slice(0,3).map(m => m.type),['hello','welcome','state']);
    const saved = messages.at(-1).me;
    assert.equal(saved.potions,6);
    session.close();
    const n = messages.length;
    await delay(100);
    assert.equal(messages.length,n);
    session = start();
    session.send({ ...join, name:'ใหม่' });
    await delay(180);
    assert.equal(messages.at(-1).me.name,saved.name);
    assert.equal(messages.at(-1).me.gold,saved.gold);
  } finally { session.close(); }
});

// Run the same world ticks as a multiplayer server without network delays.
function start(cls) {
  let snapshot;
  const socket = { bufferedAmount:0 };
  const world = createSimulation({
    randomUUID, readSave:()=>null, writeSave:()=>{}, saveFile:()=>null,
    send:(_,data) => { if (data.type === 'state') snapshot = data; },
  });
  world.join(socket,{ token:randomUUID(), cls, name:'ทดสอบ' });
  const tick = () => { world.update(); return snapshot; };
  const order = msg => world.order(socket.player,msg);
  return {tick,order};
}
for (const [cls, hero] of classes.entries()) {
  test(hero.name + ' can clear all 27 quests and reach level 100', t => {
    const {tick,order} = start(cls);
    let skills = new Set(), deaths = 0, casts = 0, telegraphs = 0;
    for (let i = 0; i < 90000; i++) {
      const {me,enemies,events} = tick();
      for (const e of events) {
        if (e.type === 'cast' && e.id === me.id) { skills.add(e.slot); casts++; }
      }
      if (enemies.some(m => m.cast)) telegraphs++;
      if (me.dead) {
        order({ type:'revive' });
        deaths++;
        continue;
      }
      const q = quests[me.quest];
      if (!q && me.lv === 100) {
        t.diagnostic('Cleared in ' + i/20 + 's, ' + deaths + ' revives, ' + casts + ' casts');
        assert.equal(skills.size,5);
        assert.ok(telegraphs);
        assert.equal(me.zone,8);
        assert.equal(me.xp,0);
        return;
      }
      if (q && me.progress >= q.count) { order({type:'claim'}); continue; }
      const desired = q ? Math.floor(q.kind / 3) : 8;
      if (desired > me.zone) order({type:'travel',zone:desired});
      if (me.potions < 3 && me.gold >= 15) order({type:'buy'});
      if (me.hp < me.maxHp * .55 && me.potions) order({type:'potion'});
      for (const item of me.bag) {
        const gear = me.gear[item.slot];
        order({ type:!gear || gear.atk + gear.def < item.atk + item.def ? 'equip' : 'sell', id:item.id });
      }
      const dist = m => Math.hypot(m.x - me.x,m.y - me.y);
      enemies.sort((a,b) => dist(a) - dist(b));
      const enemy = enemies.find(m => m.kind === q?.kind) || enemies[0];
      if (!enemy || i % 4) continue;
      for (const slot of [4,2,1,3,0]) {
        const s = hero.skills[slot];
        if (me.cd[slot] || me.mp < s.mp || me.lv < s.lv) continue;
        if (slot === 3 && dist(enemy) > s.range) continue;
        order({ type:'cast', slot, target:enemy.id });
        break;
      }
    }
    assert.fail('Quest chain stalled at quest ' + tick().me.quest);
  });
}

function starsFixture(cls) {
  const world = createSimulation({
    randomUUID, readSave:() => ({ lv:4 }), writeSave:()=>{}, saveFile:key => key,
    send:(socket,data) => { if (data.type === 'state') socket.snapshot = data; },
  });
  function add(overrides = {}) {
    const socket = { bufferedAmount:0 };
    world.join(socket, { token:randomUUID(), cls, name:'ดารา' });
    return Object.assign(socket.player, {
      x:1440, y:330, hp:40, shield:0, combat:performance.now(), ...overrides,
    });
  }
  const caster = add();
  const cast = slot => world.order(caster,{type:'cast',slot,target:'e2-0'});
  return {world, caster, cast, add};
}

test('ประสานดารา uses a fixed 10-second window with distinct skills only', () => {
  const {world,caster,cast} = starsFixture(1);
  caster.hp = caster.maxHp;
  caster.shield = 20;
  cast(1);
  cast(0);
  for (let i = 0; i < 60; i++) world.update();
  cast(1);
  assert.deepEqual(caster.stars,[1]);
  assert.equal(caster.starTime,7);
  cast(3);
  world.update();
  assert.deepEqual(caster.socket.snapshot.me.stars,[1,3]);
  assert.equal(caster.socket.snapshot.me.starTime,6.95);
  for (let i = 0; i < 139; i++) world.update();
  assert.deepEqual(caster.stars,[]);
  assert.equal(caster.starTime,0);
  cast(1);
  assert.deepEqual(caster.stars,[1]);
  world.order(caster,{type:'travel',zone:0});
  assert.deepEqual(caster.stars,[]);
  assert.equal(caster.starTime,0);
});

for (const [cls, hero] of classes.entries()) {
  test('ประสานดารา ' + hero.name + ' affects the caster and living nearby allies only', () => {
    const {world,caster,cast,add} = starsFixture(cls);
    cast(1);
    cast(2);
    assert.deepEqual(caster.stars,[1,2]);
    const base = {x:caster.x, mp:10, cd:[1,2,3,4,5]};
    const ally = add({...base,x:caster.x - 340});
    const far = add({...base,x:caster.x - 341});
    const other = add({...base,zone:1});
    const dead = add({...base,dead:4});
    cast(4);
    assert.deepEqual(caster.stars,[]);
    assert.equal(caster.starTime,0);
    const event = {type:'stars',id:caster.id,cls,x:caster.x,y:caster.y};
    for (const p of [caster,ally,far,dead]) {
      assert.deepEqual(p.events.filter(e => e.type === 'stars'),[event]);
    }
    assert.ok(!other.events.some(e => e.type === 'stars'));
    for (const p of [far,other,dead]) {
      assert.equal(p.shield,0);
      assert.equal(p.hp,40);
      assert.equal(p.mp,10);
      assert.deepEqual(p.cd,[1,2,3,4,5]);
    }
    if (cls === 0) {
      assert.equal(caster.shield,5);
      assert.equal(ally.shield,5);
    } else if (cls === 1) {
      assert.equal(caster.mp,caster.maxMp - 10 - 14 - 32 + 25);
      assert.equal(ally.mp,35);
      assert.deepEqual(caster.cd,[0,0,2,0,13,0]);
      assert.deepEqual(ally.cd,[0,0,0,1,2]);
    } else {
      assert.equal(caster.hp,40 + Math.ceil(caster.maxHp / 4));
      assert.equal(ally.hp,40 + Math.ceil(ally.maxHp / 4));
    }
    world.update();
    assert.deepEqual(caster.socket.snapshot.me.stars,[]);
  });
}
