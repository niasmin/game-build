// World-space rendering. All combat results and positions come from the server.
import { enemies, keepInside } from './data.js';

const TAU = Math.PI * 2;
const { sin, cos, abs, min, max, hypot, exp } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - (1 - t) ** 3;
const nowSec = () => performance.now() / 1000;
const tint = [
  ['#ffb164', '#ff5728', '#ff7922', '#ff1857', '#ff6a15'],
  ['#acff9e', '#caff47', '#1fffa1', '#83ff61', '#38ff8c'],
  ['#cfa1ff', '#308dff', '#17ceff', '#ffe792', '#cf2aff']
];
const bodyHeights = [
  56,73,160, 81,93,172, 86,106,183, 74,105,166, 75,82,165,
  76,75,174, 84,77,169, 82,96,173, 88,110,185, 186,94,208
];
const isMob = d => d.kind !== undefined;
const isBoss = d => d.boss ?? (d.kind % 3 === 2 || d.kind===27);
const floating = new Set([4,5,6,8,13,15,19,21,22,23,24,27,29]);
const jobColor = ['#ffcd59','#ff3821','#c591ff','#59ff67','#ffbd3d','#ff4cbd','#9f59ff','#3fffee','#ffdf8c'];
const font = '"Noto Sans Thai",sans-serif';
const size = d => bodyHeights[d.kind] ?? 114;

function asset(key) {
  const img = new Image();
  img.src = window.assets?.[key] || '/art/' + key + '.webp';
  return img;
}

export const townsfolk = [
  ['trader','ร้านขายยา',834,555],
  ['smith','ช่างตีเหล็ก',1246,550],
  ['inn','โรงแรม',1050,915],
  ['guild','สมาคมกิลด์',704,819],
  ['market','ตลาดกลาง',1395,816],
  ['paths','วิหารฝึกยุทธ์',1050,322],
  ['home','เขตบ้านสวน',424,570],
  ['auction','หอประมูล',1640,560],
  ['season','ลานเทศกาล',489,1035],
  ['summit','ประตูดารา',1630,1060]
];
const resources = {
  wood:[0,'ไม้','#ffce6b'],
  ore:[1,'แร่','#5bd1ff'],
  herb:[2,'สมุนไพร','#86ffb1']
};

