import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {WebSocket} from 'ws'
test('24 local clients join four channels and receive shared online counts',{timeout:18000},async t=>{
 const SAVE_DIR=mkdtempSync(join(tmpdir(),'af-load-'))
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,SUPABASE_DB_URL:'',PORT:'0',SAVE_DIR}})
 const clients=[]
 t.after(async()=>{
   for(const ws of clients)ws.terminate()
   if(child.kill())await once(child,'exit')
   rmSync(SAVE_DIR,{recursive:true,force:true})
 })
 const port=String((await once(child.stdout,'data'))[0]).match(/on (\d+)/)[1]
 const host='127.0.0.1:'+port
 assert.equal((await fetch('http://'+host+'/api/gm')).status,403)
 await Promise.all(Array.from({length:24},(_,i)=>new Promise((resolve,reject)=>{
   const ws=new WebSocket('ws://'+host+'/ws')
   clients.push(ws)
   let ticks=0
   ws.on('error',reject)
   ws.on('open',()=>ws.send(JSON.stringify({type:'join',token:randomUUID(),cls:i%3,name:'Hero'+i})))
   ws.on('message',raw=>{
     const d=JSON.parse(raw)
     if(d.type==='welcome')ws.send(JSON.stringify({type:'realm',n:i%4}))
     if(d.type==='state'&&d.online===24&&d.me.realm===i%4&&d.players.length===6&&++ticks===40)resolve()
   })
 })))
})
