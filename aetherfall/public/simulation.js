import {init,bonus,pulse,act,badges} from './chronicle.js'
import {initStar,modes,configure,rebirth,waves,finish,towerKind} from './ascension.js'
import {slots,rarityFor,rollBonus} from './equipment.js'
import {calendar,collect,recordKill} from './rewards.js'
import { classes, enemies, quests, zones, keepInside, LEVEL_CAP, nodes, zoneXP } from './data.js';
import {
  progressJoin, progressAttributes, progressSkill, progressDamage, progressSpecial, progressHit,
  progressDrop, progressGather, progressOrder, progressTick, progressLevel,
} from './progression.js';

function appearance(look, cls) {
  const value = (key, count, def=0) => {
    const n = look?.[key];
    return Number.isInteger(n) && n >= 0 && n < count ? n : def;
  };
  return {sex:value('sex',2,cls === 0 ? 0 : 1), hair:value('hair',3), color:value('color',6), face:value('face',3)};
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const randint = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = arr => arr[randint(0, arr.length - 1)];
const clean = (s, len) => typeof s === 'string'
  ? [...s.normalize().replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim()].slice(0, len).join('') : '';
function towards(point, target, step) {
  const d = dist(point, target);
  if (d < 0.001) return;
  const f = Math.min(1, step / d);
  point.x += (target.x - point.x) * f;
  point.y += (target.y - point.y) * f;
  keepInside(point);
}


// One world per online server or offline session. The host supplies the
// transport, ID source and persistent storage, never the gameplay rules.
export function createSimulation({ send, saveFile, readSave, writeSave, randomUUID, social = null, now = Date.now }) {
  const players = new Map();
  const CENTER = {x:1050, y:700};
  const instances = new Map();
  const ctx = {
    players, keepInside,together,notify, broadcast, emit, spawn, persistent, attributes, disconnect, startMatch, spawnWorld,
    gainXP, strike, heal, enemiesOf, alliesOf, randomUUID, loot, dist, tickSeconds:1/20,
  };
  const BAG_CAP = 24;
  const tickSeconds = 1 / 20;
  const round = x => Math.round(x * 100) / 100;
  const nextXP = lv => lv >= LEVEL_CAP ? 0 : 90 + (lv - 1) * 20 + Math.max(0,lv-9)*75;
  const lately = (time, sec) => performance.now() - time < sec * 1000;
  const place=p=>p.instance||((p.realm||0)*100+p.zone)
  function broadcast(zone, event) {
    for (const p of players.values()) {
      if (zone == null || place(p) === zone) p.events.push(event);
    }
  }
  function emit(entity, event) {
    broadcast(place(entity), event);
  }
  function together(a,b) {
    return a.zone === b.zone && place(a)===place(b);
  }
  function alliesOf(p) {
    return [...players.values()].filter(a => together(p,a) && a.team === p.team && !a.dead);
  }
  function monsters(p) {
    return instances.get(p.instance)?.mobs || realms[p.realm][p.zone] || [];
  }
  function enemiesOf(p) {
    if (p.zone === 11) return [...players.values()].filter(a => together(p,a) && a.team !== p.team && !a.dead);
    return monsters(p).filter(live);
  }
  function notify(p, text) {
    if (p.lastText === text && lately(p.textTime, 1.6)) return;
    p.textTime = performance.now();
    p.lastText = text;
    p.events.push({ type:'notice', text });
  }
  function actor(p, perspective) {
    const { id, name, cls, lv, x, y, hp, maxHp, mp, maxMp, zone, dir, dead, shield } = p;
    const gearView = {};
    for (const [slot,item] of Object.entries(p.gear)) {
      gearView[slot] = item ? {plus:item.plus || 0,rarity:item.rarity} : null;
    }
    return { title:p.prog.book.title?badges[p.prog.book.title]:'',hide:p.hide,ward:p.ward,spirit:p.spirit,path:p.prog.book.path,style:p.prog.star, awake:p.awake,charge:p.charge,id, name, cls, lv, x:round(x), look:p.look, job:p.job, pet:p.pet, gearView, team:p.team,
      hostile:zone === 11 && p.team !== perspective.team, frozen:p.frozen, guildName:p.guildName || null, y:round(y), hp:Math.ceil(hp), maxHp,
      mp:Math.floor(mp), maxMp, zone, dir, dead:round(dead), shield:round(shield) };
  }
  function persistent(p) {
    const { name, cls, lv, xp, zone, gold, potions, bag, gear, quest, progress } = p;
    return { name, cls, lv, xp, zone:p.instance ? p.returnZone : zone, gold, potions, bag, gear, quest, progress,
      look:p.look, power:p.power, bosses:p.bosses, job:p.job, pet:p.pet, prog:p.prog };
  }
  function save(p) {
    if (!p.dirty) return;
    try {
      writeSave(p.file, persistent(p));
      p.dirty = false;
    } catch (err) {
      console.error('Save failed:', err.code);
      notify(p, 'บันทึกตัวละครไม่สำเร็จ กำลังลองอีกครั้ง');
    }
  }
  function character(p) {
    const { atk, def, cd, potionCd } = p;
    const room = instances.get(p.instance);
    return { ...persistent(p), ...actor(p,p), atk, def, next:nextXP(p.lv), cd:cd.map(round),
      social:social?.snapshot(p,ctx) || null,
      realm:p.realm,roll:p.roll,ultimate:p.ultimate,worlds:realms[p.realm].flatMap((list,z)=>list.some(m=>m.kind===29&&m.hp>0)?[z]:[]),
      dungeon:p.zone === 10 ? {mode:room.mode,floor:room.floor,wave:room.wave,total:room.waves?.length,id:room.id, size:room.size, lv:room.lv, cleared:room.cleared, left:room.left} : null,
      arena:p.zone === 11 ? {id:room.id, war:room.war, team:p.team, left:room.left, winner:room.winner} : null,
      potionCd:round(potionCd), stars:[...p.stars], starTime:p.starTime };
  }
  function attributes(p) {
    const rank = p.lv - 1;
    p.maxHp = [245,195,170][p.cls] + rank * [24,20,19][p.cls];
    p.maxMp = [100,110,140][p.cls] + rank * 3;
    p.atk = [21,20,23][p.cls] + rank * 4;
    p.def = [5,3,2][p.cls] + rank * 1;
    for (const i of Object.values(p.gear)) {
      if (i) {
        p.atk += i.atk;
        p.def += i.def;
      }
    }
    p.critBonus = 0;
    p.moveBonus = 0;
    progressAttributes(p,ctx);bonus(p)
    const rankBonus=p.prog.star.rebirth
    p.atk+=40*rankBonus
    p.def+=15*rankBonus
    p.maxHp+=300*rankBonus
    p.power = Math.round(p.atk * 6 + p.def * 4 + p.maxHp * .4 + p.maxMp * .2);
    p.hp = Math.min(p.hp ?? p.maxHp,p.maxHp);
    p.mp = Math.min(p.mp ?? p.maxMp,p.maxMp);
    p.dirty = true;
  }
  function stopMoving(p) {
    p.goal = null;
    p.vector = null;
    p.queued = null;
    p.gather = null;
  }
  function spawn(p) {
    stopMoving(p);
    resetStars(p);
    Object.assign(p, CENTER, { dead:0, frozen:0, burn:null, hp:p.maxHp, mp:p.maxMp, shield:2, combat:-Infinity });
    const nearby = [...players.values()].filter(other => other !== p && together(other,p) && dist(other, p) < 145).length;
    if (nearby) {
      p.x += Math.round(Math.cos(nearby * 2.4) * 84);
      p.y += Math.round(Math.sin(nearby * 2.4) * 84);
    }
  }
  function join(socket, msg) {
    const {token, cls} = msg;
    const name = clean(msg.name, 20);
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{12,128}$/.test(token) || !Number.isInteger(cls) || !classes[cls] || !name)
      return send(socket, { type:'error', text:'กรุณาตั้งชื่อและเลือกอาชีพก่อนเริ่มเล่น' });
    const file = saveFile(token, cls, socket);
    for (const prior of players.values()) {
      if (prior.file === file) {
        disconnect(prior);
        prior.socket.close(4001, 'Character active in another tab');
      }
    }
    let saved;
    try {
      saved = readSave(file);
    } catch {
      return send(socket, { type:'error', text:'ไม่สามารถโหลดข้อมูลตัวละครได้' });
    }
    const p = {
      name, cls, lv:1, zone:0, xp:0, gold:50, potions:5, bag:[],
      gear:{ weapon:null, armor:null, ring:null }, quest:0, progress:0, bosses:0, job:-1, pet:-1, ...saved,
      awake:0,charge:0,combo:0,instance:null, team:null, look:appearance(saved?.look || msg.look, cls),
      file, socket, id:randomUUID().slice(0, 13), dir:1, cd:[0,0,0,0,0,0], potionCd:0,
      travelCd:0, chatTime:-Infinity, events:[], dirty:true
    };
    if (!Number.isInteger(p.zone) || p.zone < 0 || p.zone > 9 || zones[p.zone].lv > p.lv) p.zone = 0;
    progressJoin(p,ctx);initStar(p);init(p);p.realm=0
    calendar(p,now(),true)
    social?.join(p,ctx);
    attributes(p);
    spawn(p);
    players.set(p.id, p);
    socket.player = p;
    send(socket, { type:'welcome', id:p.id });
    save(p);
  }
  function disconnect(p) {
    if (!p || !players.has(p.id)) return;
    social?.leave(p,ctx);
    save(p);
    players.delete(p.id);
    p.socket.player = null;
  }

  function makeMob(kind,zone,x,y,id,lv=enemies[kind].lv,size=1,instance=null) {
    const tier = kind % 3;
    const boss = tier === 2 || kind === 27;
    const special = kind >= 27;
    const strength = 17 + 5.5 * lv;
    const hpScale = special ? [36 * (1 + .66 * (size - 1)),13,66][kind-27] : [5.5,8,33][tier];
    const maxHp = kind < 3 ? [74,164,1060][kind] : Math.round(strength * hpScale);
    const atk = Math.round((boss ? 13 : 7) + lv * (boss ? 4.25 : tier ? 3.2 : 2.2));
    const speed = boss ? 105 : tier ? 130 : 90;
    const gold = Math.round((6 + lv * 1.5) * (special ? 6 : boss ? 4 : 1));
    const xp = special ? Math.ceil((10 + lv) * (kind === 28 ? 8 : kind === 29 ? 40 : 24))
      : Math.ceil(zoneXP(zone) * [.156,.222,.135][tier] / quests[kind].count);
    return {
      id, kind, zone, lv, instance, boss, home:{x,y}, x,y, dir:x>1050?-1:1, hp:maxHp, maxHp,
      atk, xp, gold, speed, respawn:0, attackers:new Map(), wander:null, roamIn:randint(1,5), returning:false,
      cd:0, frozen:0, special:0, cast:null, hostile:!special && tier===1
    };
  }
  const spawns = [
    [[825,604],[1220,546],[1090,943],[1380,823],[545,930],[750,280],[304,628],[1740,1120]],
    [[751,883],[489,471],[1340,1125],[1580,700],[982,271],[387,1093]],
    [[1550,330]],
  ];
  const realms=Array.from({length:4},(_,realm)=>zones.slice(0,10).map((_,z) => z === 9 ? [] :
    spawns.flatMap((positions,i) => positions.map(([x,y],n) =>
      makeMob(3*z+i,z,x,y,'e'+(3*z+i)+'-'+n)))));
  for(const [realm,lists] of realms.entries())for(const list of lists)for(const m of list)m.realm=realm
  function visibleMob(m) {
    const { id, kind, x, y, hp, maxHp, dir, cast, boss,lv } = m;
    return { id, kind, x:round(x), y:round(y), hp, maxHp, dir, cast, frozen:m.frozen, boss, lv,phase:m.phase };
  }
  const titles = ['แสงดาว','จันทรา','เพลิงนิล','สุริยัน','เหมันต์','วารี','วิญญาณ','นภา','อเวจี','อรุณา','ผลึก'];
  function loot(p, m) {
    const slot = pick(Object.keys(slots));
    const roll = Math.random();
    const rarity = Math.max(m.minimum||0,rarityFor(m,roll));
    const att = Math.ceil((m.lv + 4) * [1,1.25,1.6,2,2.15,2.3,2.5][rarity]);
    const price = 7 + att * 2;
    const item = {
      id:randomUUID().slice(0, 13), slot, rarity, bonus:rollBonus(rarity), price, plus:0, gem:null,
      name:(slot==='weapon'?['ดาบ','ธนู','คทา'][p.cls]:slots[slot]) + (titles[p.zone]||'ดารา'),
      atk:slot === 'weapon' ? att : slot === 'ring' ? Math.ceil(att * .48) : slot==="pendant" ? Math.ceil(att*.23) : 0,
      def:slot === 'armor' ? Math.ceil(att * .66) : slot === 'ring' ? Math.ceil(att * .27) : ["helm","boots"].includes(slot) ? Math.ceil(att*.18) : 0,
    };
    if (p.bag.length < BAG_CAP) {
      p.bag.push(item);
      notify(p, 'ได้รับ ' + item.name);
    } else {
      p.gold += price;
      notify(p, 'กระเป๋าเต็ม ขาย ' + item.name + ' +' + price + ' ทอง');
    }
  }
  function gainXP(p, xp) {
    if (p.lv === LEVEL_CAP) return;
    p.xp += xp;
    while (p.lv < LEVEL_CAP && p.xp >= nextXP(p.lv)) {
      p.xp -= nextXP(p.lv);
      p.lv++;
      if (p.lv === LEVEL_CAP) p.xp = 0;
      progressLevel(p,ctx);
      attributes(p);
      p.hp = p.maxHp;
      p.mp = p.maxMp;
      emit(p, { type:'level', id:p.id, x:p.x, y:p.y });
      const unlocked = classes[p.cls].skills.find(s => s.lv === p.lv);
      if (unlocked) notify(p, 'ปลดล็อกสกิล ' + unlocked.name);
      const zone = zones.find(z => z.lv === p.lv);
      if (zone) notify(p, 'เปิดแผนที่ใหม่ ' + zone.name);
    }
  }
  function reward(p, m) {
    recordKill(p,m)
    if(m.kind===29&&!m.instance){
      p.prog.star.world++
      p.prog.crystal+=4
      notify(p,'ปราบเวิลด์บอส • ผลึกดาว +4')
    }
    const gold = Math.round(m.gold*(p.cityBuff?1.1:1)) + randint(0,4);
    const xp = p.lv >= LEVEL_CAP ? 0 : Math.ceil(m.xp * (social?.xpRate || 1) / (p.lv - m.lv > 14 ? 3 : 1));
    if (m.boss) p.bosses++;
    p.gold += gold;
    p.dirty = true;
    notify(p, (xp ? '+' + xp + ' EXP   ' : '') + '+' + gold + ' ทอง');
    gainXP(p, xp);
    progressDrop(p,m,ctx);
    if (m.instance || m.kind >= 27 || m.boss || (!p.bag.length && Object.values(p.gear).every(i => !i)) || Math.random() < .30) loot(p, m);
    const quest = quests[p.quest];
    if (!m.instance && quest && quest.kind === m.kind && p.progress < quest.count) {
      p.progress++;
      if (p.progress === quest.count) notify(p, 'สำเร็จภารกิจ กดรับรางวัลได้เลย');
    }
  }
  function claim(p) {
    const q = quests[p.quest];
    if (!q || p.progress < q.count) return;
    p.gold += q.gold;
    p.progress = 0;
    p.quest++;
    p.dirty = true;
    notify(p, 'ภารกิจสำเร็จ   +' + q.gold + ' ทอง' + (p.lv < LEVEL_CAP ? '   +' + q.xp + ' EXP' : ''));
    gainXP(p, q.xp);
    if (p.quest === quests.length) notify(p, 'ผู้คืนแสงให้ดวงดาว! พิชิตครบทุกภารกิจแล้ว');
  }

  function castEvent(from, slot, to) {
    emit(from, { type:'cast', id:from.id, slot, x:from.x, y:from.y, tx:to.x, ty:to.y, r:to.r });
  }
  function hitEvent(victim, value, crit = false) {
    emit(victim, { type:'hit', id:victim.id, x:victim.x, y:victim.y, value, crit });
  }
  function heal(p, hp) {
    const amount = Math.min(p.maxHp - p.hp, Math.ceil(hp));
    if (amount <= 0) return;
    p.hp += amount;
    hitEvent(p, -Math.ceil(amount));
  }
  function strike(p,m,power,freeze=0,secondary=false){ if(!secondary)power*=progressDamage(p,p.lastSlot)*(p.awake>0?1.65:1)*(p.lastSlot===0&&p.combo===3?1.4:1)
    if(!m.hp||m.ward||m.hide)return 0;if(m.cls!=null){let v=Math.max(1,Math.round((p.atk*power-m.def*.5)*(m.shield?.5:1)));m.hp=Math.max(0,m.hp-v);hitEvent(m,v);if(!m.hp)m.dead=6;return v}
    const crit = Math.random() < (p.cls === 1 ? .17 : .11);
    const amount = Math.round(p.atk * power * randint(95,105) / 100 * (crit ? 1.6 : 1));
    const dealt = Math.min(amount, m.hp);
    m.hp -= dealt;
    if(m.hp&&m.boss&&!m.phase&&m.hp<m.maxHp*.45){
      m.phase=true;m.speed*=1.35;m.atk=Math.ceil(m.atk*1.18);m.special=0
      emit(m,{type:'notice',text:'บอสเข้าสู่ร่างคลั่ง • หลบวงแดง'})
    }
    if(!secondary)progressHit(p,m,dealt,ctx)
    m.attackers.set(p.id, performance.now());
    if(p.party)for(let a of alliesOf(p))if(a.party===p.party)m.attackers.set(a.id,performance.now())
    m.returning = false;
    m.frozen = Math.max(m.frozen, freeze * (m.boss ? .3 : 1));
    hitEvent(m, amount, crit);
    if (m.hp === 0) {
      m.cast = null;
      m.respawn = m.boss ? 23 : randint(8,12);
      if(m.kind>=27||m.instance)m.respawn=99999
      const room=instances.get(m.instance)
      if(room&&!room.mobs.some(live)){
        if(room.mode&&room.wave<room.waves.length)nextWave(room)
        else {
          room.cleared=true
          if(room.mode){
            room.left=6
            for(const member of players.values())if(member.instance===room.id){
              finish(member,room,notify)
              if(m.minimum){
                // Include teammates who fell during the final attack.
                m.attackers.set(member.id,performance.now())
              }
            }
          }
        }
      }
      for (const [id, time] of m.attackers) {
        const ally = players.get(id);
        if (ally && together(ally,m) && (m.minimum || (!ally.dead && lately(time,18) && dist(m,ally)<=900))) reward(ally, m);
      }
      m.attackers.clear();
    }
    return dealt;
  }
  function hurt(p, m, special = false) {
    if(p.ward||p.hide)return
    const raw = m.atk * (special ? 2.7 : 1) + randint(-2,2);
    const damage = Math.round(Math.max(raw - p.def * .7, raw * .4) * (p.shield > 0 ? .5 : 1));
    p.hp = Math.max(0, p.hp - damage);
    p.combat = performance.now();
    hitEvent(p, damage, special);
    if (p.hp === 0) {
      p.dead = 6;
      stopMoving(p);
      for (const mob of monsters(p)) mob.attackers.delete(p.id);
    }
  }
  const live = m => m.hp > 0;
  const closest = from => (a,b) => dist(a,from) - dist(b,from);
  function face(p, x) {
    if (Math.abs(x - p.x) > 1) p.dir = x > p.x ? 1 : -1;
  }
  function resetStars(p) {
    p.stars = [];
    p.starTime = 0;
  }
  // ประสานดารา counts completed skills, never queued casts or rejected inputs.
  function addStar(p, slot) {
    if (!slot || p.stars.includes(slot)) return;
    if (!p.stars.length) p.starTime = 10;
    p.stars.push(slot);
    if (p.stars.length < 3) return;
    resetStars(p);
    emit(p, { type:'stars', id:p.id, cls:p.cls, x:p.x, y:p.y });
    for (const ally of alliesOf(p)) {
      if (ally.zone !== p.zone || ally.dead || dist(p,ally) > 340) continue;
      if (p.cls === 0) {
        ally.shield = Math.max(ally.shield, 5);
      } else if (p.cls === 1) {
        ally.cd = ally.cd.map(cd => round(Math.max(0, cd - 3)));
        ally.mp = Math.min(ally.maxMp, ally.mp + 25);
      } else {
        heal(ally, ally.maxHp * .25);
      }
    }
  }
  function cast(p, slot, id) {
    if (!Number.isInteger(slot)) return;
    if (slot === 0 && p.queued?.slot > 0 && (!id || id === p.queued.target.id)) return;
    const skill = progressSkill(p,slot);
    if (!skill || p.cd[slot] > 0) return;
    if (p.lv < skill.lv) return notify(p, 'สกิลนี้ปลดล็อกเมื่อเลเวล ' + skill.lv);
    if (p.mp < skill.mp) return notify(p, 'มานาไม่เพียงพอ');
    const all = enemiesOf(p).sort(closest(p));
    const target = id ? all.find(m => m.id === id) : all[0];
    if (slot !== 3) {
      if (!target) return;
      if (dist(p, target) > skill.range) {
        stopMoving(p);
        p.queued = { slot, target };
        return;
      }
    }
    p.goal = null;
    p.queued = null;
    p.mp -= skill.mp;
    if(!p.awake&&p.zone!==11)p.charge=Math.min(100,p.charge+(slot?6:3))
    if(!slot){p.combo=lately(p.lastSwing,1.4)?p.combo%3+1:1;p.lastSwing=performance.now()}
    p.cd[slot] = skill.cd*(p.awake?.65:1);
    p.lastSlot=slot
    p.combat = performance.now();
    if (target) face(p, target.x);
    const aim = slot === 3 && (p.cls !== 1 || !target || dist(p, target) > skill.range) ? p : target;
    castEvent(p, slot, aim);
    const area = (center, radius, power, freeze) => all
      .filter(m => dist(center,m) <= radius)
      .reduce((sum,m) => sum + strike(p, m, power, freeze), 0);
    if(slot===5)progressSpecial(p,target,ctx);else if (slot === 0) {
      strike(p, target, [1.1,.95,1.2][p.cls]);
    } else if (p.cls === 0) {
      if (slot === 1) area(p, 175, 2.1);
      if (slot === 2) {
        towards(p, target, Math.max(0, dist(p, target) - 78));
        strike(p, target, 2.5, 1);
      }
      if (slot === 3) heal(p, area(p, 225, 1.8) * .35);
      if (slot === 4) {
        p.shield = Math.max(p.shield, 3);
        area(p, 275, 5);
      }
    } else if (p.cls === 1) {
      if (slot === 1) {
        const length = dist(p,target);
        const dx = length ? (target.x - p.x) / length : p.dir;
        const dy = length ? (target.y - p.y) / length : 0;
        for (const m of all) {
          const x = m.x - p.x, y = m.y - p.y;
          const along = x * dx + y * dy;
          if (m === target || (along >= 0 && along <= 480 && Math.abs(x * dy - y * dx) < 55)) strike(p,m,2);
        }
      }
      if (slot === 2) all.filter(m => dist(m,target) <= 220).sort(closest(target)).slice(0,3).forEach(m => strike(p,m,2.45));
      if (slot === 3) {
        p.shield = Math.max(p.shield, 2);
        if (aim !== p) strike(p, aim, 1.6);
        if (target && dist(p,target) > .1) towards(p,target,-155);
        else p.x -= p.dir * 155;
        keepInside(p);
      }
      if (slot === 4) area(target, 200, 5.2, 2);
    } else {
      if (slot === 1) area(target,135,2.15);
      if (slot === 2) area(target,185,1.85,2.5);
      if (slot === 3) {
        for (const ally of alliesOf(p)) {
          if (ally.zone !== p.zone || ally.dead || dist(ally,p) > 225) continue;
          if (ally.hp < ally.maxHp) {
            // Healing an engaged teammate also counts as participation.
            for (const m of all) {
              if (m.attackers?.has(ally.id)) m.attackers.set(p.id, performance.now());
            }
          }
          heal(ally, ally.maxHp * .35);
        }
      }
      if (slot === 4) area(target,200,5.7);
    }
    addStar(p, slot);
  }

  function order(p, msg) {
    if(social?.order(p,msg,ctx))return; if(p.zone===11&&p.dead)return; if(!p.dead&&extra(p,msg))return
    if (msg.type === 'chat') {
      const text = clean(msg.text, 120);
      if (!text || lately(p.chatTime, .75)) return;
      p.chatTime = performance.now();
      return broadcast(null, { type:'chat', id:p.id, name:p.name, text });
    }
    if (p.dead) {
      if (msg.type === 'revive') spawn(p);
      return;
    }
    switch (msg.type) {
      case 'move': {
        stopMoving(p);
        const {x,y,dx,dy} = msg;
        if (Number.isFinite(x) && Number.isFinite(y)) {
          p.goal = { x,y, zone:p.zone };
          keepInside(p.goal);
        } else if (Number.isFinite(dx) && Number.isFinite(dy)) {
          const d = Math.hypot(dx,dy);
          if (d > .001 && Number.isFinite(d)) p.vector = { x:dx/d, y:dy/d, time:performance.now() };
        }
        break;
      }
      case 'cast':
        cast(p, msg.slot, msg.target);
        break;
      case 'travel':
        if (p.travelCd || !Number.isInteger(msg.zone) || msg.zone<0||msg.zone>9||p.zone===11) break;
        if (p.lv < zones[msg.zone].lv) return notify(p, 'ต้องมีเลเวล ' + zones[msg.zone].lv + ' เพื่อเดินทาง');
        for (const m of monsters(p)) m.attackers.delete(p.id);
        p.instance=null;p.zone = msg.zone;
        p.travelCd = 3;
        spawn(p);
        p.dirty = true;
        break;
      case 'buy':
        if (p.gold < 15) return notify(p, 'ทองไม่เพียงพอ');
        if (p.potions >= 99) return notify(p, 'เก็บยาได้สูงสุด 99 ขวด');
        p.potions++;
        p.gold -= 15;
        p.dirty = true;
        notify(p, 'ได้รับยาฟื้นฟู 1 ขวด');
        break;
      case 'potion':
        if (p.potionCd > 0) break;
        if (!p.potions) return notify(p, 'ยาหมด ซื้อเพิ่มได้ในกระเป๋า');
        if (p.hp === p.maxHp && p.mp === p.maxMp) return notify(p, 'พลังชีวิตและมานาเต็มแล้ว');
        heal(p, p.maxHp * .5);
        p.mp = Math.min(p.maxMp, p.mp + Math.ceil(p.maxMp * .35));
        p.potions--;
        p.potionCd = 6;
        p.dirty = true;
        break;
      case 'claim':
        claim(p);
        break;
      case 'sell':
      case 'equip': {
        const index = p.bag.findIndex(item => item.id === msg.id);
        if (index === -1) return;
        const [item] = p.bag.splice(index,1);
        if (msg.type === 'sell') {
          p.gold += item.price;
          notify(p, 'ขาย ' + item.name + '   +' + item.price + ' ทอง');
        } else {
          if (p.gear[item.slot]) p.bag.splice(index,0,p.gear[item.slot]);
          p.gear[item.slot] = item;
          attributes(p);
          notify(p, 'สวมใส่ ' + item.name);
        }
        p.dirty = true;
        break;
      }
    }
  }

  const timer = n => round(Math.max(0, n - tickSeconds));
  function updatePlayer(p) {
    calendar(p,now())
    pulse(p,ctx,timer);p.awake=timer(p.awake)
    if(p.zone===11&&p.dead)return; if(p.gather&&dist(p,p.gather)<60){let n=p.gather;stopMoving(p);if(available(p.zone,n)){taken.set(p.zone+n.id,now()+15000);progressGather(p,n.type,ctx)}}; if(!p.dead)progressTick(p,ctx)
    if (p.starTime) {
      p.starTime = timer(p.starTime);
      if (!p.starTime) resetStars(p);
    }
    p.shield = timer(p.shield);
    p.potionCd = timer(p.potionCd);
    p.travelCd = timer(p.travelCd);
    p.cd = p.cd.map(timer);
    if (p.dead) {
      p.dead = timer(p.dead);
      if (!p.dead) spawn(p);
      return;
    }
    p.mp = Math.min(p.maxMp, p.mp + tickSeconds * 5);
    if (!lately(p.combat, 5)) p.hp = Math.min(p.maxHp, p.hp + Math.ceil(.04 * p.maxHp) * tickSeconds);
    const speed = [225,255,232][p.cls] * tickSeconds * (p.prog.star.mount&&p.zone!==11?1.35:1);
    if(p.vector&&p.zone<9&&!p.travelCd&&!lately(p.combat,3)){
      const side=p.x>=1845&&p.vector.x>0?1:p.x<=255&&p.vector.x<0?-1:0
      const z=p.zone+side
      if(side&&z>=0&&z<9&&p.lv>=zones[z].lv){
        for(const m of monsters(p))m.attackers.delete(p.id)
        p.zone=z;p.x=side===1?280:1820;p.travelCd=2;p.dirty=true;p.gather=null
      }
    }
    if (p.vector) {
      if (!lately(p.vector.time, 2)) p.vector = null;
      else {
        face(p,p.x + p.vector.x * speed);
        p.x += p.vector.x * speed;
        p.y += p.vector.y * speed;
        keepInside(p);
      }
    } else if (p.goal) {
      face(p,p.goal.x);
      towards(p, p.goal, speed);
      if (dist(p,p.goal) <= .1) p.goal = null;
    } else if (p.queued) {
      const {target, slot} = p.queued;
      if (!live(target)) {
        p.queued = null;
        return;
      }
      face(p,target.x);
      const remaining = dist(p,target) - progressSkill(p,slot).range;
      if (remaining > 0) towards(p,target,Math.min(speed,remaining + 2));
      if (remaining <= speed) cast(p, slot, target.id);
    }
  }
  function updateEnemy(m, party) {
    if(m.burn&&m.hp>0&&--m.burn.t<=0){let b=m.burn;b.t=16;if(--b.n<=0)m.burn=null;if(party.includes(b.p))strike(b.p,m,.18,0,true)}
    if (m.respawn) {
      m.respawn = timer(m.respawn);
      if (!m.respawn) {
        Object.assign(m, m.home, { hp:m.maxHp, frozen:0, cd:1, special:0, returning:false, wander:null });
      }
      return;
    }
    m.cd = timer(m.cd);
    m.frozen = timer(m.frozen);
    m.special = timer(m.special);
    if (m.cast) {
      m.cast.left = timer(m.cast.left);
      if (!m.cast.left) {
        castEvent(m,1,m.cast);
        for (const p of party) {
          if (!p.dead && dist(m.cast,p) <= m.cast.r) hurt(p,m,true);
        }
        m.cast = null;
        m.cd = 1;
      }
      return;
    }
    if (m.frozen) return;
    for (const [id,time] of m.attackers) {
      const p = players.get(id);
      if (!p || p.dead || !together(p,m) || dist(p,m) > 850 || !lately(time,18)) m.attackers.delete(id);
    }
    const target = party.filter(p => !p.dead && !p.hide && (m.attackers.has(p.id) ||
      (m.hostile && dist(m,p) < 180 && dist(CENTER,p) > 140) ||
      (m.boss && dist(m,p) < 190))).sort(closest(m))[0];
    if (!target || dist(m,m.home) > 790 || m.returning) {
      if (dist(m,m.home) > 110 || m.hp < m.maxHp || m.returning) {
        m.returning = true;
        m.attackers.clear();
        face(m,m.home.x);
        towards(m,m.home,tickSeconds * 155);
        if (dist(m,m.home) <= 1) {
          m.returning = false;
          m.hp = m.maxHp;
          m.wander = null;
        }
      } else if (!m.boss) {
        m.roamIn = timer(m.roamIn);
        if (m.wander) {
          face(m,m.wander.x);
          towards(m,m.wander,tickSeconds * 35);
          if (dist(m,m.wander) < .1) m.wander = null;
        } else if (!m.roamIn) {
          m.wander = { x:m.home.x + randint(-70,70), y:m.home.y + randint(-62,62), zone:m.zone };
          keepInside(m.wander);
          m.roamIn = randint(3,8);
        }
      }
      return;
    }
    face(m,target.x);
    const reach = m.boss ? 132 : 85;
    const distance = dist(m,target);
    if (m.boss && !m.special && distance < 520) {
      const total = m.instance ? (m.hp<m.maxHp*.4?1.15:1.5) : 1.85 - m.zone * .15;
      m.cast = { x:round(target.x), y:round(target.y), r:m.instance ? (m.kind===29?205:160) : 160 + 25 * m.zone, left:total, total };
      m.special = m.hp < m.maxHp * .4 ? 4 : 6;
    } else if (distance > reach) {
      towards(m, target, tickSeconds * m.speed);
    } else if (!m.cd) {
      castEvent(m, 0, target);
      hurt(target, m);
      m.cd = m.boss ? 1.6 : 1.45;
    }
  }
  function separate(group) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i], b = group[j];
        const delta = (a.boss || b.boss ? 118 : 66) - dist(a,b);
        if (delta <= 0) continue;
        if (!a.boss) towards(a,b,-delta * .5);
        if (!b.boss) towards(b,a,-delta * .5);
      }
    }
  }
  const taken=new Map(),available=(z,n)=>z<9&&!(taken.get(z+n.id)>now())
  function nextWave(r){
    if(r.mode==='rift'&&r.wave){
      const boon=randint(0,2)
      for(const p of players.values())if(p.instance===r.id){
        if(!boon)p.hp=p.maxHp
        if(boon===1)p.awake=12
        if(boon===2)p.shield=12
        notify(p,'พรสุ่ม • '+['ฟื้นชีวิตเต็ม','ปลุกพลัง 12 วิ','โล่ 12 วิ'][boon])
      }
    }
    const kinds=r.waves[r.wave++]
    r.mobs=kinds.map((kind,i)=>{
      const m=makeMob(kind,10,1360,kinds.length===1?700:580+i*240,randomUUID(),r.lv,r.size,r.id)
      if(r.mode==='rift'&&kind!==29)m.kind=randint(0,8)*3+(kind===27?2:randint(0,1))
      if(r.mode==='tower'){
        // Rotate enemy families while keeping floor-based stats and XP.
        m.kind=towerKind(r.floor)
      }
      const scale=(r.mode==='tower'?1+r.floor/200:r.mode==='raid'?1.6:1.35)
      m.hp=m.maxHp=Math.round(m.hp*scale*(kind===27?1:1+.55*(r.size-1)))
      if(r.wave===r.waves.length&&(r.mode!=='tower'||r.floor%10===0))m.minimum=4
      return m
    })
  }
  function challenge(p,mode){
    const spec=modes[mode],solo=mode==='tower'||mode==='rift'
    const team=solo||!p.party?[p]:[...players.values()].filter(q=>q.party===p.party)
    if((!solo&&p.party&&!p.partyLeader)||team.some(q=>q.instance||q.dead||q.queue||q.lv<spec.min))
      return notify(p,'ตรวจสอบเลเวลและสถานะทีม • ให้หัวหน้าทีมเป็นผู้เข้า')
    const floor=mode==='tower'?p.prog.star.floor+1:0
    if(floor>100)return notify(p,'พิชิตครบ 100 ชั้นแล้ว')
    if(team.some(q=>q.bag.length>24-(mode==='rift'?5:solo?1:mode==='raid'?4:3)))return notify(p,'ช่องกระเป๋าทีมไม่พอ • เว้น 5 ช่องสำหรับรอยแยก 1 ช่องสำหรับหอคอย 3 สำหรับวิหาร 4 สำหรับเรด')
    const r=enter(team,10)
    Object.assign(r,{mode,floor,wave:0,waves:waves(mode,floor),left:spec.time})
    if(floor)r.lv=floor
    nextWave(r)
  }
  function enter(group,z,war=false){
    const id=randomUUID(),lv=Math.max(...group.map(p=>p.lv))
    const room={id,lv,war,size:group.length,left:300,mobs:z===10?[makeMob(27,z,1360,700,id+'boss',lv,group.length,id)]:[]}
    instances.set(id,room)
    for(const p of group){p.returnZone=p.zone;p.instance=id;p.zone=z;if(z===11)p.awake=0;spawn(p);if(z===11)p.x=p.team===1?835:1265}
    return room
  }
  function startMatch(a,b,war){
    if([...a,...b].some(p=>p.instance||p.dead))return false
    a.forEach(p=>p.team=1);b.forEach(p=>p.team=2);enter([...a,...b],11,war);return true
  }
  function spawnWorld(z,k=29){
    let added=false
    for(const [realm,mobs] of realms.entries()){
    if(mobs[z].some(m=>m.kind===k&&m.hp>0))continue
    mobs[z]=mobs[z].filter(m=>m.kind!==k||m.hp>0)
    mobs[z].push(makeMob(k,z,460,460,randomUUID(),zones[z].lv+6));mobs[z].at(-1).realm=realm;added=true
    }return added
  }
  function extra(p,msg){
    if(msg.type==='book'){act(p,msg,ctx,now());return true}
    if(msg.type==='realm'){
      if(!p.instance&&!p.queue&&!p.party&&!p.travelCd&&!lately(p.combat,5)&&Number.isInteger(msg.n)&&msg.n>=0&&msg.n<4){
        for(const m of monsters(p))m.attackers.delete(p.id)
        p.realm=msg.n;p.travelCd=5;spawn(p)
      }else notify(p,'ออกจากทีมและพักการต่อสู้ 5 วินาทีก่อนย้าย')
      return true
    }
    if(msg.type==='challenge'&&typeof msg.mode==='string'&&Object.hasOwn(modes,msg.mode)){challenge(p,msg.mode);return true}
    if(msg.type==='style'){configure(p,msg.key,msg.n);return true}
    if(msg.type==='rebirth'){
      if(rebirth(p,msg)){
        for(const list of realms[p.realm])for(const m of list)m.attackers.delete(p.id)
        attributes(p);spawn(p);save(p);notify(p,'จุติสำเร็จ • รอบที่ '+p.prog.star.rebirth)
      }else notify(p,'ต้องมีเลเวล 100 และอยู่นอกสนามหรือคิว')
      return true
    }
    if(msg.type==="reward"){calendar(p,now());collect(p,msg,notify);return true}
    if(msg.type==='awaken'){
      if(p.charge===100&&p.zone!==11){
        p.awake=30;p.charge=0
        notify(p,['เทพสงครามสุริยัน','ราชันวิหคสวรรค์','จักรพรรดิแห่งจักรวาล'][p.cls])
        emit(p,{type:'stars',id:p.id,cls:p.cls,x:p.x,y:p.y})
      }else notify(p,'สะสมพลังให้ครบ 100% นอกสนามประลอง')
    }else if(msg.type==='look'){p.look=appearance(msg.look,p.cls);p.dirty=true}
    else if(msg.type==='dungeon'){
      const team=p.party?[...players.values()].filter(q=>q.party===p.party):[p]
      if((p.party&&!p.partyLeader)||team.some(q=>q.dead||q.instance))notify(p,'หัวหน้าต้องพาทีมเข้าจากโลกหลักขณะทุกคนพร้อม')
      else enter(team,10)
    }else if(msg.type==='rest'&&p.zone===9){spawn(p);notify(p,'ฟื้นพลังเต็มแล้ว')}
    else if(msg.type==='gather'){
      const n=nodes.find(n=>n.id===msg.id&&available(p.zone,n))
      if(n){stopMoving(p);p.gather=p.goal=n}
    }else return progressOrder(p,msg,ctx)
    return true
  }
  let windowId=-1
  function update(){
    social?.tick(ctx)
    const time=now(),hour=time/60000%24,w=Math.floor(time/300000)
    if(w!==windowId){windowId=w;spawnWorld(w%9);spawnWorld((w+3)%9,28)}
    for(const p of players.values())updatePlayer(p)
    const groups=new Map()
    for(const p of players.values()){const k=place(p);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)}
    for(const [id,r] of instances){
      const team=groups.get(id)||[]
      if(!team.length){instances.delete(id);continue}
      r.left-=.05
      if(team[0].zone===11&&!r.winner&&(!team.some(p=>p.team===1&&!p.dead)||!team.some(p=>p.team===2&&!p.dead))){
        r.winner=team.find(p=>!p.dead)?.team||3;r.left=3
        social?.finishMatch(team.filter(p=>p.team===r.winner),team.filter(p=>p.team!==r.winner),r.war,ctx)
      }
      if(r.left<=0){for(const p of team){p.instance=p.team=null;p.zone=p.returnZone;spawn(p)}groups.delete(id);instances.delete(id)}
    }
    for(const [k,team] of groups){
      const group=monsters(team[0]),z=team[0].zone
      for(const m of group)updateEnemy(m,team)
      const living=group.filter(live);separate(living)
      for(const p of team){
        send(p.socket,{type:'state',hour,night:hour<6||hour>=18,nodes:nodes.filter(n=>available(z,n)),players:team.map(a=>actor(a,p)),enemies:living.map(visibleMob),online:players.size,me:character(p),events:p.events})
        p.events=[]
      }
    }
  }
  return {get online(){return players.size},tickSeconds,join,order,disconnect,update,saveAll(){for(const p of players.values())save(p)}}
}