function disc(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

function arc(ctx, x, y, r, color, lw, start = 0, span = TAU) {
  ctx.beginPath();
  ctx.arc(x, y, r, start, start + span);
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function polygon(ctx, points, color) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function sparkle(ctx, x, y, r, color) {
  const s = r * 0.17;
  polygon(ctx, [x,y-r, x+s,y-s, x+r*.78,y, x+s,y+s, x,y+r, x-s,y+s, x-r*.78,y, x-s,y-s], color);
}

// Cache soft gradients and silhouettes. Avoid expensive per-frame filters.
const gradients = new Map();
function light(ctx, x, y, w, color, h = w) {
  if (!gradients.has(color)) {
    const texture = document.createElement('canvas');
    texture.width = texture.height = 128;
    const cc = texture.getContext('2d');
    const g = cc.createRadialGradient(64,64,0,64,64,64);
    for (const [stop, alpha] of [[0,'ff'],[.18,'bd'],[.45,'55'],[.74,'18'],[1,'00']]) {
      g.addColorStop(stop, color + alpha);
    }
    cc.fillStyle = g;
    cc.fillRect(0,0,128,128);
    gradients.set(color, texture);
  }
  ctx.drawImage(gradients.get(color), x-w, y-h, 2*w, 2*h);
}
function silhouette(img) {
  if (img.mask) return img.mask;
  const mask = document.createElement('canvas');
  mask.width = img.naturalWidth;
  mask.height = img.naturalHeight;
  const cc = mask.getContext('2d');
  cc.drawImage(img, 0, 0);
  cc.globalCompositeOperation = 'source-in';
  cc.fillStyle = '#fff';
  cc.fillRect(0,0,mask.width,mask.height);
  img.mask = mask;
  return mask;
}

function vignette() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const cc = tile.getContext('2d');
  const shade = cc.createRadialGradient(128,128,33,128,128,181);
  shade.addColorStop(0, '#09162500');
  shade.addColorStop(.48, '#0916250d');
  shade.addColorStop(.75, '#09162528');
  shade.addColorStop(1, '#09162565');
  cc.fillStyle = shade;
  cc.fillRect(0,0,256,256);
  return tile;
}

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.units = new Map();
    this.objects = [];
    this.art = {};
    this.fx = [];
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.last = 0;
    this.tick = 0.05;
    this.motes = Array.from({ length: 76 }, () => ({
      x: Math.random(), y: Math.random(), z: Math.random(), phase: Math.random() * TAU
    }));
    this.motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.shade = vignette();
  }

  image(key) {
    return this.art[key] ??= asset(key);
  }

  update(state, id) {
    const t = nowSec();
    const next = state.me.zone;
    if (next !== this.zone || id !== this.id || this.realm!==state.me.realm) {
      this.realm=state.me.realm
      this.zone = next;
      this.id = id;
      this.map = this.image(next===10 ? 'dungeon' : next===11 ? 'arena' : 'map' + next);
      this.units.clear();
      this.fx = [];
      this.last = 0;
      this.enter = t;
      this.objects = next===9 ? townsfolk.map(([id,name,x,y],i)=>({
        npc:id,name,x,y,originX:x,originY:y,index:i,h:96,img:this.image(['i110','i000','i210','i010','i100','i200'][i%6])
      })) : [];
    }
    if (next!==9) {
      this.objects = (state.nodes ?? []).map(({id,x,y,type})=>{
        const [index,name,color] = resources[type];
        return {node:id,x,y,h:49,name,color,img:this.image('node'+index)};
      });
    }
    this.sky = atmosphere(next,state.hour ?? 12);
    if (this.snapshot) this.tick = mix(this.tick, clamp(t - this.snapshot, .03, .12), .2);
    this.snapshot = t;
    for (const d of [...state.players, ...state.enemies]) {
      let u = this.units.get(d.id);
      if (!u || u.gone) {
        u = { x: d.x, y: d.y, data: d, time: t, speed: 0, phase: Math.random() * TAU,
          start: t, stride: 0, hp: d.hp, attack: -5, hurt: -5, heal: -5, talk: -5,
          img: isMob(d) ? this.image('e'+d.kind) : null };
        this.units.set(d.id, u);
      }
      const dx = d.x - u.x, dy = d.y - u.y;
      if (hypot(dx,dy) > 330 || (u.data.dead && !d.dead)) {
        u.x = d.x;
        u.y = d.y;
        u.start = t;
        if (d.id === id) this.last = 0;
      }
      // Use the packet positions even if a dropped frame left the previous
      // tween unfinished. Avoid accumulating lag on a slower device.
      u.fromX = u.start === t ? u.x : u.data.x;
      u.fromY = u.start === t ? u.y : u.data.y;
      if(d.dead&&!u.data.dead)u.fell=t
      u.data = d;
      u.time = t;
      if (!isMob(d)) {
        u.costume = costume(d);
        u.pose = this.image('i'+u.costume);
        u.img=u.pose;u.atlas=this.image('a'+d.cls);
        if (d.pet>=0 && d.pet!==null) {
          if (u.pet?.kind!==d.pet) u.pet = {
            kind:d.pet, img:this.image('e'+d.pet), x:d.x-d.dir*68, y:d.y+19,
            attack:-5, stride:0, dir:d.dir, phase:u.phase
          };
        } else u.pet = null;
      }
    }

    let flight = 0, currentCast;
    for (const e of state.events) {
      const u = this.units.get(e.id);
      if (e.type === 'cast' && u) {
        const foe = isMob(u.data);
        const cls = u.data.cls;
        const job = u.data.job;
        const color = foe ? '#ff3924' : e.slot===5 ? jobColor[job] : tint[cls][e.slot];
        const dist = hypot(e.tx - e.x, e.ty - e.y);
        flight = foe ? (e.slot ? .03 : .075) : cls === 0 ? .075
          : e.slot === 4 ? .24 : clamp(dist / 1750, .08, .21);
        if (!foe && e.slot===5) flight = .22;
        const when = t + flight;
        u.attack = t;
        u.slot = e.slot;
        u.direction = Math.sign(e.tx - e.x) || u.data.dir;
        currentCast = { ...e, foe, cls, job, t, when, color, life: e.slot===5 ? 1.16 : e.slot===4 ? 1.05 : .65 };
        if (cls===1 && e.slot===2) currentCast.targets = [];
        this.fx.push(currentCast);
      } else if (e.type === 'hit') {
        const heal = e.value < 0;
        const victimPlayer = !!u && !isMob(u.data) && !u.data.hostile;
        const when = t + (heal ? 0 : flight);
        const color = heal ? '#65ff9d' : victimPlayer ? '#ff6761' : e.crit ? '#ffce46' : '#fff8dd';
        if (!heal && !victimPlayer) currentCast?.targets?.push(e);
        if (u) u[heal ? 'heal' : 'hurt'] = when;
        this.fx.push({ ...e, t: when, life: .94, heal, color,
          h: u ? size(u.data) : 64, jitter: (Math.random() - .5) * 42 });
      } else if (e.type === 'level') {
        this.fx.push({ ...e, t, life: 1.4 });
      } else if (e.type === 'stars') {
        const color = ['#ffbb32','#00efdc','#ca73ff'][e.cls];
        this.fx.push({ ...e, color, t, life: 1.28 });
      } else if (e.type === 'chat' && u) {
        u.speech = e.text;
        u.talk = t;
      }
    }
    for (const u of this.units.values()) {
      if (u.time !== t && !u.gone) u.gone = isMob(u.data) ? max(t, u.hurt) : t;
    }
  }

  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const cam = this.camera;
    const x = (clientX - rect.left) / cam.zoom + cam.x;
    const y = (clientY - rect.top) / cam.zoom + cam.y;
    let id = null, best = 1;
    for (const u of this.units.values()) {
      if (u.gone || u.data.dead || !(isMob(u.data) || u.data.hostile)) continue;
      const h = size(u.data);
      const margin = 12 / cam.zoom;
      const onLabel = u.label && abs(u.label.x-x) <= u.label.half && abs(y-u.label.y) < 17/cam.zoom;
      const dist = min(onLabel ? .77 : 1, hypot((x - u.x) / (h * .62 + margin), (y - u.y + h*.48) / (h*.58 + margin)));
      if (dist < best) { id = u.data.id; best = dist; }
    }
    let node,npc;
    if (!id) for (const o of this.objects) {
      const half = max(o.h*.6,22/cam.zoom);
      if (abs(o.x-x)<half+7 && y<o.y+12 && y>o.y-o.h-(o.npc?47:18)/cam.zoom) {
        node=o.node;
        npc=o.npc;
        break;
      }
    }
    const point = { x, y, zone:this.zone };
    keepInside(point);
    return { x:point.x, y:point.y, id, npc, node };
  }

  marker(x,y) {
    this.fx.push({ type: 'marker', x, y, t: nowSec(), life: .6 });
  }

  draw(now, target) {
    const t = now / 1000;
    const { canvas, ctx, camera: cam } = this;
    const hero = this.units.get(this.id);
    if (!hero) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = clamp(window.devicePixelRatio, 1, 2);
    const w = Math.round(width*dpr), h = Math.round(height*dpr);
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    const dt = clamp(t - this.last, 0, .08);
    this.fx = this.fx.filter(e => t < e.t + e.life);
    for (const [key,u] of this.units) {
      if (u.gone && t > u.gone + .36) { this.units.delete(key); continue; }
      const p = clamp((t - u.time + .006) / this.tick);
      const x = mix(u.fromX, u.data.x, p), y = mix(u.fromY, u.data.y, p);
      const step = hypot(x - u.x, y - u.y);
      u.stride += step / (isBoss(u.data) ? 17 : 11);
      u.speed = mix(u.speed, min(1, step / max(.001, dt * 70)), 1 - exp(-18*dt));
      u.hp = mix(u.hp, u.data.hp, 1 - exp(-5 * dt));
      u.x = x;
      u.y = y;
      if (u.pet) follow(u.pet,u,dt);
    }
    for (const o of this.objects) if (o.npc) stroll(o,t);

    // Follow smoothly, leaving room below the hero for the action bar.
    const zoom = max(width / 1850, height / 1280,
      (this.zoomFactor||1)*max(min(width / 1120, height / 650), min(.81, width / 455, height / 465)));
    const vw = width / zoom, vh = height / zoom;
    const lag = this.last && cam.zoom === zoom ? 1 - exp(-10*dt) : 1;
    cam.zoom = zoom;
    cam.x = mix(cam.x, clamp(hero.x - vw*.5, 0, 2100-vw), lag);
    const top = min(vh*.5, 117+120/zoom);
    const bottom = min(vh*.5, 178/zoom);
    cam.y = mix(cam.y, clamp(hero.y - vh*.5, min(0,168-top), max(1400,1232+bottom)-vh), lag);
    this.last = t;

    let shock = 0;
    if (this.motion) {
      for (const e of this.fx) {
        if (e.type !== 'cast' || t < e.when || e.slot === 0) continue;
        const intensity = e.foe ? 5 : e.slot >= 4 ? 4 : 1.2;
        shock = max(shock, intensity * clamp(1 - (t - e.when)*4)
          * clamp(1.65 - hypot(e.tx-hero.x, e.ty-hero.y) / 420));
      }
    }
    ctx.setTransform(dpr*zoom, 0, 0, dpr*zoom,
      Math.round((-cam.x + shock*sin(t*177))*zoom*dpr),
      Math.round((-cam.y + shock*sin(t*121))*zoom*dpr));
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#132831';
    ctx.fillRect(cam.x-8,cam.y-8,vw+16,vh+16);
    if (this.map.naturalWidth) this.terrain(ctx,cam.y,vh);
    ctx.drawImage(this.shade,cam.x-6,cam.y-6,vw+12,vh+12);
    castLight(ctx,this.sky,hero,cam,vw,vh,this.objects);

    const units = [...this.units.values()].filter(u =>
      u.x > cam.x-150 && u.x < cam.x+vw+150 && u.y > cam.y-50 && u.y < cam.y+vh+240
    ).sort((a,b) => a.y - b.y || Number(a===hero) - Number(b===hero));
    for (const u of units) {
      if (u.data.cast) telegraph(ctx,u.data.cast, max(0,t-u.time),t);
    }
    for (const e of this.fx) {
      if (t < e.t) continue;
      if (e.type === 'marker') movePing(ctx,e,(t-e.t)/e.life);
      if (e.type === 'cast') magicFloor(ctx,e,t);
      if (e.type === 'stars') starField(ctx,e,(t-e.t)/e.life);
    }
    for (const u of units) {
      sunShadow(ctx,u,this.sky)
      ground(ctx,u,t,u === hero,u.data.id === target);
    }
    const actors = [...units,...this.objects];
    for (const u of units) if (u.pet && !u.gone && !u.data.dead) actors.push(u.pet);
    actors.sort((a,b)=>a.y-b.y);
    for (const a of actors) {
      if (a.data) body(ctx,a,t,hero);
      else if (a.npc || a.node) townObject(ctx,a,t,hero,zoom);
      else companion(ctx,a,t);
    }
    this.ambient(ctx,t,cam.x,cam.y,vw,vh);
    for (const e of this.fx) {
      if (t < e.t) continue;
      if (e.type === 'cast') skill(ctx,e,t);
      if (e.type === 'hit') impact(ctx,e,t-e.t);
      if (e.type === 'level') levelUp(ctx,e,(t-e.t)/e.life);
      if (e.type === 'stars') starCrest(ctx,e,(t-e.t)/e.life);
    }

    const labels = [];
    const unitScale = max(.81, min(1.7, 1/zoom));
    // Priority determines which label moves if two units stand together.
    const rank = u => u === hero ? 3 : u.data.id === target ? 2 : +!isMob(u.data);
    units.sort((a,b) => rank(b) - rank(a) || a.y - b.y);
    for (const u of units) {
      if (!u.gone && !u.data.dead) {
        label(ctx,u,t,u === hero,u.data.id === target,unitScale,labels,cam,vw);
      }
    }
    for (const e of this.fx) {
      if (e.type === 'hit' && t >= e.t) number(ctx,e,(t-e.t)/e.life,unitScale);
    }
    if (t - this.enter < .32) {
      ctx.fillStyle = 'rgba(6,12,23,' + clamp(1 - (t - this.enter) / .32) + ')';
      ctx.fillRect(cam.x-8,cam.y-8,vw+16,vh+16);
    }
  }

  // Extend the decorative outer edge into the HUD margin on short screens.
  // This keeps the character fully visible at both ends of the map.
  terrain(ctx,y,h) {
    ctx.drawImage(this.map, 0, 0, 2100, 1400);
    if (y>=0 && y+h<=1400) return;
    ctx.save();
    const flip = y<0;
    ctx.translate(0,flip ? 0 : 1400);
    ctx.scale(1,flip ? -1 : 1);
    ctx.save();
    if (!flip) ctx.scale(1,-1);
    ctx.drawImage(this.map,0,flip ? 0 : -1400,2100,1400);
    ctx.restore();
    const grad = ctx.createLinearGradient(0,-15,0,160);
    grad.addColorStop(0,'#09172200');
    grad.addColorStop(.3,'#091722a0');
    grad.addColorStop(1,'#091722f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0,-15,2100,400);
    ctx.restore();
  }

  ambient(ctx,t,x,y,w,h) {
    if (!this.motion) return;
    const weather = this.sky.kind;
    const color = ['#fff799','#ffc4df','#ff8130','#ffe6a2','#ddfdff','#72f7fc',
      '#81ffe2','#ffe7ae','#bf81ff','#fff592','#8af7ff','#ffb564'][this.zone];
    ctx.save();
    for (const a of this.motes) {
      const f = a.z+.2;
      const px = ((a.x + t*f*.023) % 1)*w + x + 12*sin(a.phase+t);
      const py = ((a.y + t*f*.061) % 1)*h;
      const pulse = .52 + .4*sin(a.phase + t*1.95);
      ctx.globalAlpha = pulse;
      if (weather==='rain') {
        ctx.strokeStyle='#ddf9ffbb';
        ctx.lineWidth=f*1.6;
        ctx.beginPath();
        for (let i=0;i<2;i++) {
          const py = ((a.y + t*(f+.8)*.87+i*.41)%1)*h+y;
          const rx = px+i*39 - (py-y)*.14;
          const at = rx < x ? rx + w : rx;
          ctx.moveTo(at,py);
          ctx.lineTo(at-3*f,py+24*f);
        }
        ctx.stroke();
      } else if (weather==='sand') {
        ctx.fillStyle=color;
        ctx.fillRect(x+w*((a.x+t*.54)%1),y+py,18*f,1.1*f);
      } else if (weather==='snow') {
        disc(ctx,px,py+y,3.4*f,'#ffffff');
      } else if (weather==='bubbles') {
        const r=f*7;
        arc(ctx,px,y+h-py,r,'#b8ffffd0',1.3);
        disc(ctx,px-r*.43,y+h-py-r*.36,r*.19,'#e8ffff');
      } else if (this.zone===1) {
        ctx.save();
        ctx.translate(px, y+py);
        ctx.rotate(t + a.phase);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0,0,6*f,2*f,0,0,TAU);
        ctx.fill();
        ctx.restore();
      } else {
        light(ctx,px,y+h-py,11*f,color);
        disc(ctx,px,y+h-py,2*f,'#fffbd4');
      }
    }
    ctx.restore();
  }
}

