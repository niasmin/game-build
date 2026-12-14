import {slots,starCount,reforge} from './equipment.js'
import { classes, enemies } from './data.js';

const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
const valid = (id, list) => Number.isInteger(id) && id >= 0 && id < list.length;

export const gems = [
  { key:'ruby', name:'ทับทิม', color:'#ff9d99', stat:'atk', plus:6, desc:'โจมตี +6' },
  { key:'azure', name:'ไพลิน', color:'#80caff', stat:'def', plus:4, desc:'ป้องกัน +4' },
  { key:'jade', name:'หยก', color:'#83edc4', stat:'maxHp', plus:50, desc:'HP +50' },
];
export const materials = {
  wood:'ไม้',ore:'แร่เงิน', herb:'สมุนไพร', crystal:'ผลึกดาว', 
  ...Object.fromEntries(gems.map(gem=>[gem.key, gem.name])),
  food:'อาหารสัตว์', trap:'บ่วงดาว'
};
export const recipes = [
  { key:'trap', cost:{herb:1,wood:1}, qty:1 },
  { key:'food', cost:{herb:2}, qty:3 },
  { key:'potions', cost:{herb:1}, qty:2 },
  { key:'ruby', cost:{crystal:2,ore:2}, qty:1 },
  { key:'azure', cost:{crystal:2,ore:1,herb:1}, qty:1 },
  { key:'jade', cost:{crystal:2,herb:2}, qty:1 },
];
export const socketCount = item => 1 + Math.floor((item?.plus || 0)/7);
export function enhanceCost(item){
  const tier = (item?.plus||0)+1;
  return {gold:20*tier, ore:Math.ceil(tier/5), ...(tier>5 && {crystal:Math.ceil((tier-5)/5)})};
}
export const jobs=['Paladin','Berserker','Samurai','Sniper','Beast Master','Assassin','Archmage','Necromancer','Priest'].map((name,i)=>({name,skill:{name:['แสงพิทักษ์','คลั่งโลหิต','ตัดมิติ','ศรดาวดับ','ฝูงอสูร','เงาสังหาร','มหาวิบัติ','สูบชีพ','พรนิรันดร์'][i],desc:['โจมตีและเปิดโล่ 8 วินาที','โจมตี 850%','พุ่งฟันและหยุด 3 วิ','ยิงไกล 900%','โจมตีแรงขึ้นเมื่อมีคู่หู','โจมตี 800% และหยุด 2 วิ','ระเบิดวงกว้าง','โจมตีพร้อมดูดเลือด','ฟื้นพลังทีม 50%'][i],mp:35,lv:30,range:i===3?660:460,cd:12}}))
export const souls=['ไฟ • เผาไหม้','น้ำแข็ง • แช่แข็ง','ความมืด • ดูดเลือด','สายฟ้า • ชิ่ง']
export function itemStats(i){return {atk:i.atk+(i.bonus?.atk||0)+(i.atk?2*i.plus||0:0)+(i.gem===0?6:0),def:i.def+(i.bonus?.def||0)+(i.def?i.plus||0:0)+(i.gem===1?4:0),maxHp:(i.gem===2?50:0)+(i.bonus?.maxHp||0)}}
export function progressJoin(p){for(const slot in slots)p.gear[slot]??=null;p.prog??={r:[0,0,0,0,0],ore:0,wood:0,herb:0,crystal:0,food:0,trap:1,owned:[],active:[],pets:{}}}
export function progressAttributes(p){
 const count=starCount(p.gear)
 if(count>=2)p.maxHp+=150
 if(count>=4)p.def+=20
 if(count>=6)p.atk+=40
 p.drain=count?0.03:0
 for(let i of Object.values(p.gear))if(i){let a=itemStats(i);p.atk+=a.atk-i.atk;p.def+=a.def-i.def;p.maxHp+=a.maxHp}}
