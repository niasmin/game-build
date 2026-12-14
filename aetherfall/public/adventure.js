import {paths,talents,furniture,badges,titles as titlesFor} from './chronicle.js'
let selectedShop=null
const realmName=n=>['อรุณา','ราตรี'][Math.floor(n/2)]+' • CH '+(1+n%2)
import {modes,styles,unlock,towerKind} from './ascension.js'
import {bonusText,tiers} from './equipment.js'
import {journal} from './rewards.js'
import {zones,classes,enemies} from './data.js'
import {jobs,souls,recipes,materials,gems} from './progression.js'
export const titles={news:['star','ข่าวสารและโลก'],paths:['swords','อาชีพขั้น 3'],home:['store','บ้านและฟาร์ม'],season:['trophy','เทศกาลและการ์ด'],network:['users','สังคม'],auction:['coins','ประมูล'],summit:['star','เส้นทางดารา'],wardrobe:['brush','ห้องแต่งตัว'],journal:['star','รางวัลและสมุดอสูร'],account:['user-round','บัญชีผู้เล่น'],look:['brush','ปรับแต่งตัวละคร'],menu:['layout-grid','เมนูนักผจญภัย'],npc:['store','นครหลวงอรุณา'],tree:['network','ผังสกิล'],forge:['hammer','โรงตีเหล็ก'],pets:['paw-print','สัตว์เลี้ยง'],souls:['orbit','วิญญาณดารา'],party:['users','ปาร์ตี้'],guild:['castle','กิลด์'],market:['store','ตลาดกลาง'],rank:['trophy','อันดับ'],arena:['swords','สนามประลอง'],admin:['crown','ผู้ดูแล']}
export const mapKey=i=>i===10?'dungeon':i===11?'arena':'map'+i
export const activity=({me:m})=>m.dungeon?(m.dungeon.cleared?'พิชิตแล้ว • ออก':(m.dungeon.floor?'ชั้น '+m.dungeon.floor:m.dungeon.mode?'ระลอก '+m.dungeon.wave+'/'+m.dungeon.total:'ดันเจี้ยน')+' • '+Math.ceil(m.dungeon.left)+' วิ'):m.arena?'ทีม '+m.team+' • '+Math.ceil(m.arena.left)+' วิ':m.social?.xpRate===2?'EXP ×2':''
export function uiKey({me:m,panel:p}){if(!m)return "";return JSON.stringify([m.lv,m.gold,m.prog,m.bag,m.gear,m.job,m.pet,m.zone,m.realm,m.worlds,m.social])}
export function renderUI(a){
 const {content:c,panel:p,me:m,ico,esc,art,send,$,open,offline}=a
 const g=m?.prog,s=m?.social
 const btn=(name,fn,style='sub')=>{let b=document.createElement('button');b.className=style;b.innerHTML=name;b.onclick=fn;return b}
 const add=(...args)=>c.append(btn(...args))
 const line=text=>{let b=document.createElement('p');b.textContent=text;c.append(b)}
 const link=(id,label)=>add(ico(titles[id]?.[0]||'compass')+(label||titles[id][1]),()=>open(id))
 const dev=(action,k=0,slot)=>()=>send('develop',{a:action,k,slot})
 const soc=(action,data={})=>()=>send('social',{action,...data})
 c.innerHTML=''
 const book=g?.book
 const use=(a,k,more={})=>()=>send('book',{a,k,...more})
 if(p==='paths'){
   line('ขั้นที่ 3 • ต้องมีอาชีพขั้นสูงและ Lv.60 • เปลี่ยนได้ฟรีนอกสนาม')
   paths.forEach(([name,en,desc],k)=>{
     const row=document.createElement('section');row.className='starCard'
     row.innerHTML=art('s'+Math.floor(k/2)+(k%2+2))+'<div><b>'+name+'</b><br>'+en+' • '+desc+'</div>'
     const b=btn(book.path===k?'ใช้อยู่':'เลือก',use('path',k),book.path===k?'gold':'sub')
     b.disabled=m.lv<60||m.job<0;row.append(b);c.append(row)
   })
   line('R • ท่าไม้ตาย 20 MP ทุก 18 วิ　Shift • หลบทุก 4 วิ')
   line('แต้มอิสระ '+Math.max(0,Math.floor(m.lv/3)-book.tal.reduce((a,b)=>a+b))+' • ได้ 1 แต้มทุก 3 เลเวล')
   talents.forEach((t,k)=>add(t+' '+book.tal[k]+'/12 ＋',use('talent',k)))
   add('คืนแต้ม 50 ทอง',use('reset'));link('tree');return
 }
 if(p==='home'){
   const shown=book.home.filter(k=>!book.hidden?.includes(k))
   c.innerHTML='<div class="cabin">'+shown.map(k=>'<span class="decor'+k+'">'+['🏮','🪴','🫖','🟫'][k]+'</span>').join('')+'</div>'
   line('บ้านในนครอรุณา • '+m.gold+' ทอง')
   furniture.forEach((t,k)=>add(t+(book.home.includes(k)?shown.includes(k)?' • เก็บ':' • วาง':' • 30 ทอง'),use('decor',k,{toggle:book.home.includes(k)})))
   line('ปลา '+book.fish+' • ผัก '+book.crop+' • ยา '+m.potions+' • อาหารสัตว์ '+g.food)
   add('ตกปลา • ทุก 30 วิ',use('fish'))
   add(book.seed?'เก็บผัก • '+new Date(book.seed).toLocaleTimeString('th-TH'):'ปลูกผัก 5 ทอง • 1 นาที',use(book.seed?'harvest':'sow'))
   add('ต้มปลาใส่ผัก • ยา 3 + อาหารสัตว์ 1',use('cook'),'gold')
   line('เก็บแร่และไม้จากจุดทรัพยากรบนแผนที่');link('forge');link('pets');return
 }
 if(p==='season'){
   const j=g.journal
   const month=new Date(j.day*86400000).getUTCMonth()
   c.innerHTML='<div class="summitHero"><b>เทศกาล'+['เหมันต์','บุปผา','สุริยัน','จันทรา'][Math.floor(month/3)]+'</b><br>ปราบอสูร '+j.today+'/3 • 150 ทอง และ 3 ผลึกดาว</div>'
   if(book.fest!==j.day)add('รับรางวัลเทศกาล',use('fest'),'gold')
   link('journal','Battle Pass • ขั้น '+j.tier+'/10 และจดหมาย')
   line('ฉายา • ล่า 100 ตัว / ผ่านชั้น 10 / จุติ 1 ครั้ง')
   badges.forEach((t,k)=>{if(titlesFor(m)[k])add(t,use('title',k),book.title===k?'gold':'sub')})
   line('การ์ดอสูร '+j.book.length+'/'+enemies.length+' • รอยแยกที่พิชิต '+book.runs)
   for(const n of j.book)c.insertAdjacentHTML('beforeend','<figure class="card10">'+art('e'+n)+'<figcaption>'+enemies[n].name+'</figcaption></figure>')
   return
 }
 if(p==='news'){
   c.innerHTML='<div class="summitHero"><b>Aetherfall • 10.1 Beta</b><br>ศึกสองนคร</div>'
   line('ใหม่ • ผจญภัยรอยแยกสุ่ม 5 ห้อง เลือกสายขั้น 3 และตกแต่งบ้าน')
   line('เดินชิดขอบซ้ายหรือขวาเพื่อข้ามแผนที่ที่ปลดล็อก หลังหยุดต่อสู้ 3 วินาที')
   line('เวิลด์บอสเกิดทุก 5 นาที • ต่อไป '+new Date((Math.floor(Date.now()/300000)+1)*300000).toLocaleTimeString('th-TH'))
   if('Notification' in window)add('แจ้งเตือนบอสขณะเปิดเกม',async()=>{if(await Notification.requestPermission()==='granted'){localStorage.aetherBoss='yes';a.notify('เปิดแจ้งเตือนแล้ว')}})
   add('ปิดแจ้งเตือน',()=>{localStorage.removeItem('aetherBoss');a.notify('ปิดแล้ว')})
   if(location.protocol!=='file:')c.insertAdjacentHTML('beforeend','<a href="./news.html" target="_blank" rel="noopener" style="color:#ffdc90">เว็บไซต์และข่าวเกม ↗</a>')
   if(offline)line('เล่นคนเดียว • บันทึกในเบราว์เซอร์นี้')
   else {
     line('ออนไลน์ '+a.state.online+' คน • ผู้ครองนคร '+(s.city||'ยังไม่มี')+' • กิลด์ผู้ชนะได้ทองเพิ่ม 10%')
     for(let n=0;n<4;n++)add(realmName(n),()=>send('realm',{n}),m.realm===n?'gold':'sub')
   }
   link('summit');return
 }
 if(p==='summit'){
   const s=g.star
   c.innerHTML='<div class="summitHero"><b>เส้นทางดารา</b><br>ชั้น '+s.floor+' / 100　•　จุติ '+s.rebirth+' / 5<progress max="100" value="'+s.floor+'"></progress></div>'
   link('wardrobe','สัตว์ขี่ • ปีก • แฟชั่น • ออร่า')
   if(m.dungeon||m.arena){link('map','กลับสู่โลกหลัก');return}
   for(const [mode,spec] of Object.entries(modes)){
     const solo=mode==='tower'
     const card=document.createElement('section')
     card.className='starCard'
     const desc=mode==='rift'?'เดี่ยว • 5 ห้องสุ่มและพร • เว้น 5 ช่อง':solo?'เดี่ยว • บอสทุก 10 ชั้น • เว้น 1 ช่อง':mode==='legend'?'2 ระลอก • เว้น 3 ช่อง':'3 ระลอก • เว้น 4 ช่อง'
     card.innerHTML=art(solo?'e'+towerKind(Math.min(100,s.floor+1)):mode==='raid'?'e29':'e27')+'<div><b>'+spec.name+'</b><br>'+desc+'<br>'+spec.time+' วิ • '+(solo?'ชั้นที่ 10, 20 … 100':'บอสสุดท้าย')+' ดรอปตำนานขึ้นไป</div>'
     const locked=m.lv<spec.min
     const done=solo&&s.floor>=100
     const b=btn(done?'ครบแล้ว':locked?'Lv. '+spec.min:solo?'ชั้น '+(s.floor+1):'เข้าเล่น',()=>send('challenge',{mode}),'gold')
     b.disabled=locked||done;card.append(b);c.append(card)
   }
   line((offline?'โหมดเดี่ยว':'วิหารและเรด • เดี่ยวหรือหัวหน้าปาร์ตี้พาทีมเข้า')+' • ผ่านวิหาร '+s.legend+' • เรด '+s.raid)
   line('เวิลด์บอสที่ยังอยู่ • มุมซ้ายบนของแผนที่ • ปราบแล้ว '+s.world+' ครั้ง')
   for(const z of m.worlds){
     const b=btn(ico('map-pin')+zones[z].name+' Lv.'+zones[z].lv,()=>{send('travel',{zone:z});a.close()})
     b.disabled=m.lv<zones[z].lv;c.append(b)
   }
   if(!m.worlds.length)line('บอสถูกปราบแล้ว รอรอบถัดไปทุก 5 นาที')
   line('จุติเมื่อ Lv.100 • เพิ่มโจมตี 40 ป้องกัน 15 และ HP 300 ถาวรต่อรอบ')
   line('กลับเลเวล 1 เริ่มเควสต์ใหม่ เก็บอุปกรณ์ อาชีพ แต้มที่ลงแล้ว และชั้นหอคอยไว้')
   const b=btn(s.rebirth>=5?'จุติครบแล้ว':'จุติใหม่',()=>{
     b.disabled=true
     add('ยืนยันรีเซ็ตเลเวลและเควสต์',()=>{send('rebirth',{confirm:s.rebirth});a.close()},'gold')
     add('ยกเลิก',a.refresh)
     c.scrollTop=c.scrollHeight
   })
   b.disabled=m.lv!==100||s.rebirth>=5;c.append(b)
   return
 }
 if(p==='wardrobe'){
   const s=g.star
   c.innerHTML='<canvas width="360" height="300"></canvas>'
   a.drawPortrait(c.querySelector('canvas'),{cls:m.cls,look:m.look,job:m.job,style:s,gearView:m.gear})
   line('ผ่านหอคอยเพื่อปลดล็อก • สัตว์ขี่เพิ่มความเร็ว 35% นอก PvP')
   for(const [key,opts] of Object.entries(styles)){
     const row=document.createElement('section')
     row.innerHTML='<b>'+opts[0]+'</b> '
     opts.forEach((name,n)=>{
       const f=n?unlock[key][n-1]:0
       const b=btn((n?name:'ถอด')+(s.floor<f?' • ชั้น '+f:''),()=>send('style',{key,n}),s[key]===n?'gold':'sub')
       b.disabled=s.floor<f;row.append(b)
     })
     c.append(row)
   }
   return
 }
 if(p==='journal')return journal(a,enemies)
 if(p==='account'){
 if(a.account.username){line(a.account.username);add('ออกจากระบบ',()=>a.auth('logout',{}));return}
 c.innerHTML='<form id="authForm"><input autocomplete="username" placeholder="ชื่อบัญชี 3–24 ตัว" required minlength="3" maxlength="24"><input type="password" placeholder="รหัสผ่านอย่างน้อย 8 ตัว" minlength="8" required autocomplete="current-password"><button type="submit" class="gold">เข้าสู่ระบบ</button><button type="submit" class="sub" value="r">สมัครสมาชิก</button></form>'
 $('#authForm').onsubmit=e=>{e.preventDefault();a.auth(e.submitter.value?'register':'login',{username:e.target[0].value,password:e.target[1].value})}
 line('บัญชีและตัวละครแบบผู้เยี่ยมชมใช้เซฟแยกกัน')
 }else if(p==='look'){
 let look={...a.look}
 function draw(){
 c.innerHTML='<canvas width="360" height="300"></canvas>'
 a.drawPortrait($('dialog canvas'),{cls:a.cls,look,job:m?.job??-1,gearView:m?.gear})
 for(let [key,opts] of Object.entries({sex:['ชาย','หญิง'],hair:['เดิม','มวยเดี่ยว','มวยคู่'],color:['เดิม','II','III','IV','V','VI'],face:['เดิม','ตราแดง','ดาวฟ้า']})){
 let row=document.createElement('div');c.append(row)
 opts.forEach((o,k)=>row.append(btn(o,()=>{look[key]=k;draw()},look[key]===k?'gold':'sub')))
 }
 add('บันทึก',()=>a.applyLook(look),'gold')
 }draw()
 }else if(p==='menu'){
 selectedShop=null
 c.innerHTML='<div class="story">'+esc(m.name)+' • '+(jobs[m.job]?.name||classes[m.cls].name)+'　Lv. '+m.lv+'　พลัง '+m.power+'</div>'
 for(let id of ['news','summit','paths','home','season','wardrobe','journal','tree','forge','pets','souls','look',...(offline?[]:['network','auction','party','guild','market','rank','arena']),...(s?.admin?['admin']:[])])link(id)
 link('map','เดินทาง');link('help','วิธีเล่น');link('settings','ตั้งค่า')
 }else if(p==='map'){
 link('summit','หอคอย • วิหาร • เรด • จุติ')
 let w=Math.floor(Date.now()/300000)
 line('เวิลด์บอส • '+zones[w%9].name+'　หายาก • '+zones[(w+3)%9].name+'　เปลี่ยนทุก 5 นาที')
 let cards=document.createElement('div');cards.className='zoneCards';c.append(cards)
 for(let i of [9,10,...offline?[]:[11],0,1,2,3,4,5,6,7,8]){
 let z=zones[i],locked=m.lv<z.lv
 let b=btn(art(mapKey(i))+'<div><span>'+ico(locked?'lock':'map-pin')+' Lv.'+z.lv+'</span><b>'+z.name+'</b><small>'+(i===10?'1–4 คน':i===9?'ร้านค้าและกิลด์':i===11?'PvP':enemies[i*3+2].name)+'</small></div>',()=>{if(i===11)return open('arena');send(i===10?'dungeon':'travel',{zone:i});a.close()},'')
 b.dataset.zone=i;b.disabled=locked;cards.append(b)
 }
 }else if(p==='npc'){
 let id=a.activeNPC
 if(id==='inn')add('พักฟื้น HP และ MP ฟรี',()=>{send('rest');a.close()},'gold')
 else if(offline&&['guild','market','auction'].includes(id))line('ใช้บริการนี้ได้ในโหมดออนไลน์')
 else link(({smith:'forge',trader:'bag',market:'market',guild:'guild'})[id]||id,'ใช้บริการ')
 }else if(p==='tree'){
 line('แต้มคงเหลือ '+(m.lv-g.r.reduce((x,y)=>x+y))+' • เพิ่มพลัง 6% ลดคูลดาวน์ 2.5% ต่อขั้น')
 classes[m.cls].skills.forEach((v,k)=>add(v.name+' '+g.r[k]+'/15 ＋',dev('rank',k)))
 line('เลือกสายถาวรเมื่อ Lv.30')
 jobs.slice(m.cls*3,m.cls*3+3).forEach((j,k)=>{if(m.job<0||m.job===m.cls*3+k)add(art('s3'+(m.cls*3+k))+' '+j.name+' • '+j.skill.desc,dev('job',k),m.job>=0?'gold':'sub')})
 }else if(p==='forge'){
 line(['wood','ore','herb','crystal'].map(k=>materials[k]+' '+g[k]).join(' • ')+' • '+m.gold+' ทอง')
 recipes.forEach((r,i)=>add((materials[r.key]||'ยา')+' ×'+r.qty+' • '+Object.entries(r.cost).map(([k,v])=>materials[k]+v).join(' '),dev('craft',i)))
 line('ตีบวกอุปกรณ์ที่สวมอยู่ ใช้แร่ 1 ต่อครั้ง • ฝังอัญมณีแทนเม็ดเดิม')
 line('ย้ายค่าตีบวกฟรีไปยังของช่องเดียวกันในกระเป๋าที่ไม่มีค่าบวก อัญมณีอยู่กับชิ้นเดิม')
 for(const [slot,v] of Object.entries(m.gear))if(v){
   line(tiers[v.rarity]+' • '+v.name+' +'+(v.plus||0))
   const action=(a,target)=>()=>send('develop',{a,k:0,slot,source:v.id,target})
   if(v.rarity>=4){
     line('โบนัสสุ่ม • '+bonusText(v))
     add('สุ่มโบนัสใหม่ • 100 ทอง + 1 ผลึก',action('reroll'))
   }
   if((v.plus||0)<15)add('ตีบวก '+20*((v.plus||0)+1)+' ทอง',dev('plus',0,slot))
   gems.forEach((gem,k)=>add(gem.name+' '+(g[gem.key]||0),dev('gem',k,slot)))
   if(v.plus>0)m.bag.forEach((t,n)=>{
     if(t.slot===slot&&!t.plus)add('ย้าย +'+v.plus+' → #'+(n+1)+' '+tiers[t.rarity]+' '+esc(t.name),action('transfer',t.id))
   })
 }
 }else if(p==='pets'){
 add(g.armed?'พร้อมจับตัวถัดไปเมื่อปราบได้ ยกเว้นบอส':'วางบ่วงดาว ×'+g.trap,dev('trap'))
 for(let [k,v] of Object.entries(g.pets))add(art('e'+k)+enemies[k].name+' Lv.'+v,dev('pet',+k),m.pet==k?'gold':'sub')
 if(m.pet>=0)add(book.pet[m.pet]?'วิวัฒนาการแล้ว • พลัง +75%':'วิวัฒนาการ • Lv.10 และ 5 ผลึกดาว',use('evolve'))
 add('ให้อาหาร ×'+g.food,dev('feed'));link('forge')
 }else if(p==='souls'){
 line('ปราบบอสเพื่อสะสม • ติดตั้งได้ 3 ช่อง')
 souls.forEach((v,k)=>add((g.owned.includes(k)?'':ico('lock'))+v,dev('soul',k),g.active.includes(k)?'gold':'sub'))
 }else if(s){
 let page=s.page?.tab===p?s.page:null
 if(!page)soc('watch',{tab:p,shop:p==='market'?selectedShop:null})()
 const ask=(label,action,key)=>add(label,()=>{let v=prompt(label);if(v)soc(action,{[key]:v})()})
 if(s.feedback)line(s.feedback)
  if(p==='network'){
   if(s.request){
     const q=s.request
     line(q.name+' • '+({trade:'เสนอ '+q.label+' ราคา '+q.price+' ทอง',marry:'ขอแต่งงาน',friend:'ขอเป็นเพื่อน'})[q.kind])
     add('ตอบรับ',soc('agree',{key:q.key}),'gold');add('ปฏิเสธ',soc('declineReq'))
   }
   for(const row of page?.details||[])add((row.kind==='marry'?'คู่สมรส ':'เพื่อน ')+esc(row.name)+' ×',()=>{if(confirm('ยุติความสัมพันธ์?'))soc('unlink',row)()})
   line('ผู้เล่นออนไลน์ • ข้อความส่วนตัวอ่านที่แชต')
   for(const q of page?.rows||[]){
     line(q.name+' • '+realmName(q.realm))
     for(const [action,label] of Object.entries({friend:'เพิ่มเพื่อน',marry:'ขอแต่งงาน',whisper:'กระซิบ',trade:'เสนอของ',report:'รายงาน'})){
       add(label,()=>{
         const data={id:q.id}
         if(action==='trade'){
           if(!m.bag.length)return a.notify('กระเป๋าว่าง')
           const item=m.bag[Number(prompt(m.bag.map((v,i)=>(i+1)+' '+v.name+' +'+v.plus).join('\n')))-1]
           if(!item)return
           const price=prompt('ราคาทอง • ใส่ 0 เพื่อให้ฟรี')
           if(!price?.trim())return
           data.item=item.id;data.price=Number(price)
         }
         if(['whisper','report'].includes(action)){data.text=prompt(label);if(!data.text)return}
         soc(action,data)()
       })
     }
     add('ดูร้านค้า',()=>{selectedShop=q.id;open('market')})
   }
 }
 if(p==='auction'){
   line('ประมูล 5 นาที • เพิ่มครั้งละ 10 ทอง คืนทองทันทีเมื่อถูกแซง ผู้ขายรับทองเมื่อผู้ชนะรับของ')
   for(const i of m.bag)add('เปิดประมูล '+esc(i.name)+' • '+i.price,()=>{if(confirm('นำของออกประมูล?'))soc('auction',{item:i.id})()})
   for(const row of page?.rows||[]){
     line(row.name+' • '+row.price+' ทอง • '+row.left+' วิ'+(row.highest?' • คุณนำอยู่':''))
     if(row.left&&!row.highest&&!row.own)add('เสนอ '+(row.price+10),soc('bid',{id:row.id,amount:row.price+10}))
     if(!row.left&&row.won)add('รับของ',soc('claim',{id:row.id}),'gold')
   }
 }
 if(p==='admin'){c.insertAdjacentHTML('beforeend','<a style="color:#ffda97" href="./gm.html" target="_blank" rel="noopener">แดชบอร์ด GM ↗</a>');line('ออนไลน์ '+a.state.online+' คน • รายงานล่าสุด');for(const r of page?.details||[])line(r.name+' • '+r.reason)}
 if(p==='arena'){line('ฤดูกาล 30 วัน • แข่งขันข้ามโลก • ผู้ครองเมือง '+(s.city||'ยังไม่มี'));for(const r of page?.details||[])line(r.name+' • ชนะ '+r.wins)}
 if(p==='party'){
 if(s.invite)add('รับคำเชิญ '+esc(s.invite.name),soc('accept',{id:s.invite.id}),'gold')
 if(s.party.length){line(s.party.map(q=>q.name).join(' • '));add('ออกจากทีม',soc('partyLeave'))}else line('ชวนผู้เล่นที่ออนไลน์เข้าทีม')
 }
 if(p==='guild'){if(s.guild){line(s.guild.name);add('ออกจากกิลด์',soc('guildLeave'))}else ask('สร้างกิลด์','guildCreate','name')}
 if(p==='admin'){ask('ประกาศ','announce','text');add('EXP ×2',soc('bonus'));add('เรียกบอส',soc('world',{zone:m.zone}))}
 if(p==='arena'){for(let mode of ['pvp','war'])add(mode==='war'?'สงครามกิลด์':'PvP',soc('queue',{mode}));if(s.queue)add('ออกจากคิว',soc('unqueue'))}
 if(p==='rank')for(let [sort,label] of Object.entries({lv:'เลเวล',power:'พลัง',bosses:'บอส'}))add(label,soc('watch',{tab:p,sort}))
 if(p==='market'){if(selectedShop)add('ดูตลาดทั้งหมด',()=>{selectedShop=null;soc('watch',{tab:'market'})()});line('เลือกอุปกรณ์เพื่อตั้งขาย');for(let v of m.bag)add(esc(v.name),()=>soc('list',{id:v.id,price:+prompt('ราคา')})());line('ตลาด • '+m.gold+' ทอง')}
 for(let r of page?.rows||[]){
 let name=esc(r.name)
 if(['network','auction'].includes(p))continue
 if(p==='market')add((r.own?'ยกเลิก ':'ซื้อ ')+esc(r.item.name)+' +'+(r.item.plus||0)+' • '+r.price+' ทอง • '+name,soc(r.own?'cancel':'purchase',{id:r.id}))
 else if(p==='rank')line(name+' • '+r[page.sort])
 else if(p==='arena'||p==='guild'&&s.guild)line(name)
 else add(({guild:'เข้าร่วม ',party:'เชิญ ',admin:'นำออก '})[p]+name,soc(({guild:'guildJoin',party:'invite',admin:'kick'})[p],{id:r.id}))
 }
 if(page?.pages>1)for(let i=0;i<page.pages;i++)add(String(i+1),soc('watch',{tab:p,page:i,sort:page.sort,shop:p==='market'?selectedShop:null}))
 }
}