const climates = [
  ['mist','clear','rain','clear'], ['mist','clear','clear','rain'],
  ['ash','clear','ash','ash'], ['mist','sand','clear','sand'],
  ['snow','clear','snow','snow'], ['bubbles','bubbles','bubbles','bubbles'],
  ['mist','rain','mist','clear'], ['mist','clear','clear','rain'],
  ['mist','clear','mist','clear'], ['mist','clear','clear','rain']
];
const weatherNames = {
  clear:'ท้องฟ้าโปร่ง',rain:'ฝนตก',snow:'หิมะตก',mist:'หมอกบาง',
  sand:'พายุทราย',ash:'เถ้าถ่าน',bubbles:'ใต้ทะเล',indoor:'ในอาคาร'
};

export function atmosphere(zone,hour=12) {
  const kind=climates[zone]?.[Math.floor(hour/6)%4] || 'indoor';
  const night=hour<6 || hour>=18;
  const darkness=clamp((abs(hour-12)-4.4)/3.2);
  return { kind, weather:weatherNames[kind],night,darkness };
}

function castLight(ctx,sky,hero,cam,w,h,objects) {
  if (sky.kind==='indoor') return;
  ctx.save();
  const filter=(color,amount)=>{
    ctx.globalAlpha=amount;
    ctx.fillStyle=color;
    ctx.fillRect(cam.x-8,cam.y-8,w+16,h+16);
  };
  const t=sky.darkness;
  if (sky.kind==='rain') filter('#0c2544',.16);
  if (sky.kind==='snow') filter('#def7ff',.07);
  if (sky.kind==='sand') filter('#d68b44',.18);
  if (sky.kind==='mist') filter('#cfdeed',.11);
  if (t>0) {
    filter('#ff9560',sin(t*Math.PI)*.19);
    filter('#081245',.35*t);
    ctx.globalCompositeOperation='screen';
    ctx.globalAlpha=.33*t;
    light(ctx,hero.x,hero.y,219,'#ffca72',173);
    for (const o of objects) if (o.npc) light(ctx,o.x,o.y,145,'#ffbc57',98);
  }
  ctx.restore();
}

// NPCs patrol short arcs. Drawing and hit testing use the same coordinates.
function stroll(o,t) {
  const phase = t*(.44+.041*o.index)+o.index*2.7;
  o.x=o.originX+61*sin(phase);
  o.y=o.originY+25*sin(phase*2);
  o.dir=cos(phase)>0 ? 1 : -1;
  o.step=sin(t*9+o.index)*(.4+.6*abs(cos(phase)));
}

