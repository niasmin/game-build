// Instantiated only by server.mjs. Offline play omits the social adapter.
export const offlineSocial = null;
const LIMIT = 10;
const GUILD_LIMIT = 24;
const tabs = ['network','auction','party','guild','market','arena','rank','admin'];
const clean = (s,n) => typeof s === 'string'
  ? [...s.normalize().replace(/[\p{Cc}\p{Cf}<>]/gu,'').trim()].slice(0,n).join('') : '';
const uid = p => ({id:p.id,name:p.name,cls:p.cls,lv:p.lv,zone:p.zone});
const canFight = p => !p.dead && !p.instance && p.zone < 10;
const accountPlayers = ctx => [...ctx.players.values()];
const members = (p,ctx) => accountPlayers(ctx).filter(q => p.party && q.party === p.party);

export function createSocial({db, atomic, readSave, writeSave} = {}) {
  if (!db) return offlineSocial;
  db.exec(`
    CREATE TABLE IF NOT EXISTS guilds(
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL COLLATE NOCASE,
      owner TEXT NOT NULL, wins INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS guild_members(
      file TEXT PRIMARY KEY REFERENCES characters(file),
      gid INTEGER NOT NULL REFERENCES guilds(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS byGuild ON guild_members(gid);
    CREATE TABLE IF NOT EXISTS listings(
      id INTEGER PRIMARY KEY AUTOINCREMENT, seller TEXT NOT NULL REFERENCES characters(file),
      item TEXT NOT NULL, price INTEGER NOT NULL CHECK (price BETWEEN 1 AND 999999)
    );
    CREATE INDEX IF NOT EXISTS bySeller ON listings(seller);
    CREATE TABLE IF NOT EXISTS events(
      name TEXT PRIMARY KEY, expires INTEGER NOT NULL
    );
  `);
  const get = (sql,...args) => db.prepare(sql).get(...args);
  const all = (sql,...args) => db.prepare(sql).all(...args);
  const run = (sql,...args) => db.prepare(sql).run(...args);
  db.exec(`
    CREATE TABLE IF NOT EXISTS links(kind TEXT,a TEXT,b TEXT,PRIMARY KEY(kind,a,b));
    CREATE TABLE IF NOT EXISTS reports(author TEXT,target TEXT,reason TEXT,stamp INTEGER);
    CREATE TABLE IF NOT EXISTS bids(id INTEGER PRIMARY KEY AUTOINCREMENT,seller TEXT,item TEXT,price INTEGER,buyer TEXT,until INTEGER);
    CREATE TABLE IF NOT EXISTS season(file TEXT,epoch INTEGER,wins INTEGER,PRIMARY KEY(file,epoch));
  `)
  const season=()=>Math.floor((Date.now()+25200000)/2592000000)
  const linked=(kind,file)=>all('SELECT CASE WHEN a=? THEN b ELSE a END AS file FROM links WHERE kind=? AND (a=? OR b=?)',file,kind,file,file).map(r=>r.file)
  function community(p,msg,ctx){
    const q=ctx.players.get(msg.id),now=Date.now(),say=t=>tell(p,ctx,t)
    if(p.nextContact>now)return
    p.nextContact=now+350
    if(msg.action==='auction'){
      if(!canFight(p))return
      const item=p.bag.find(i=>i.id===msg.item)
      if(!item||get('SELECT count(*) AS n FROM bids WHERE seller=?',p.file).n>=10)return
      const bag=p.bag.filter(i=>i!==item)
      atomic(()=>{
        writeSave(p.file,{...ctx.persistent(p),bag})
        run('INSERT INTO bids(seller,item,price,until) VALUES(?,?,?,?)',p.file,JSON.stringify(item),item.price,now+300000)
      })
      p.bag=bag
    }else if(msg.action==='bid'||msg.action==='claim'){
      if(!canFight(p)||!Number.isSafeInteger(msg.id))return
      const row=get('SELECT * FROM bids WHERE id=?',msg.id)
      if(!row)return
      const bidding=msg.action==='bid'
      const amount=row.price+10
      if(bidding&&(row.until<=now||row.buyer===p.file||row.seller===p.file||msg.amount!==amount||p.gold<amount))return say('ราคาเปลี่ยนหรือทองไม่พอ')
      if(!bidding&&(row.until>now||(row.buyer||row.seller)!==p.file||p.bag.length>=24))return say('ยังรับของไม่ได้')
      const pay=bidding?row.buyer:row.buyer&&row.seller
      const recipient=pay&&accountPlayers(ctx).find(a=>a.file===pay)
      const next=ctx.persistent(p)
      if(bidding)next.gold-=amount
      else next.bag=[...p.bag,JSON.parse(row.item)]
      atomic(()=>{
        if(pay){
          const other=recipient?ctx.persistent(recipient):readSave(pay)
          writeSave(pay,{...other,gold:other.gold+row.price})
        }
        writeSave(p.file,next)
        if(bidding)run('UPDATE bids SET price=?,buyer=? WHERE id=?',amount,p.file,row.id)
        else run('DELETE FROM bids WHERE id=?',row.id)
      })
      if(recipient)recipient.gold+=row.price
      p.gold=next.gold;p.bag=next.bag
    }else if(msg.action==='agree'){
      const req=p.request,from=ctx.players.get(req?.from)
      if(!from||req.key!==msg.key||req.until<now)return
      p.request=null
      if(req.kind==='trade'){
        const item=from.bag.find(a=>a.id===req.item)
        if(!item||!canFight(p)||!canFight(from)||p.gold<req.price||p.bag.length>=24)return say('ไม่สามารถแลกเปลี่ยนได้')
        const a={...ctx.persistent(p),gold:p.gold-req.price,bag:[...p.bag,item]}
        const b={...ctx.persistent(from),gold:from.gold+req.price,bag:from.bag.filter(i=>i!==item)}
        atomic(()=>{writeSave(p.file,a);writeSave(from.file,b)})
        p.gold=a.gold;p.bag=a.bag;from.gold=b.gold;from.bag=b.bag
      }else{
        if(req.kind==='marry'&&(linked('marry',p.file).length||linked('marry',from.file).length))return say('มีคู่แล้ว')
        run('INSERT OR IGNORE INTO links VALUES(?,?,?)',req.kind,...[p.file,from.file].sort())
      }
      tell(from,ctx,p.name+' ตอบรับแล้ว')
    }else if(msg.action==='declineReq')p.request=null
    else if(msg.action==='unlink'){
      if(['friend','marry'].includes(msg.kind))run('DELETE FROM links WHERE kind=? AND (a=? OR b=?) AND rowid=?',msg.kind,p.file,p.file,Number(msg.link))
    }else{
      if(!q||p===q)return
      const text=clean(msg.text,100)
      if(msg.action==='report'&&text){
        if((p.reportAt||0)>now)return
        p.reportAt=now+60000
        run('INSERT INTO reports VALUES(?,?,?,?)',p.file,q.file,text,now);say('ส่งรายงานแล้ว')
      }else if(msg.action==='whisper'&&text){
        for(const a of [p,q])a.events.push({type:'chat',id:p.id,name:'[ส่วนตัว] '+p.name+' → '+q.name,text})
        tell(q,ctx,'ข้อความส่วนตัวจาก '+p.name+' • เปิดแชต')
      }else if(['friend','marry','trade'].includes(msg.action)){
        if(q.request?.until>now)return say('มีคำขอค้างอยู่')
        const i=p.bag.find(v=>v.id===msg.item)
        if(msg.action==='trade'&&(!i||!Number.isSafeInteger(msg.price)||msg.price<0||msg.price>999999))return
        q.request={key:ctx.randomUUID(),from:p.id,name:p.name,kind:msg.action,until:now+45000,item:i?.id,label:i?.name,price:msg.price}
        tell(q,ctx,p.name+' ส่งคำขอ • เปิดสังคม');say('ส่งคำขอแล้ว')
      }
    }
    version++
  }
  const guildFor = file => get('SELECT id,name,owner,wins FROM guilds JOIN guild_members ON gid=id WHERE file=?',file);
  const queue = new Set();
  let warAt = 0, lastTick = 0, version = 0;
  let expiry = get("SELECT expires FROM events WHERE name='exp'")?.expires || 0;
  // A five-minute double EXP window at the start of each UTC hour.
  function boostEnd() {
    const now = Date.now();
    const hourly = now - now % 3600000 + 300000;
    return Math.max(expiry, hourly) > now ? Math.max(expiry, hourly) : 0;
  }
  function setGuild(p) {
    const g = guildFor(p.file);
    p.guild = g ? String(g.id) : null;
    p.guildName = g?.name || '';
    p.guildOwner = g?.owner === p.file;
  }
  function join(p) {
    p.party = p.invite = p.queue = null;
    p.partyLeader = false;
    p.comm = {tab:'',page:0,sort:'lv',text:'',until:0};
    setGuild(p);
    version++;
  }
  function tell(p,ctx,text) {
    p.comm.text = text;
    p.comm.until = Date.now() + 5000;
    ctx.notify(p,text);
  }
  function detach(p,ctx) {
    if (!p.party) return;
    const rest = members(p,ctx).filter(q => q !== p);
    for (const q of rest) {
      if (rest.length === 1) { q.party = null; q.partyLeader = false; }
      else if (p.partyLeader) q.partyLeader = q === rest[0];
      tell(q,ctx,p.name + ' ออกจากปาร์ตี้');
    }
    p.party = null;
    p.partyLeader = false;
    version++;
  }
  function dequeue(p) {
    queue.delete(p);
    p.queue = null;
  }
  function leave(p,ctx) {
    dequeue(p);
    detach(p,ctx);
    for (const q of ctx.players.values()) {
      if (q.invite?.id === p.id) q.invite = null;
    }
    version++;
  }
  function party(p,msg,ctx) {
    const reply = text => tell(p,ctx,text);
    if (p.instance) return reply('กรุณาออกจากสนามก่อนเปลี่ยนปาร์ตี้');
    if (msg.action === 'partyLeave') return detach(p,ctx);
    if (msg.action === 'decline') { p.invite = null; return; }
    const accepting = msg.action === 'accept';
    const host = accepting ? ctx.players.get(p.invite?.id) : p;
    const guest = accepting ? p : ctx.players.get(msg.id);
    if (!host || !guest || guest === host || host.instance || guest.instance ||
      (accepting && (p.invite.until < Date.now() || p.invite.id !== msg.id)))
      return reply('ไม่พบผู้เล่นหรือคำเชิญหมดอายุ');
    if (guest.party) return reply('มีปาร์ตี้แล้ว');
    if (host.party && !host.partyLeader) return reply('หัวหน้าปาร์ตี้เท่านั้นที่ส่งคำเชิญได้');
    const group = members(host,ctx);
    if (group.length >= 4) return reply('ปาร์ตี้เต็มแล้ว');
    if (!accepting) {
      if (p.inviteAt > Date.now()) return reply('รอสักครู่ก่อนเชิญอีกครั้ง');
      p.inviteAt = Date.now() + 1500;
      guest.invite = {id:p.id,name:p.name,until:Date.now()+60000};
      tell(guest,ctx,p.name + ' เชิญคุณเข้าปาร์ตี้ เปิดเมนูปาร์ตี้เพื่อตอบรับ');
      return reply('ส่งคำเชิญให้ ' + guest.name + ' แล้ว');
    }
    host.party ||= host.id;
    host.partyLeader = true;
    guest.party = host.party;
    guest.invite = null;
    for (const q of members(host,ctx)) tell(q,ctx,guest.name + ' เข้าร่วมปาร์ตี้แล้ว');
    version++;
  }
  function guild(p,msg,ctx) {
    const reply = text => tell(p,ctx,text);
    if (p.instance || p.queue) return reply('ออกจากคิวและสนามก่อนเปลี่ยนกิลด์');
    if (msg.action === 'guildLeave') {
      if (!p.guild) return;
      const id = p.guild;
      atomic(() => {
        run('DELETE FROM guild_members WHERE file=?',p.file);
        if (p.guildOwner) {
          const next = get('SELECT file FROM guild_members WHERE gid=? ORDER BY rowid LIMIT 1',id);
          if (next) run('UPDATE guilds SET owner=? WHERE id=?',next.file,id);
          else run('DELETE FROM guilds WHERE id=?',id);
        }
      });
      for (const q of ctx.players.values()) if (q.guild === id) setGuild(q);
      reply('ออกจากกิลด์แล้ว');
    } else {
      if (p.guild) return reply('คุณมีกิลด์อยู่แล้ว');
      if (msg.action === 'guildCreate') {
        const name = clean(msg.name,20);
        if (name.length < 2) return reply('ชื่อกิลด์ต้องยาว 2–20 ตัวอักษร');
        if (get('SELECT id FROM guilds WHERE name=?',name)) return reply('ชื่อกิลด์นี้มีผู้ใช้แล้ว');
        atomic(() => {
          const id = run('INSERT INTO guilds(name,owner) VALUES(?,?)',name,p.file).lastInsertRowid;
          run('INSERT INTO guild_members VALUES(?,?)',p.file,id);
        });
      } else {
        if (!Number.isSafeInteger(msg.id) || !get('SELECT id FROM guilds WHERE id=?',msg.id))
          return reply('ไม่พบกิลด์');
        if (get('SELECT count(*) AS n FROM guild_members WHERE gid=?',msg.id).n >= GUILD_LIMIT)
          return reply('กิลด์เต็มแล้ว');
        run('INSERT INTO guild_members VALUES(?,?)',p.file,msg.id);
      }
      setGuild(p);
      reply('ยินดีต้อนรับสู่กิลด์ ' + p.guildName);
    }
    version++;
  }
  function market(p,msg,ctx) {
    const reply = text => tell(p,ctx,text);
    if (p.instance || p.dead) return reply('กลับสู่แผนที่หลักก่อนใช้ตลาด');
    // Escrow and both saves commit in one transaction. Update live inventories
    // only after COMMIT so a storage failure cannot mint or destroy an item.
    const profile = ctx.persistent(p);
    if (msg.action === 'list') {
      const item = p.bag.find(i => i.id === msg.id);
      if (!item) return reply('ไม่พบอุปกรณ์ในกระเป๋า');
      if (!Number.isInteger(msg.price) || msg.price < 1 || msg.price > 999999)
        return reply('ตั้งราคาขาย 1–999,999 ทอง');
      if (get('SELECT count(*) AS n FROM listings WHERE seller=?',p.file).n >= LIMIT)
        return reply('ลงขายได้สูงสุด 10 ชิ้น');
      const bag = p.bag.filter(i => i !== item);
      atomic(() => {
        run('INSERT INTO listings(seller,item,price) VALUES(?,?,?)',p.file,JSON.stringify(item),msg.price);
        writeSave(p.file,{...profile,bag});
      });
      p.bag = bag;
      reply('ลงขาย ' + item.name + ' แล้ว');
    } else {
      if (!Number.isSafeInteger(msg.id)) return;
      const row = get('SELECT * FROM listings WHERE id=?',msg.id);
      if (!row) return reply('สินค้านี้ออกจากตลาดแล้ว');
      const own = row.seller === p.file;
      if ((msg.action === 'cancel') !== own) return reply('ไม่สามารถทำรายการได้');
      if (p.bag.length >= 24) return reply('กระเป๋าเต็ม');
      if (!own && p.gold < row.price) return reply('ทองไม่เพียงพอ');
      const item = JSON.parse(row.item);
      const seller = accountPlayers(ctx).find(q => q.file === row.seller);
      const bag = [...p.bag,item];
      const gold = p.gold - (own ? 0 : row.price);
      atomic(() => {
        run('DELETE FROM listings WHERE id=?',msg.id);
        if (!own) {
          const data = seller ? ctx.persistent(seller) : readSave(row.seller);
          writeSave(row.seller,{...data,gold:data.gold+row.price});
        }
        writeSave(p.file,{...profile,bag,gold});
      });
      if (seller && !own) {
        seller.gold += row.price;
        tell(seller,ctx,'ขาย ' + item.name + ' ได้ ' + row.price + ' ทอง');
      }
      p.bag = bag;
      p.gold = gold;
      reply((own ? 'นำกลับเข้ากระเป๋า ' : 'ซื้อสำเร็จ ') + item.name);
    }
    version++;
  }
  function matchmaking(ctx) {
    const duel = [], guilds = new Map();
    for (const p of queue) {
      if (!canFight(p)) { dequeue(p); continue; }
      if (p.queue === 'pvp') duel.push(p);
      else if (p.guild) {
        if (!guilds.has(p.guild)) guilds.set(p.guild,[]);
        guilds.get(p.guild).push(p);
      } else dequeue(p);
    }
    function match(a,b,war) {
      for (const p of [...a,...b]) dequeue(p);
      if (!ctx.startMatch(a,b,war)) for (const p of [...a,...b]) tell(p,ctx,'เริ่มการแข่งขันไม่ได้ กรุณาเข้าคิวใหม่');
      version++;
    }
    if (duel.length >= 2) match(duel.slice(0,1),duel.slice(1,2),false);
    if (guilds.size < 2) warAt = 0;
    else if (!warAt) warAt = Date.now() + 12000;
    else if (Date.now() >= warAt) {
      const [a,b] = guilds.values();
      const size = Math.min(4,a.length,b.length);
      match(a.slice(0,size),b.slice(0,size),true);
      warAt = 0;
    }
  }
  let cityName=''
  function finishMatch(winners,losers,war,ctx) {
    for(const p of winners)run('INSERT INTO season VALUES(?,?,1) ON CONFLICT(file,epoch) DO UPDATE SET wins=wins+1',p.file,season())
    if(war&&winners[0]?.guild)run("INSERT OR REPLACE INTO events VALUES('city',?)",Number(winners[0].guild))
    if (war && winners[0]?.guild)
      run('UPDATE guilds SET wins=wins+1 WHERE id=?',winners[0].guild);
    version++;
  }
  function admin(p,msg,ctx) {
    if (!p.socket.admin) return tell(p,ctx,'เฉพาะผู้ดูแลระบบเท่านั้น');
    if (msg.action === 'announce') {
      const text = clean(msg.text,120);
      if (text) ctx.broadcast(null,{type:'notice',text:'ประกาศ • ' + text});
    }
    if (msg.action === 'bonus') {
      const until = Date.now() + 900000;
      run("INSERT OR REPLACE INTO events VALUES('exp',?)",until);
      expiry = until;
      ctx.broadcast(null,{type:'notice',text:'กิจกรรม EXP ×2 เริ่มแล้ว เป็นเวลา 15 นาที'});
    }
    if (msg.action === 'world') {
      if (Number.isInteger(msg.zone) && msg.zone >= 0 && msg.zone < 9)
        tell(p,ctx,ctx.spawnWorld(msg.zone) ? 'เรียกเวิลด์บอสแล้ว' : 'เวิลด์บอสปรากฏอยู่แล้ว');
    }
    if (msg.action === 'kick') {
      const target = ctx.players.get(msg.id);
      if (!target || target.socket.admin) return;
      target.socket.close(4001,'Moderator disconnect');
    }
  }
  function order(p,msg,ctx) {
    if (msg.type !== 'social') return false;
    const c = p.comm;
    try {
      switch (msg.action) {
        case 'auction':case 'bid':case 'claim':case 'friend':case 'marry':case 'trade':case 'whisper':case 'report':case 'agree':case 'unlink':case 'declineReq':
          community(p,msg,ctx);break;
        case 'watch':
          if (!tabs.includes(msg.tab) || (msg.tab === 'admin' && !p.socket.admin)) break;
          c.tab = msg.tab; c.shop=ctx.players.get(msg.shop)?.file;
          c.page = Number.isSafeInteger(msg.page) && msg.page > 0 && msg.page < 100000 ? msg.page : 0;
          c.sort = ['lv','power','bosses','mine'].includes(msg.sort) ? msg.sort : 'lv';
          c.time = 0;
          c.watch = Date.now() + 60000;
          break;
        case 'invite': case 'accept': case 'decline': case 'partyLeave': party(p,msg,ctx); break;
        case 'guildCreate': case 'guildJoin': case 'guildLeave': guild(p,msg,ctx); break;
        case 'list': case 'purchase': case 'cancel': market(p,msg,ctx); break;
        case 'queue':
          if (!canFight(p)) { tell(p,ctx,'กลับสู่แผนที่หลักก่อนลงสนาม'); break; }
          if (msg.mode === 'war' && !p.guild) { tell(p,ctx,'ต้องมีกิลด์ก่อนเข้าสงคราม'); break; }
          if (['war','pvp'].includes(msg.mode)) {
            p.queue = msg.mode;
            queue.add(p);
            matchmaking(ctx);
          }
          break;
        case 'unqueue': dequeue(p); break;
        case 'announce': case 'world': case 'bonus': case 'kick': admin(p,msg,ctx); break;
      }
    } catch (err) {
      console.error('Social operation failed:', err.code);
      tell(p,ctx,'ทำรายการไม่สำเร็จ กรุณาลองใหม่');
    }
    return true;
  }
  function page(p,ctx) {
    const c = p.comm;
    const now = Date.now();
    if (!c.tab || now > c.watch) return null;
    if (c.time > now && c.version === version) return c.data;
    c.version = version;
    c.time = now + 1600;
    const tab = c.tab, sort = c.sort;
    let rows = [], total = 0;
    if (tab === 'party' || tab === 'admin') {
      const online = accountPlayers(ctx).filter(q => q !== p &&
        (tab === 'admin' ? !q.socket.admin : !q.party && !q.instance));
      total = online.length;
      c.page = Math.min(c.page, Math.max(0,Math.ceil(total / LIMIT)-1));
      rows = online.slice(c.page*LIMIT,(c.page+1)*LIMIT).map(uid);
    }
    if (tab === 'guild') {
      if (p.guild) {
        rows = all(`SELECT name,cls,lv,file FROM guild_members JOIN characters USING(file) WHERE gid=?
          ORDER BY lv DESC`, p.guild).map(({name,cls,lv,file}) => ({
            name,cls,lv,online:accountPlayers(ctx).some(q => q.file === file),
            owner:guildFor(file)?.owner === file
          }));
      } else {
        total = get('SELECT COUNT(*) AS n FROM guilds').n;
        rows = all(`SELECT id,name,wins,COUNT(*) AS size FROM guilds JOIN guild_members ON gid=id
          GROUP BY id ORDER BY wins DESC,id DESC LIMIT ? OFFSET ?`,LIMIT,c.page*LIMIT);
      }
    }
    if (tab === 'market') {
      const mine = sort === 'mine';
      const filter = mine||c.shop ? 'WHERE seller=?' : '';
      const args = mine ? [p.file] : c.shop?[c.shop]:[];
      total = get('SELECT COUNT(*) AS n FROM listings ' + filter,...args).n;
      c.page = Math.min(c.page, Math.max(0,Math.ceil(total / LIMIT)-1));
      rows = all(`SELECT id,item,price,name,seller FROM listings JOIN characters ON file=seller
        ${filter} ORDER BY id DESC LIMIT ? OFFSET ?`,...args,LIMIT,c.page*LIMIT)
        .map(({id,item,price,name,seller}) => ({id,item:JSON.parse(item),price,name,own:seller===p.file}));
    }
    if (tab === 'rank') {
      const key = ['lv','power','bosses'].includes(sort) ? sort : 'lv';
      total = Math.min(100,get('SELECT COUNT(*) AS n FROM characters').n);
      rows = all(`SELECT name,cls,lv,power,bosses,file=? AS mine FROM characters
        ORDER BY ${key} DESC,lv DESC,power DESC,file LIMIT ? OFFSET ?`,p.file,LIMIT,Math.min(c.page,9)*LIMIT);
    }
    if (tab === 'arena') {
      rows = [...queue].map(q => ({...uid(q),mode:q.queue,guild:q.guildName})).slice(0,24);
    }
    c.details=[]
    if(tab==='network'){
      const people=accountPlayers(ctx).filter(q=>q!==p)
      total=people.length
      rows=people.slice(c.page*LIMIT,c.page*LIMIT+LIMIT).map(q=>({...uid(q),realm:q.realm}))
      c.details=all('SELECT l.rowid AS link,kind,name FROM links l JOIN characters ON file=CASE WHEN a=? THEN b ELSE a END WHERE a=? OR b=?',p.file,p.file,p.file)
    }
    if(tab==='auction'){
      total=get('SELECT COUNT(*) AS n FROM bids').n
      rows=all('SELECT * FROM bids ORDER BY id DESC LIMIT ? OFFSET ?',LIMIT,c.page*LIMIT).map(r=>({id:r.id,name:JSON.parse(r.item).name,price:r.price,own:r.seller===p.file,highest:r.buyer===p.file,won:(r.buyer||r.seller)===p.file,left:Math.max(0,Math.ceil((r.until-now)/1000))}))
    }
    if(tab==='arena')c.details=all('SELECT name,wins FROM season JOIN characters USING(file) WHERE epoch=? ORDER BY wins DESC LIMIT 10',season())
    if(tab==='admin'&&p.socket.admin)c.details=all('SELECT name,reason,stamp FROM reports JOIN characters ON file=target ORDER BY stamp DESC LIMIT 15')
    c.data = {details:c.details,tab,sort,page:c.page,pages:Math.ceil(total/LIMIT),rows};
    return c.data;
  }
  function snapshot(p,ctx) {
    const now = Date.now();
    const invite = p.invite?.until > now ? p.invite : null;
    return {
      request:p.request?.until>now?p.request:null,city:cityName,admin:!!p.socket.admin,
      party:p.party ? members(p,ctx).map(q => ({...uid(q),leader:q.partyLeader})) : [],
      guild:p.guild ? {id:p.guild,name:p.guildName,owner:p.guildOwner} : null,
      invite,queue:p.queue,warAt:p.queue === 'war' ? warAt : 0,
      xpRate:boostEnd() ? 2 : 1,boostEnd:boostEnd(),
      feedback:p.comm.until > now ? p.comm.text : '',page:page(p,ctx),
    };
  }
  function tick(ctx) {
    if (Date.now() < lastTick + 400) return;
    lastTick = Date.now();
    const city=get("SELECT guilds.name,guilds.id FROM guilds JOIN events ON guilds.id=events.expires WHERE events.name='city'")
    cityName=city?.name||''
    for(const p of ctx.players.values())p.cityBuff=!!city&&String(city.id)===p.guild
    if (queue.size) matchmaking(ctx);
    else warAt = 0;
  }
  return {join,leave,order,tick,snapshot,finishMatch,get xpRate() { return boostEnd() ? 2 : 1; }};
}
