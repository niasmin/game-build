import {test} from 'node:test'
import assert from 'node:assert/strict'
import {calendar,collect,recordKill} from '../public/rewards.js'
test('Thai daily reset, duplicate protection and capped offline rewards',()=>{
 const p={gold:0,prog:{}}
 const t=Date.UTC(2026,11,14,16,59)
 calendar(p,t,true)
 const claim=key=>collect(p,{key},()=>{})
 claim('daily');claim('daily')
 assert.equal(p.gold,20)
 calendar(p,t+61000);claim('daily')
 assert.equal(p.gold,45)
 calendar(p,t+86400000,true)
 assert.equal(p.prog.journal.afk,48)
 recordKill(p,{kind:3});recordKill(p,{kind:3})
 claim('mail');claim('mail')
 assert.equal(p.gold,60)
})