function townObject(ctx,o,t,hero,zoom) {
  const img=o.img;
  if (!img.naturalWidth) return;
  const h=o.h, w=h*img.naturalWidth/img.naturalHeight;
  const near=hypot(o.x-hero.x,o.y-hero.y)<169;
  const color=o.color||'#ffda79';
  ctx.save();
  ctx.translate(o.x,o.y);
  light(ctx,0,0,w*.65,'#0a1721',h*.23);
  ctx.save();
  if (o.npc) {
    ctx.scale(o.dir,1);
    ctx.translate(0,-5*abs(o.step));
    ctx.rotate(.045*o.step);
  } else {
    light(ctx,0,-12,51,color,24);
  }
  ctx.drawImage(img,-w*.5,-h,w,h);
  ctx.restore();
  const z=sin(t*3+o.x);
  if (o.node) {
    sparkle(ctx,w*.36,-h*1.01,8+4*z,'#fffbd5');
    sparkle(ctx,-w*.45,-h*.68,5-3*z,'#ffffff');
  }
  if (o.npc || near) {
    ctx.translate(0,-h-(o.npc?25:18));
    const k=clamp(1/zoom,.86,1.45);
    ctx.scale(k,k);
    ctx.font='700 14px '+font;
    const width=ctx.measureText(o.name).width+26;
    ctx.fillStyle='#0c1d2bdc';
    ctx.strokeStyle=color;
    ctx.lineWidth=1.2;
    ctx.beginPath();
    ctx.roundRect(-width*.5,-13,width,25,7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle='#fff5d5';
    ctx.fillText(o.name,0,1);
    polygon(ctx,[-5,12,5,12,0,18],color);
    if (o.npc) {
      ctx.translate(0,-29+2*z);
      polygon(ctx,[0,-13,11,0,0,13,-11,0],'#492717');
      polygon(ctx,[0,-11,9,0,0,11,-9,0],color);
      ctx.fillStyle='#321b0d';
      ctx.fillText('!',0,1);
    }
  }
  ctx.restore();
}

function follow(p,u,dt) {
  const tx=u.x-(u.data.dir||1)*69;
  const ty=u.y+22;
  const k=hypot(p.x-tx,p.y-ty)>360 ? 1 : 1-exp(-6*dt);
  const dx=(tx-p.x)*k, dy=(ty-p.y)*k;
  p.stride+=hypot(dx,dy)/6;
  p.dir=abs(dx)>.5 ? Math.sign(dx) : u.data.dir || 1;
  p.x+=dx;
  p.y+=dy;
}

function companion(ctx,p,t) {
  if (!p.img.naturalWidth) return;
  const h=clamp(size(p)*.52,36,59),w=h*p.img.naturalWidth/p.img.naturalHeight;
  const jump=sin(clamp((t-p.attack)/.42)*Math.PI);
  const bob=sin(t*4+p.phase);
  ctx.save();
  ctx.translate(p.x,p.y);
  light(ctx,0,1,w*.76,'#051219',h*.24);
  ctx.scale(jump ? p.direction : p.dir,1);
  ctx.translate(jump*25,-jump*17-abs(sin(p.stride))*4-(floating.has(p.kind)?10+4*bob:0));
  ctx.rotate(.06*sin(p.stride)+jump*.25);
  ctx.scale(1,1+.035*bob);
  ctx.drawImage(p.img,-w*.5,-h,w,h);
  ctx.restore();
  sparkle(ctx,p.x,p.y-h-11-3*bob,7,'#a9ffff');
}

function telegraph(ctx, cast, elapsed, t) {
  const p = clamp(1 - (cast.left - elapsed) / cast.total);
  const { x, y, r } = cast;
  ctx.save();
  disc(ctx, x,y,r, '#92001d77');
  disc(ctx, x,y,r*p, '#ff241e80');
  arc(ctx, x,y,r, '#6f0a1c', 7);
  arc(ctx, x,y,r, '#ff5841', 4);
  arc(ctx, x,y,r, '#fff3c7', 4, -TAU/4, TAU*p);
  arc(ctx, x,y,r*p, '#ffbc77', 2);
  ctx.translate(x,y);
  ctx.rotate(t*.35);
  for (let i=0; i<12; i++) {
    ctx.rotate(TAU/12);
    polygon(ctx,[-8,r-7, 8,r-7, 0,r-23], '#ffcf99');
  }
  ctx.restore();
}

function movePing(ctx,e,p) {
  ctx.save();
  ctx.translate(e.x,e.y);
  ctx.scale(1,.53);
  ctx.globalAlpha = 1-p*p;
  arc(ctx,0,0,8+ease(p)*32,'#f4fffb',3*(1-p));
  arc(ctx,0,0,14,'#0a574c',5);
  arc(ctx,0,0,14,'#aafff1',3);
  sparkle(ctx,0,0,11,'#fffeda');
  ctx.restore();
}

const silhouettes = new WeakMap()
function sunShadow(ctx,u,sky){
  const img=u.img
  if(!img?.naturalWidth||u.data.dead||u.gone)return
  let stamp=silhouettes.get(img)
  if(!stamp){
    stamp=document.createElement('canvas')
    stamp.width=144;stamp.height=144
    const g=stamp.getContext('2d')
    g.drawImage(img,0,0,144,144)
    g.globalCompositeOperation='source-in'
    g.fillStyle='#131211';g.fillRect(0,0,144,144)
    silhouettes.set(img,stamp)
  }
  const d=u.data,h=size(d),w=h*img.naturalWidth/img.naturalHeight
  const low=sky.kind==='indoor'||sky.night||sky.kind==='rain'
  ctx.save()
  ctx.translate(u.x,u.y)
  ctx.globalAlpha=low?.24:.37
  ctx.transform(d.dir||1,0,low?-.21:-.59,low?-.19:-.41,0,0)
  ctx.drawImage(stamp,-w*.5,-h,w,h)
  ctx.restore()
}

function ground(ctx,u,t,hero,target) {
  const d = u.data;
  const r = size(d) * (d.kind === 1 ? .55 : .39);
  ctx.save();
  ctx.translate(u.x,u.y);
  ctx.globalAlpha = u.gone ? clamp(1-(t-u.gone)*3) : .86;
  light(ctx,0,1,r*1.54,'#051219',r*.53);
  ctx.scale(1,.41);
  if (target || (hero && !d.dead)) {
    const c = target ? '#ffb42e' : '#ffdf99';
    if(!target)ctx.globalAlpha=.48
    const ring = r+7;
    arc(ctx,0,0,ring,'#14243099',9);
    arc(ctx,0,0,ring,c,target?5:2);
    arc(ctx,0,0,ring,'#ffffec',2);
    ctx.rotate(t * (target ? 1.1 : .44));
    for (let i=0; i<4; i++) {
      ctx.rotate(TAU/4);
      arc(ctx,0,0,ring+6,c,2,.18,TAU/4-.36);
      if (target) {
        polygon(ctx,[ring-3,0,ring+13,-9,ring+10,0,ring+13,9],'#522400');
        polygon(ctx,[ring,0,ring+11,-6,ring+9,0,ring+11,6],'#ffdc6e');
      }
    }
  }
  ctx.restore();
}

function body(ctx,u,t,hero) {
  const {data:d, img, speed} = u;
  if (!img.naturalWidth) return;
  const h = size(d);
  const w = h * img.naturalWidth / img.naturalHeight;
  const dying = u.gone ? clamp((t-u.gone)/.36) : 0;
  const face = (t-u.attack < .16 ? u.direction : d.dir) || 1;
  const hit = t >= u.hurt ? clamp(1 - (t-u.hurt)*5) : 0;
  const heal = t >= u.heal ? clamp(1 - (t-u.heal)*2) : 0;
  const attack = sin(clamp((t-u.attack)*3.8)*TAU*.5);
  const float = [4,5,6,8].includes(d.kind);
  const breath = sin(t*(d.kind === 0 ? 4.8 : 3) + u.phase);
  const stride = sin(u.stride)*speed;
  const squash = breath * (d.kind === 0 ? .052 : .016) + .045*stride - hit*.15 + .065*attack;
  const bounce = float ? 9 + 6*breath : abs(stride) * 6;
  const rise = ease(clamp((t-u.start)*5));
  ctx.save();
  ctx.translate(u.x, u.y);
  if (d.shield > 0) {
    disc(ctx,0,-h*.51,h*.69,'#5cbcff49');
    arc(ctx,0,-h*.51,h*.69,'#abfaff',2);
    arc(ctx,0,-h*.51,h*.65,'#ffffff',4,t*3,.94);
    arc(ctx,0,-h*.51,h*.65,'#ffffff',4,t*3+TAU*.5,.94);
  }
  if (heal > 0) {
    ctx.globalAlpha = heal;
    light(ctx,0,-h*.48,h*1.3,'#52ffb4');
  }
  if (d.frozen > 0) {
    const r = h*.47;
    ctx.globalAlpha = clamp(d.frozen*6);
    for (let i=0; i<3; i++) {
      const angle = t*5+i*TAU/3;
      const x = cos(angle)*r, y = -h*.82 + sin(angle)*r*.29;
      light(ctx,x,y,24,'#17ceff');
      sparkle(ctx,x,y,11,'#ddfeff');
    }
  }
  if(d.awake>0){
    const color=['#ff951f','#5affdb','#cd97ff'][d.cls]
    light(ctx,0,-h*.5,h*1.35,color,h*1.25)
    for(const side of [-1,1])for(let i=0;i<6;i++){
      const x=side*h*(.96-i*.086),y=h*(-1.05+i*.13+sin(t*6)*.09)
      polygon(ctx,[0,-h*.33,x,y,x*.71,y+h*.29,0,-h*.19],color+'bc')
      sparkle(ctx,x,y,6,'#fff6c8')
    }
  }
  const overlap = u.y > hero.y && u.y-hero.y < h*.73 && abs(u.x-hero.x)<w*.4;
  ctx.globalAlpha = (1-dying) * rise * (d.dead ? .48 : overlap ? .65 : 1);
  ctx.translate(face*(attack*14 - hit*7), -bounce - dying*18);
  ctx.scale(face*(1-squash*.56), (1+squash)*(1-dying*.32)*(.85+.15*rise));
  ctx.rotate(stride*.065 + attack*.24 - hit*.14 - dying*.4 + (d.dead ? -.64 : 0));
  if (d.dead) ctx.translate(w*.22,h*.2);
  if(d.hide||d.ward)ctx.globalAlpha*=.4
  if(d.phase){ctx.filter='hue-rotate(145deg) saturate(2)';ctx.scale(1.19,1.19)}
  if(d.cls!=null){
    if(d.dead){
      const fall=ease(clamp((t-(u.fell??t-1))/.48))
      ctx.rotate(.64-fall*[1.43,1.12,.9][d.cls])
      if(d.cls===2)ctx.translate(0,-18*fall)
    }else{
      const jog=d.style?.mount?1.4:.75
      ctx.translate([0,-9,-3][d.cls]*attack,-jog*[3,6,9][d.cls]*abs(stride))
      ctx.rotate([.07,-.13,-.25][d.cls]*attack+jog*[.04,.08,-.04][d.cls]*stride)
    }
  }
  if(attack>.01&&d.cls!=null){
    const dye=['#ffd376','#7fffd7','#c5a6ff'][d.cls]
    arc(ctx,0,-h*.45,h*(.48+.45*attack),dye,4,-1.7+attack,2.1)
  }
  if(isMob(d))ctx.drawImage(img,-w/2,-h,w,h);else avatar(ctx,d,img,w,h,u,t);
  const flash = max(d.frozen>0 ? .14 : 0, hit-.15, dying*.8);
  if (flash > 0) {
    ctx.globalAlpha *= flash;
    ctx.drawImage(silhouette(img),-w/2,-h,w,h);
  }
  ctx.restore();
}

function outlined(ctx,str,x,y,color,width,stroke='#111622') {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.strokeText(str,x,y);
  ctx.fillStyle = color;
  ctx.fillText(str,x,y);
}

function label(ctx,u,t,hero,target,scale,labels,cam,vw) {
  u.label = null;
  const d = u.data;
  const enemy = enemies[d.kind];
  const boss = isBoss(d);
  const name = enemy?.name ?? ((d.title?d.title+' • ':'')+d.name);
  const level = "Lv." + (d.lv ?? enemy?.lv);
  const fs = boss || hero ? 15 : 13;
  ctx.font = '700 ' + fs+'px '+font;
  const n = ctx.measureText(name).width;
  ctx.font = '700 11px '+font;
  const l = ctx.measureText(level).width;
  const width = n+l+7;
  const barW = boss ? 121 : enemy ? 56 : 82;
  const barH = boss || hero ? 5 : 4;
  const half = (max(barW,width)*.5+4) * scale;
  let y = u.y - size(d) - 14*scale - ([4,5,6,8].includes(d.kind) ? 13 : 0);
  let x = u.x;
  if (x < cam.x || x > cam.x+vw) return;
  x = clamp(x, cam.x+half, cam.x+vw-half);
  for (let i = 0; i < 3; i++) {
    const below = labels.find(a => abs(a.x-x) < a.half+half && abs(a.y-y) < scale*25);
    if (!below) break;
    y = below.y-scale*26;
    if (i===2 && enemy && !target && !boss) return;
  }
  u.label = {x,y,half};
  labels.push(u.label);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  const line = -11;
  outlined(ctx,level,-width/2+l/2,line,'#ffe5ab',3);
  ctx.font = '700 ' + fs+'px '+font;
  const color = hero ? '#8cffe9' : boss || target ? '#ffe29b' : enemy ? '#fff9ee' : '#b7e7ff';
  outlined(ctx,name,(l+7)/2,line,color,3.5);
  const left = -barW*.5;
  ctx.fillStyle = target ? '#ffe592' : '#0e151e';
  ctx.fillRect(left-1.5,-1.5,barW+3,barH+3);
  ctx.fillStyle = '#392730';
  ctx.fillRect(left,0,barW,barH);
  ctx.fillStyle = '#ffcfa6';
  ctx.fillRect(left,0,barW*clamp(u.hp/d.maxHp),barH);
  ctx.fillStyle = hero ? '#28e4b7' : enemy ? '#ef5446' : '#6bb8ff';
  ctx.fillRect(left,0,barW*clamp(d.hp/d.maxHp),barH);
  ctx.fillStyle = '#ffffff6e';
  ctx.fillRect(left,0,barW*clamp(d.hp/d.maxHp),1);
  if (target) {
    const z = -27 + 2.5*sin(t*5);
    polygon(ctx,[-11,z-9, 0,z+3, 11,z-9, 0,z-6], '#371c12');
    polygon(ctx,[-9,z-8, 0,z+1, 9,z-8, 0,z-5], '#ffd165');
  }
  if (u.speech && t-u.talk < 4.8) {
    ctx.globalAlpha = clamp((4.8-t+u.talk)*3);
    ctx.font = '600 14px '+font;
    const msg = Array.from(u.speech);
    const lines = [''];
    for (const ch of msg) {
      if (ctx.measureText(lines.at(-1)+ch).width > 186) {
        if (lines.length===3) { lines[2] += '…'; break; }
        lines.push('');
      }
      lines[lines.length-1] += ch;
    }
    const w = max(...lines.map(line => ctx.measureText(line).width)) + 24;
    const h = lines.length*21 + 12;
    const offset = clamp(0, w/2 + (cam.x-x)/scale, (cam.x+vw-x)/scale - w/2);
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.roundRect(-w/2+offset, -33-h, w, h, 9);
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = '#2d1f22';
    ctx.stroke();
    ctx.fill();
    polygon(ctx,[-6,-34,6,-34,0,-26],'#fffaf0');
    ctx.fillStyle = '#292132';
    lines.forEach((line,i) => ctx.fillText(line,offset,-16-h+21*i));
  }
  ctx.restore();
}

// Cast effects share one clock with impact and damage numbers. Rendering a
// telegraph or a projectile never resolves a hit on the client.
function floorRadius(e) {
  if (e.foe) return e.slot ? e.r || 175 : 0;
  if (e.cls === 0) return [0,175,0,225,275][e.slot];
  if (e.cls === 1) return e.slot === 4 ? 200 : 0;
  return [0,135,185,225,200][e.slot];
}

function magicFloor(ctx,e,t) {
  const r = floorRadius(e);
  if (!r) return;
  const p = (t - e.t)/e.life;
  const blade = e.cls === 0;
  const x = blade ? e.x : e.tx;
  const y = blade ? e.y : e.ty;
  const color = e.color;
  ctx.save();
  ctx.translate(x,y);
  ctx.globalAlpha = (1-p)*.7;
  disc(ctx,0,0,r,color+'39');
  arc(ctx,0,0,r,color,3);
  arc(ctx,0,0,r*ease(clamp(p*1.6)), color+'c0', 10*(1-p));
  if (e.slot >= 3) {
    arc(ctx,0,0,r-8,'#ffffff99',1.5);
    ctx.rotate(1.25*p);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU/12);
      polygon(ctx,[0,r-3,8,r-14,0,r-30,-8,r-14],color);
      polygon(ctx,[0,r-5,4,r-14,0,r-23,-4,r-14],'#fff7eb');
      arc(ctx,0,0,r-15,'#fff3dd',2,.14,.24);
    }
  }
  ctx.restore();
}

