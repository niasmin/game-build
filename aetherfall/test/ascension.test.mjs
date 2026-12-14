import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createSimulation} from '../public/simulation.js'
function setup(lv=100){
 let saved={lv},snap
 const world=createSimulation({randomUUID,saveFile:()=>randomUUID(),readSave:()=>structuredClone(saved),
 writeSave:(_,s)=>saved=structuredClone(s),send:(s,d)=>{if(d.type==='state')snap=d}})
 function join(name){
   const sock={bufferedAmount:0}
   world.join(sock,{token:randomUUID(),name,cls:1})
   return sock.player
 }
 const p=join('ดาวเหนือ')
 const tick=()=>{world.update();return snap}
 const order=msg=>world.order(p,msg)
 const clear=()=>{
   for(let i=0;i<100;i++){
     const state=tick()
     if(state.me.dungeon?.cleared)return state
     p.atk=1000000;p.cd[0]=0
     order({type:'cast',slot:0})
   }
   assert.fail('timeout')
 }
 return {p,join,order,tick,clear,world}
}
test('100 consecutive floors, milestones, tower cap and locked cosmetics',()=>{
 const {p,order,clear,tick}=setup()
 const mount=()=>order({type:'style',key:'mount',n:2})
 mount()
 assert.equal(p.prog.star.mount,0)
 for(let i=1;i<=100;i++){
   order({type:'challenge',mode:'tower'})
   clear()
   assert.equal(p.prog.star.floor,i)
   if(i%10===0)assert.ok(p.bag[0].rarity>=4)
   p.bag=[]
   order({type:'travel',zone:0})
   for(let j=0;j<65;j++)tick()
 }
 mount()
 assert.equal(p.prog.star.mount,2)
 order({type:'challenge',mode:'tower'})
 assert.equal(p.zone,0)
})
test('party raid validates all members and distributes final rewards',()=>{
 const {p,join,order,clear}=setup()
 const q=join('ดาวใต้')
 p.party=q.party='a';p.partyLeader=true
 q.lv=39
 const raid=()=>order({type:'challenge',mode:'raid'})
 raid();assert.equal(p.zone,0)
 q.lv=100;raid()
 assert.equal(q.instance,p.instance)
 assert.equal(clear().me.dungeon.wave,3)
 for(const a of [p,q]){
  assert.equal(a.prog.star.raid,1)
  assert.equal(a.bag.length,4)
  assert.ok(a.bag.at(-1).rarity>=4)
 }
})
test('legend requires capacity and grants high tier loot, rebirth requires confirmation and persists',()=>{
 const {p,join,order,clear,tick,world}=setup()
 p.bag=Array(22).fill({})
 const run=()=>order({type:'challenge',mode:'legend'})
 run();assert.equal(p.zone,0)
 p.bag=[];run()
 assert.equal(clear().me.dungeon.wave,2)
 assert.ok(p.bag.at(-1).rarity>=4)
 const rebirth=()=>order({type:'rebirth',confirm:0})
 rebirth();assert.equal(p.lv,100)
 for(let j=0;j<130;j++)tick()
 order({type:'rebirth'});assert.equal(p.lv,100)
 rebirth();rebirth()
 world.saveAll()
 const q=join('อรุณ')
 assert.equal(q.lv,1)
 assert.equal(q.prog.star.rebirth,1)
 assert.equal(q.prog.star.legend,1)
 assert.equal(q.bag.length,3)
 assert.equal(q.atk,60)
})
test('world boss list matches the live battlefield and credits a kill',()=>{
 const {p,order,tick}=setup()
 const zone=tick().me.worlds[0]
 order({type:'travel',zone})
 const boss=tick().enemies.find(e=>e.kind===29)
 p.x=boss.x;p.y=boss.y;p.atk=1000000
 order({type:'cast',slot:0,target:boss.id})
 assert.equal(tick().me.worlds.includes(zone),false)
 assert.equal(p.prog.star.world,1)
})
