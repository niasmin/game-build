import pg from 'pg'
import {createHash} from 'node:crypto'
const tables=['accounts','characters','guilds','guild_members','events','listings','links','reports','bids','season']
export function snapshot(db){
 const data={}
 for(const table of tables)data[table]=db.prepare('select * from '+table+' order by rowid').all()
 for(const a of data.accounts)a.hash=Buffer.from(a.hash).toString('base64')
 return data
}
function restore({db,atomic},data){
 atomic(()=>{
   db.exec('DELETE FROM sessions')
   for(const t of [...tables].reverse())db.exec('DELETE FROM '+t)
   for(const t of tables){
     const cols=db.prepare('pragma table_info('+t+')').all().map(c=>c.name)
     const stmt=db.prepare('insert into '+t+' values ('+cols.map(()=>'?').join(',')+')')
     for(const row of data[t]||[])stmt.run(...cols.map(k=>k==='hash'?Buffer.from(row[k],'base64'):row[k]))
   }
 })
}
export async function cloud(store,url,seed=false){
 const u=new URL(url)
 u.search=''
 const local=['localhost','127.0.0.1'].includes(u.hostname)
 const client=new pg.Client({connectionString:u.href,ssl:local?false:{rejectUnauthorized:true},connectionTimeoutMillis:12000,query_timeout:15000})
 client.on('error',()=>{console.error('Database connection lost');process.exit(1)})
 await client.connect()
 const {rows}=await client.query('select revision,payload from aetherfall.world where id=1')
 let revision=rows[0]?.revision
 if(seed){
   if(rows.length)throw Error('Destination already initialized')
   const data=snapshot(store.db)
   if(!data.accounts.length&&!data.characters.length)throw Error('No source data')
   await client.query('insert into aetherfall.world(id,payload) values(1,$1)',[data])
   await client.end()
   return
 }
 if(!rows.length){
   if(process.env.ALLOW_NEW_WORLD!=='yes')throw Error('Import original world before starting')
   await client.query('insert into aetherfall.world(id,payload) values(1,$1)',[snapshot(store.db)])
   revision='0'
 }else restore(store,rows[0].payload)
 let prior='',pending=Promise.resolve()
 async function sync(){
   const data=JSON.stringify(snapshot(store.db))
   const hash=createHash('sha256').update(data).digest('hex')
   if(prior===hash)return
   const result=await client.query('update aetherfall.world set revision=revision+1,payload=$1,saved_at=now() where id=1 and revision=$2 returning revision',[data,revision])
   if(!result.rowCount)throw Error('Concurrent server detected')
   revision=result.rows[0].revision
   prior=hash
 }
 return {flush:()=>pending=pending.then(sync),close:()=>client.end()}
}