function slash(ctx,x,y,r,a,color,life,broad = false) {
  if (life < 0 || life >= 1) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(a + (ease(life)-.63)*(broad ? 3.9 : 1.8));
  ctx.scale(r,r*(broad ? .66 : .93));
  for (const [stretch,thickness,c,opacity] of [
    [1.72,.38,color,.33], [1.5,.2,color,.93], [1.36,.07,'#fff6c1',1], [1.24,.03,'#ffffff',1]
  ]) {
    ctx.globalAlpha = opacity * (1-life*life);
    const w = thickness*(1-life*.45);
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const q = i/28;
      const b = (q*2-1)*stretch;
      const radius = 1 + .12*(q-.5);
      ctx.lineTo(cos(b)*radius, sin(b)*radius);
    }
    for (let i = 28; i >= 0; i--) {
      const q = i/28;
      const b = (q*2-1)*stretch;
      const radius = 1 + .12*(q-.5) - sin(q*TAU*.5)*w;
      ctx.lineTo(cos(b)*radius, sin(b)*radius);
    }
    ctx.fillStyle = c;
    ctx.fill();
  }
  ctx.restore();
}

function projectile(ctx,x,y,tx,ty,p,color,r,arrow) {
  if (p < 0 || p > 1) return;
  const dist = hypot(tx-x,ty-y);
  const trail = min(230,dist*p);
  ctx.save();
  ctx.translate(mix(x,tx,p),mix(y,ty,p));
  ctx.rotate(Math.atan2(ty-y,tx-x));
  const g = ctx.createLinearGradient(-trail-1,0,0,0);
  g.addColorStop(0,color+'00');
  g.addColorStop(1,color);
  polygon(ctx,[-trail,-r*.25, 0,-r, 0,r, -trail,r*.25],g);
  polygon(ctx,[-trail*.83,0, 0,-r*.36, 0,r*.36],'#fffbd8');
  light(ctx,0,0,r*4,color);
  if (arrow) {
    polygon(ctx,[25,0,-8,-13,-2,0,-8,13],color);
    polygon(ctx,[22,0,-4,-7,0,0,-4,7],'#ffffd4');
  } else {
    disc(ctx,0,0,r*.71,'#fffded');
    sparkle(ctx,0,0,r*1.65,'#fff');
  }
  ctx.restore();
}

