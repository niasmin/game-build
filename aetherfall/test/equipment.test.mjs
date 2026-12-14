import test from 'node:test'
import assert from 'node:assert/strict'
import {progressAttributes,progressJoin,progressOrder,itemStats} from '../public/progression.js'
import {slots,rarityFor,rollBonus} from '../public/equipment.js'

const ctx={notify(){},attributes(){}}
const fixture=()=>{
 const weapon={slot:'weapon',id:'old',plus:8,atk:10,def:0,gem:0,rarity:3}
 const p={gear:{weapon,ring:null,armor:null},bag:[{...weapon,id:'new',gem:1,plus:0}],gold:100}
 progressJoin(p)
 return p
}
test('legacy save gains three empty slots, transfer keeps gems and rejects stale targets',()=>{
 const p=fixture()
 assert.deepEqual(Object.keys(p.gear).sort(),Object.keys(slots).sort())
 const move=()=>progressOrder(p,{type:'develop',a:'transfer',k:0,slot:'weapon',source:'old',target:'new'},ctx)
 const t=p.bag[0]
 t.slot='ring'
 move()
 assert.equal(t.plus,0)
 t.slot='weapon'
 t.plus=2
 move()
 assert.equal(t.plus,2)
 t.plus=0
 move()
 move()
 assert.deepEqual([p.gear.weapon.plus,t.plus,p.gear.weapon.gem,t.gem],[0,8,0,1])
})
test('boss tiers, unique affixes and reroll costs',()=>{
 const p=fixture(),i=p.gear.weapon
 for(const [r,n] of [[.08,4],[.02,5],[.001,6]]){
   assert.equal(rarityFor({boss:true},r),n)
   assert.equal(Object.keys(rollBonus(n)).length,n-3)
 }
 i.rarity=6
 const roll=()=>progressOrder(p,{type:'develop',a:'reroll',k:0,slot:'weapon',source:'old'},ctx)
 roll()
 assert.equal(p.gold,100)
 p.prog.crystal=1
 roll()
 roll()
 assert.deepEqual([p.gold,p.prog.crystal,Object.keys(i.bonus).length],[0,0,3])
 assert.equal(itemStats(i).atk,32+i.bonus.atk)
})
test('set thresholds accumulate only while worn',()=>{
 const gear={}
 for(let n=0;n<=6;n++){
   const p={gear,atk:0,def:0,maxHp:0}
   progressAttributes(p)
   assert.deepEqual([p.drain,p.maxHp,p.def,p.atk],[n?.03:0,n>=2?150:0,n>=4?20:0,n>=6?40:0])
   gear[n]={rarity:4,atk:1,def:1,plus:0}
 }
})
