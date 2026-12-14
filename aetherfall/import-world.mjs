import {storage} from './storage.mjs'
import {createSocial} from './public/social.js'
import {cloud} from './cloud.mjs'
import {existsSync} from 'node:fs'
const dir=process.argv[2]
if(!dir||!existsSync(dir+'/aetherfall.sqlite')||!process.env.SUPABASE_DB_URL)throw Error('Requires a backup directory and SUPABASE_DB_URL')
const store=storage(dir)
createSocial(store)
await cloud(store,process.env.SUPABASE_DB_URL,true)
store.db.close()
console.log('World imported')