function skill(ctx,e,t) {
  const {x,y,tx,ty,color,slot} = e;
  const age = t-e.t;
  const impactAge = t-e.when;
  const flight = age/(e.when-e.t);
  const a = Math.atan2(ty-y,tx-x);
  const dist = hypot(tx-x,ty-y);
  const p = age/e.life;
  const r = floorRadius(e);
  if (e.foe && slot===0) {
    slash(ctx,x,y-36,min(123,dist),a,color,age/.23);
  } else if (e.cls===0) {
    if (slot===0) {
      slash(ctx,x,y-38,max(70,dist),a,color,age/.27);
    } else if (slot===2) {
      ctx.save();
      ctx.translate(x,y-42);
      ctx.rotate(a);
      ctx.globalAlpha = (1-p)**3;
      polygon(ctx,[0,0, dist,-36, dist+45,0, dist,36],color+'99');
      for (let i=-2; i<=2; i++) {
        polygon(ctx,[dist*abs(i)*.14, i*5, dist+12, i*13-3, dist+26, i*13+3], '#ffdfa5');
      }
      ctx.restore();
      slash(ctx,tx-38*cos(a),ty-32,90,a,color,age/.33);
    } else {
      const count = slot===4 ? 4 : 2;
      for (let i=0;i<count;i++) {
        const q = (age-i*.036)/(e.life*.76);
        slash(ctx,x,y-28,r*(.94-i*.13),a+i*TAU/count,color,q,true);
      }
      if (slot===3) {
        ctx.save();
        ctx.globalAlpha = sin(p*TAU/2);
        for (let i=0;i<14;i++) {
          const angle = i*TAU/14+p*2.6;
          const px = x+cos(angle)*r*(1-p), py = y-52+sin(angle)*r*(1-p)*.66;
          light(ctx,px,py,30,'#ff1942');
          sparkle(ctx,px,py,9,'#fff6cd');
        }
        ctx.restore();
      }
    }
  } else if (e.cls===1 && slot < 4) {
    if (slot===1) {
      const length = max(480,dist);
      projectile(ctx,x,y-44,x+cos(a)*length,y-44+sin(a)*length,flight*max(dist,140)/length,color,15,true);
    } else {
      if (slot===2 && e.targets.length) {
        for (const point of e.targets) projectile(ctx,x,y-54,point.x,point.y-36,flight,color,9,true);
      } else if (dist > 1) projectile(ctx,x,y-54,tx,ty-34,flight,color,7,true);
      if (slot===3) {
        ctx.save();
        ctx.globalAlpha = 1-p;
        for (let i = 0; i < 8; i++) {
          const angle = a+TAU*i/8;
          sparkle(ctx,x+cos(angle)*p*80,y-42+sin(angle)*p*72,16*(1-p),color);
        }
        ctx.restore();
      }
    }
  } else if (e.cls===1) {
    for (let i=0;i<31;i++) {
      const q = (age-(i%6)*.075)/.24;
      const a = i*2.4;
      const bx = tx+cos(a)*Math.sqrt(i/31)*184;
      const by = ty+sin(a)*Math.sqrt(i/31)*184;
      projectile(ctx,bx+110,by-404,bx,by,q,color,6,true);
      if (q>1 && q<1.55) light(ctx,bx,by,52*(1.55-q),color);
    }
  } else if (e.cls===2) {
    if (slot === 4) {
      projectile(ctx,tx+260,ty-635,tx,ty-18,flight,color,46,false);
    } else if (slot !== 3) {
      projectile(ctx,x,y-72,tx,ty-34,flight,color,slot ? 17 : 9,false);
    }
  }
  if (!r || impactAge < 0 || e.cls===0 || e.cls===1) return;
  const q = clamp(impactAge / (e.life-(e.when-e.t)));
  ctx.save();
  ctx.translate(tx,ty);
  ctx.globalAlpha = (1-q)**2;
  light(ctx,0,-18,r*1.15,color);
  arc(ctx,0,-18,r*ease(q),'#fffad8',(1-q)*11);
  if (e.cls===2 && slot===3) {
    ctx.globalAlpha = sin(q*TAU/2);
    for (let i=0;i<11;i++) {
      const a = i*2.4;
      const x = cos(a)*r*(i/11), y = sin(a)*r*(i/11)-124*q;
      light(ctx,x,y,39,'#ffdf72');
      ctx.fillStyle = '#fff5c7';
      ctx.fillRect(x-10,y-3,20,6);
      ctx.fillRect(x-3,y-10,6,20);
    }
  } else {
    const ice = e.cls===2 && slot===2;
    for (let i=0;i<18;i++) {
      const a = i*2.4;
      const height = (ice ? 128 : 100)*(.63+.41*cos(i))*sin(Math.sqrt(q)*TAU/2);
      const x = cos(a)*r*(.26+.67*i/18)*ease(q);
      const y = sin(a)*r*(.26+.67*i/18)*ease(q);
      const dx = cos(a)*height*.43;
      ctx.globalAlpha = 1-q;
      polygon(ctx,[x-15,y, x+dx,y-height, x+16,y, x,y+7],color);
      polygon(ctx,[x-9,y, x+dx,y-height, x,y],ice ? '#bcfbff' : '#fff5bc');
      light(ctx,x,y-height*.23,67,color);
    }
  }
  ctx.restore();
}

