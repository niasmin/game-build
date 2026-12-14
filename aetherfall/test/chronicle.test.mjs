import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {storage} from '../storage.mjs'
import {createSimulation} from '../public/simulation.js'
import {createSocial} from '../public/social.js'
function game(t){
 const dir=mkdtempSync(join(tmpdir(),'af-test-'))
 const store=storage(dir),social=createSocial(store)
 t.after(()=>{store.db.close();rmSync(dir,{force:true,recursive:true})})
 let time=Date.now()
 const world=createSimulation({...store,social,randomUUID,now:()=>time,send(s,d){s.data=d}})
 const add=name=>{
  const sock={}
  world.join(sock,{name,token:randomUUID(),cls:1})
  return sock.player
 }
 const order=(p,action,opt={})=>{p.nextContact=0;world.order(p,{type:'social',action,...opt})}
 return {world,store,dir,order,add,advance:n=>time+=n}
}
test('mutual trade consumes a single request, whisper private, persistent links and GM reports',t=>{
 const {order,world,store,add}=game(t),a=add('Amber'),b=add('Blue'),c=add('Cloud')
 a.bag=[{id:'one',name:'test'}]
 order(a,'trade',{id:b.id,item:'one',price:35})
 const key=b.request.key
 order(b,'agree',{key});order(b,'agree',{key})
 assert.deepEqual([a.gold,b.gold,a.bag.length,b.bag.length],[85,15,0,1])
 order(a,'whisper',{id:b.id,text:'secret'})
 assert.ok(b.events.some(e=>e.text==='secret'))
 assert.ok(!c.events.some(e=>e.text==='secret'))
 for(const kind of ['friend','marry']){
  order(a,kind,{id:b.id});order(b,'agree',{key:b.request.key})
 }
 order(b,'watch',{tab:'network'});world.update()
 assert.equal(b.socket.data.me.social.page.details.length,2)
 order(a,'report',{id:c.id,text:'spam'})
 assert.equal(store.db.prepare('select count(*) n from reports').get().n,1)
 order(a,'watch',{tab:'admin'});world.update()
 assert.equal(a.socket.data.me.social.page,null)
})
test('auction refunds outbid user and pays disconnected owner exactly once',t=>{
 const {order,world,store,add}=game(t),a=add('Amber'),b=add('Blue'),c=add('Cloud')
 a.bag=[{id:'one',price:15,name:'test'}]
 order(a,'auction',{item:'one'})
 order(b,'bid',{id:1,amount:25})
 assert.equal(b.gold,25)
 order(c,'bid',{id:1,amount:35})
 assert.deepEqual([b.gold,c.gold],[50,15])
 world.disconnect(a)
 store.db.exec('update bids set until=0')
 order(b,'claim',{id:1})
 order(c,'claim',{id:1});order(c,'claim',{id:1})
 assert.equal(c.bag.length,1)
 assert.equal(store.readSave(a.file).gold,85)
})
test('isolated worlds and shared arena queue',t=>{
 const {world,add,order}=game(t),a=add('Amber'),b=add('Blue')
 world.order(a,{type:'realm',n:2});world.update()
 assert.equal(a.socket.data.players.length,1)
 assert.equal(a.realm,2)
 for(const p of [a,b])order(p,'queue',{mode:'pvp'})
 assert.equal(a.zone,11);assert.equal(a.instance,b.instance)
})
test('home timers, free talents, roll cooldown and rift',t=>{
 const {world,add,advance}=game(t),p=add('Amber')
 const doIt=(a,k)=>world.order(p,{type:'book',a,k})
 doIt('fish');doIt('fish');doIt('sow');doIt('harvest')
 assert.equal(p.prog.book.fish,1);assert.equal(p.prog.book.crop,0)
 advance(61000);doIt('harvest');doIt('cook')
 assert.equal(p.potions,8)
 doIt('roll');const x=p.x;doIt('roll');assert.equal(p.x,x)
 p.lv=60;p.job=3;doIt('talent',1)
 for(let i=0;i<6;i++){doIt('path',i);assert.equal(p.prog.book.path,i)}
 world.order(p,{type:'challenge',mode:'rift'})
 for(let i=0;i<200&&!p.prog.book.runs;i++){
  world.update();p.atk=1e6;p.cd[0]=0;world.order(p,{type:'cast',slot:0})
 }
 assert.equal(p.prog.book.runs,1)
 assert.ok(p.bag.at(-1).rarity>=4)
})
test('SQLite hot backup restores characters to fresh directory',t=>{
 const {dir,add}=game(t),a=add('Amber')
 execFileSync(process.execPath,['backup.mjs','backup',dir,dir+'/copy'])
 execFileSync(process.execPath,['backup.mjs','restore',dir+'/copy',dir+'/restore'])
 const db=storage(dir+'/restore')
 assert.equal(db.readSave(a.file).name,'Amber')
 db.db.close()
})
test('six ascended abilities consume mana only once during cooldown',t=>{
 const {world,add}=game(t)
 for(let i=0;i<6;i++){
  const p=add('Star'+i)
  p.job=3;p.lv=60
  world.order(p,{type:'book',a:'path',k:i})
  p.zone=4;p.x=1500;p.y=330
  const mp=p.mp
  for(let n=0;n<2;n++)world.order(p,{type:'book',a:'ultimate'})
  assert.equal(p.ultimate,18)
  assert.equal(p.mp,mp-20)
  if(i===0)assert.equal(p.hide,3)
  if(i===2||i===4)assert.ok(p.spirit>=10)
  if(i===3)assert.equal(p.shield,6)
 }
})
test('walk across unlocked edge and reject level locked destination',t=>{
 const {world,add}=game(t)
 const p=add('Horizon')
 p.x=1848
 world.order(p,{type:'move',dx:1,dy:0})
 world.update()
 assert.equal(p.zone,0)
 p.lv=10;world.update()
 assert.equal(p.zone,1)
 assert.ok(p.x<320)
})