export function progressSkill(p,k){
 if(k===5)return jobs[p.job]?.skill
 const s=classes[p.cls].skills[k];if(s)return {...s,cd:Math.round(s.cd*(1-.025*p.prog.r[k])*100)/100}
}
export function progressDamage(p,k){return 1+(p.prog.r[k]||0)*.06}
export function progressSpecial(p,m,c){
 let j=p.job
 if(j===0)p.shield=8
 if(j===2){p.x=m.x;p.y=m.y}
 if(j===8)for(let a of c.alliesOf(p))c.heal(a,a.maxHp/2)
 if(j===6){for(let a of c.enemiesOf(p))if(c.dist(a,m)<280)c.strike(p,a,6)}
 else {let d=c.strike(p,m,[5,8.5,7,9,p.pet>=0?10:5,8,6,6,3][j],j===2?3:j===5?2:0);if(j===7)c.heal(p,d*.45)}
}
export function progressHit(p,m,d,c){
 if(p.drain)c.heal(p,d*p.drain)
 const s=p.prog.active
 if(s.includes(2))c.heal(p,d*.08)
 if(s.includes(1)&&Math.random()<.2)m.frozen=1
 if(s.includes(0))m.burn={p,n:3,t:0}
 if(s.includes(3)){let q=c.enemiesOf(p).find(a=>a!==m&&c.dist(a,m)<240);if(q)c.strike(p,q,.5,0,true)}
}
export function progressDrop(p,m,c){
 const g=p.prog
 if(m.boss){g.crystal+=2;const k=(m.zone+2)%4;if(!g.owned.includes(k)){g.owned.push(k);c.notify(p,'วิญญาณ '+souls[k])}}
 if(g.armed&&!m.boss){g.armed=false;p.pet=m.kind;g.pets[p.pet]??=1;c.notify(p,'จับ '+enemies[m.kind].name+' แล้ว')}
}
export function progressGather(p,t,c){p.prog[t]+=3;p.dirty=true;c.notify(p,'เก็บวัตถุดิบ +3')}
export function progressOrder(p,msg,c){
 if(msg.type!=='develop')return false
 const g=p.prog,k=msg.k,i=p.gear[msg.slot]
 if(!Number.isInteger(k)||k<0)return true
 if(msg.a==='transfer'||msg.a==='reroll'){
   c.notify(p,reforge(p,msg)?(msg.a==='transfer'?'ย้ายค่าตีบวกไปยังของในกระเป๋าแล้ว':'สุ่มโบนัสใหม่แล้ว'):'ตรวจสอบอุปกรณ์ ทอง และผลึกอีกครั้ง')
 }
 else if(msg.a==='job'&&p.lv>=30&&p.job===-1&&k<3)p.job=p.cls*3+k
 else if(msg.a==='rank'&&k<5&&g.r[k]<15&&g.r.reduce((a,b)=>a+b)<p.lv)g.r[k]++
 else if(msg.a==='soul'&&g.owned.includes(k)){if(g.active.includes(k))g.active.splice(g.active.indexOf(k),1);else if(g.active.length<3)g.active.push(k)}
 else if(msg.a==='trap'&&g.trap&&!g.armed){g.trap--;g.armed=true}
 else if(msg.a==='pet'&&g.pets[k])p.pet=k
 else if(msg.a==='feed'&&p.pet>=0&&g.food&&g.pets[p.pet]<50){g.food--;g.pets[p.pet]++}
 else if(msg.a==='craft'&&recipes[k]){let r=recipes[k];if(!Object.entries(r.cost).every(([a,b])=>g[a]>=b))return c.notify(p,'วัตถุดิบไม่พอ')||true;for(let a in r.cost)g[a]-=r.cost[a];if(r.key==='potions')p.potions=Math.min(99,p.potions+r.qty);else g[r.key]=(g[r.key]||0)+r.qty}
 else if(msg.a==='plus'&&i?.id&&(i.plus||0)<15&&p.gold>=20*((i.plus||0)+1)&&g.ore){i.plus=(i.plus||0)+1;p.gold-=20*i.plus;g.ore--}
 else if(msg.a==='gem'&&i?.id&&gems[k]&&g[gems[k].key]){g[gems[k].key]--;i.gem=k}
 else c.notify(p,'ตรวจสอบวัตถุดิบและเงื่อนไขอีกครั้ง')
 c.attributes(p);return true
}
export function progressLevel(){}
export function progressTick(p,c){
 if(p.pet<0||p.zone===11)return
 if((p.petTimer=(p.petTimer||0)-1)>0)return
 p.petTimer=30
 let m=c.enemiesOf(p).find(a=>a.attackers.has(p.id)&&c.dist(a,p)<500)
 if(m)c.strike(p,m,(.45+p.prog.pets[p.pet]*.04)*(p.prog.book.pet[p.pet]?1.75:1),0,true)
}