function impact(ctx,e,age) {
  if (age>.34) return;
  const p = clamp(age/.34);
  const x = e.x, y = e.y - e.h*.48;
  const effect = e.heal ? '#39ff99' : e.crit ? '#ff9900' : '#ffbe5b';
  ctx.save();
  ctx.globalAlpha = (1-p)**2;
  light(ctx,x,y,e.crit ? 108 : 73,effect);
  sparkle(ctx,x,y,55,'#fffee8');
  ctx.globalAlpha = 1-p;
  for (let i=0; i<9; i++) {
    const a = i*2.4+e.jitter;
    const r = (19+(i%5)*14)*ease(p);
    const dx = x+cos(a)*r, dy = y+sin(a)*r-p*15;
    sparkle(ctx,dx,dy,4+(i%3)*3,'#fffde2');
  }
  ctx.restore();
}

function number(ctx,e,p,scale) {
  ctx.save();
  ctx.translate(e.x+e.jitter*(1+p),e.y-e.h-31-ease(p)*56);
  const s = scale*(.94+.31*sin(clamp(p*4)*TAU*.5));
  ctx.scale(s,s);
  ctx.globalAlpha = clamp((1-p)*3.5);
  ctx.font = 'italic 900 ' + (e.crit ? 34 : 25) + 'px system-ui';
  const text = (e.heal ? '+' : '')+abs(e.value)+(e.crit ? '!' : '');
  outlined(ctx,text,0,0,e.color,4,'#2a1620');
  ctx.restore();
}

// The constellation traces the shared boon radius on the ground. Its
// class-specific emblem rises clear of the caster and their nameplate.
function starField(ctx,e,p) {
  const fade = clamp((1-p)*2.1);
  const r = ease(clamp(p*2.65))*340;
  const c = e.color;
  ctx.save();
  ctx.translate(e.x,e.y);
  ctx.globalAlpha = fade;
  disc(ctx,0,0,r,'#10143c58');
  disc(ctx,0,0,r,c+'27');
  arc(ctx,0,0,r,c,6);
  arc(ctx,0,0,r,'#fffbd9',1.6);
  arc(ctx,0,0,r*.96,'#fffbe6a0',1);
  for (let i=0;i<16;i++) {
    const a = i*TAU/16 + p*.36;
    const x = r*.96*cos(a), y = r*.96*sin(a);
    const s = (i%2 ? 8 : 20) * (1+.25*sin(i+12*p));
    light(ctx,x,y,s*3.7,c);
    sparkle(ctx,x,y,s,'#ffffed');
  }
  // Draw a trail of linked stars spiralling out from the player.
  for (let i=0; i<4; i++) {
    let x=0,y=0;
    for (let j=1;j<=5;j++) {
      const a = i*TAU/4 + j*.21 + .14*sin(j*2.25) + p*.36;
      const px = cos(a)*r*j*.187, py = sin(a)*r*j*.187;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(px,py);
      ctx.lineWidth = 4;
      ctx.strokeStyle = c+'70';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#fffceab0';
      ctx.stroke();
      light(ctx,px,py,28,c);
      sparkle(ctx,px,py,6+abs(cos(p*8+j))*7,'#fff');
      x=px; y=py;
    }
  }
  ctx.restore();
}

function starCrest(ctx,e,p) {
  const c = e.color;
  const fade = clamp((1-p)*3)*clamp(p*8);
  ctx.save();
  ctx.translate(e.x,e.y);
  for (let i=0;i<24;i++) {
    const q = clamp((p-(i%4)*.07)*1.42);
    if (q<=0 || q>=1) continue;
    const a = i*2.4;
    const r = 64+230*(i/24);
    const x = cos(a)*r+sin(a+q*2)*24, y = sin(a)*r-135*q;
    ctx.globalAlpha = sin(TAU*.5*q);
    polygon(ctx,[x-2,y,x+2,y,x,y+48],c+'ac');
    light(ctx,x,y,19,c);
    sparkle(ctx,x,y,9,'#fff');
  }
  ctx.globalAlpha = fade;
  ctx.translate(0,-92-ease(clamp(p*3.4))*87-15*p);
  light(ctx,0,0,99,c);
  light(ctx,0,0,151,c,10);
  const scale = .75 + .25*ease(clamp(p*4)) + .13*sin(clamp(p*3)*TAU/2);
  ctx.scale(scale,scale);
  arc(ctx,0,0,34,c,3,p*4,2.44);
  arc(ctx,0,0,34,c,3,p*4+TAU/2,2.44);
  sparkle(ctx,-43,0,11,'#fff');
  sparkle(ctx,43,0,11,'#fff');
  const crest = [
    [-21,-15, 0,-24, 21,-15, 18,7, 10,18, 0,25, -10,18, -18,7],
    [0,-28, 17,-2, 19,8, 13,19, 0,24, -13,19, -19,8, -17,-2],
    [-8,-23, 8,-23, 8,-8, 23,-8, 23,8, 8,8, 8,23, -8,23, -8,8, -23,8, -23,-8, -8,-8]
  ][e.cls];
  polygon(ctx,crest,['#ad5414','#006574','#753ab3'][e.cls]);
  ctx.lineWidth=3;
  ctx.strokeStyle='#fffbd6';
  ctx.stroke();
  sparkle(ctx,0,1,15,'#fff');
  ctx.restore();
}

function levelUp(ctx,e,p) {
  ctx.save();
  ctx.translate(e.x,e.y);
  ctx.globalAlpha = 1-p;
  light(ctx,0,-121,131,'#ffd039',224);
  for (let i=0;i<19;i++) {
    const x = 82*cos(i*2.4);
    const y = (1+(i%7)*.2)*170*ease(p);
    polygon(ctx,[x-5,0, x,-y, x+5,0],'#fff4a47a');
    sparkle(ctx,x,-y,11,'#fff8d0');
  }
  ctx.globalAlpha = clamp((1-p)*4);
  ctx.font = '800 26px '+font;
  outlined(ctx,'เลเวลเพิ่ม!',0,-164-42*ease(p),'#ffe88a',5,'#442319');
  ctx.restore();
}
function costume(d){return ''+d.cls+d.look.sex+Number(d.job>=0)}
const steeds=[]
function regalia(c,s,h,t){
 if(s.aura){
   const hue=s.aura===1?'#ffba55':'#b892ff'
   light(c,0,-h*.4,h*.87,hue,h*.8)
   c.save()
   c.scale(1,.32)
   c.strokeStyle=hue;c.lineWidth=h*.018
   c.beginPath();c.arc(0,0,h*.61,0,TAU);c.stroke()
   c.restore()
   for(let i=0;i<10;i++){
     const a=i*TAU/10+t
     sparkle(c,cos(a)*h*.6,h*(sin(a)*.19-((i*.31+t*.38)%1)*.78),h*.045,hue)
   }
 }
 for(const side of [-1,1]){
   if(s.wings){
     c.save();c.scale(side,1);c.translate(0,-h*.39)
     c.rotate(.09*sin(t*3))
     const colors=s.wings===1?['#d47541','#ffbd54','#fff1c5']:['#5744c3','#80caff','#edffff']
     for(let i=0;i<7;i++){
       const x=h*(.92-.068*i),y=h*(-.64+.16*i)
       c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(.53*h,y*.3-.1*h,x,y)
       c.quadraticCurveTo(x*.76,y+.31*h,0,h*.1)
       c.fillStyle=colors[i%2];c.fill();c.strokeStyle=colors[2];c.lineWidth=h*.009;c.stroke()
       sparkle(c,x,y,h*.03,colors[2])
     }
     c.restore()
   }
   if(s.robe){
     c.save();c.scale(side,1)
     const x=h*(.41+.04*sin(t*3))
     polygon(c,[0,-h*.67,.19*h,-h*.64,x,-h*.04,.13*h,-.12*h,0,-h*.4],s.robe===1?'#ae234c':'#128b84')
     polygon(c,[.18*h,-h*.62,x,-h*.04,x-.05*h,-h*.06],'#ffda84')
     c.restore()
   }
 }
}
function avatar(c,d,img,w,h,u,t=0){
 c.save()
 const s=d.style||{}
 regalia(c,s,h,t)
 const horse=s.mount&&(steeds[s.mount]??=asset(s.mount===1?'e1':'e13'))
 if(horse?.naturalWidth){
   c.translate(0,-h*.24)
   c.scale(.85,.85)
 }
 const l=d.look
 c.save()
 let plus=Math.max(0,...Object.values(d.gearView||{}).map(i=>i?.plus||0))
 if(plus||d.job>=0){c.shadowColor=jobColor[d.job]||'#ffbd3a';c.shadowBlur=10+plus}
 c.filter='hue-rotate('+[0,50,120,170,230,300][l.color]+'deg)'
 const a=u?.atlas
 if(!d.dead&&a?.naturalWidth&&l.sex===Number(d.cls>0)&&(u.speed>.2||t-u.attack<.38)){
 const i=t-u.attack<.38?(t-u.attack<.14?2:3):Math.floor(u.stride/Math.PI)%2
 c.drawImage(a,i*362,0,362,362,-h*.51,-h*1.01,h*1.02,h*1.02)
 }else c.drawImage(img,-w/2,-h,w,h)
 c.restore()
 if(l.hair){for(let x of l.hair===1?[-.086]:[-.086,.06])disc(c,h*x,-h*.936,h*.043,['#ddd','#222','#fff','#a32','#edb847','#9674bc'][l.color])}
 if(l.face)sparkle(c,h*.05,-h*.866,h*.023,l.face===1?'#ef4033':'#44bdff')
 const weapon=d.gearView?.weapon,armor=d.gearView?.armor
 const dyes=['#c7d9e9','#51e09e','#54aaff','#de80ff','#ffad45','#ff6262','#a3ffee']
 if(armor){
   c.save()
   c.strokeStyle=dyes[armor.rarity];c.lineWidth=h*.018
   for(const side of [-1,1]){
     c.beginPath();c.moveTo(side*h*.09,-h*.52);c.lineTo(side*h*.23,-h*.48);c.lineTo(side*h*.17,-h*.37);c.stroke()
   }
   c.restore()
 }
 if(weapon&&!(a?.naturalWidth&&l.sex===Number(d.cls>0)&&(u.speed>.2||t-u.attack<.38))){
   c.save();c.translate(h*.15,-h*.43)
   c.rotate(.75+sin((t-(u?.attack||0))*8)*.08)
   c.strokeStyle=dyes[weapon.rarity];c.lineWidth=h*.027
   c.shadowColor=weapon.plus>=10?'#ff6526':weapon.plus>=5?'#c690ff':c.strokeStyle
   c.shadowBlur=weapon.plus*1.5
   c.beginPath()
   if(d.cls===1)c.arc(0,0,h*.29,-1.55,1.55)
   else {c.moveTo(0,h*.12);c.lineTo(0,-h*.46)}
   c.stroke()
   if(d.cls===0)polygon(c,[-.06*h,0,.06*h,0,0,-.5*h],c.strokeStyle)
   if(d.cls===2)disc(c,0,-h*.47,h*.073,c.strokeStyle)
   if(weapon.plus)sparkle(c,0,-h*.46,h*(.04+weapon.plus*.006),'#fff8c8')
   c.restore()
 }
 if(d.spirit){
   const key=d.path===2?19:21
   const familiar=steeds[key]??=asset('e'+key)
   if(familiar.naturalWidth)c.drawImage(familiar,-h*.95,-h*(1.2+.1*sin(t*5)),h*.62,h*.62)
 }
 Object.values(d.gearView||{}).forEach((v,i)=>{if(v)sparkle(c,(-.25+.10*i)*h,-h*.32,h*.055,['#fff','#64fdb4','#509aff','#df85ff','#ffb450','#ff526e','#78fff3'][v.rarity])})
 c.restore()
 if(horse?.naturalWidth){
   const width=h*.69*horse.naturalWidth/horse.naturalHeight
   c.drawImage(horse,-width*.43,-h*.53,width,h*.69)
   sparkle(c,h*.05,-h*.31,h*.07,'#ffe58a')
 }
}
export async function drawPortrait(canvas,d){
 let img=asset('i'+costume(d));await img.decode()
 if(d.style?.mount)await (steeds[d.style.mount]??=asset(d.style.mount===1?'e1':'e13')).decode()
 let c=canvas.getContext('2d');c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height);c.translate(canvas.width/2,canvas.height*(d.style?.mount?.84:.92))
 let h=Math.min(canvas.height*.82,canvas.width*.95*img.height/img.width)
 if(d.style)h=Math.min(h,canvas.width*.46)
 avatar(c,d,img,h*img.width/img.height,h)
}
