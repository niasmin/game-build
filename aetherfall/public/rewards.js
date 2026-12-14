// The Thai calendar day begins at 17:00 UTC. A season lasts 30 such days.
export function calendar(p,now,joining=false){
  const day=Math.floor((now+25200000)/86400000)
  const r=p.prog.journal??={stamp:0,book:[],mail:[],kills:0,afk:0}
  if(joining&&r.seen)r.afk=Math.min(48,r.afk+Math.max(0,Math.floor((now-r.seen)/600000)))
  if(joining||now-r.seen>=60000){r.seen=now;p.dirty=true}
  if(day<=r.day)return
  Object.assign(r,{day,today:0,login:false,quest:false,spin:false,goal:6+Math.floor(Math.random()*10)})
  const season=Math.floor(day/30)
  if(r.season!==season)Object.assign(r,{season,points:0,tier:0})
  p.dirty=true
}
export const prizes=[20,40,60,100,150,250]
export function collect(p,msg,notify){
 const r=p.prog.journal
 let gold=0
 switch(msg.key){
 case 'daily':
   if(r.login)return
   r.login=true;r.stamp=r.stamp%30+1;gold=15+r.stamp*5;r.points++
   if(!(r.stamp%5))p.prog.crystal+=2
   break
 case 'quest':
   if(r.quest||r.today<r.goal)return
   r.quest=true;gold=100;r.points+=3;p.prog.ore+=3;break
 case 'spin':
   if(r.spin)return
   r.spin=true;gold=prizes[Math.floor(Math.random()*prizes.length)];break
 case 'season':
   if(r.tier>=10||r.points<(r.tier+1)*5)return
   gold=100*++r.tier;p.prog.crystal+=2;break
 case 'afk':
   gold=r.afk*5;p.prog.herb+=r.afk;r.afk=0;break
 case 'mail':
   if(!r.mail.length)return
   gold=r.mail.reduce((sum,n)=>sum+n,0);r.mail=[];break
 case 'code':
   if(r.welcome||msg.code!=='STARLIGHT')return notify(p,'โค้ดไม่ถูกต้องหรือเคยใช้แล้ว')
   r.welcome=true;r.mail.push(250);notify(p,'รับของขวัญในกล่องจดหมาย');break
 default:return
 }
 p.dirty=true;p.gold+=gold
 if(gold)notify(p,'รับรางวัล +'+gold+' ทอง')
}
export function recordKill(p,m){
 const r=p.prog.journal
 r.today++;r.kills++
 if(!r.book.includes(m.kind)){r.book.push(m.kind);r.mail.push(m.boss?100:15)}
 if([10,100,500].includes(r.kills))r.mail.push(r.kills)
}
export function journal({content,me,send,art,ico},enemies){
 const r=me.prog.journal
 content.innerHTML='<div class="story">เริ่มวันใหม่เวลา 00:00 น. ไทย • ทอง '+me.gold+'</div>'
 const claim=(key,title,label,enabled=true)=>{
   const row=document.createElement('div');row.className='rewardRow'
   const b=document.createElement('button');b.className=enabled?'gold':'sub';b.disabled=!enabled;b.textContent=label
   b.onclick=()=>{b.disabled=true;send('reward',{key})}
   row.append(title,b);content.append(row)
 }
 claim('daily','ลงชื่อสะสม '+r.stamp+'/30 วัน',r.login?'รับแล้ว':'ลงชื่อวันนี้',!r.login)
 claim('quest','ปราบศัตรู '+r.today+'/'+r.goal,r.quest?'รับแล้ว':'รับ 100 ทอง',!r.quest&&r.today>=r.goal)
 claim('spin','เสี่ยงโชครายวัน 20–250 ทอง',r.spin?'ใช้สิทธิ์แล้ว':'สุ่มฟรี',!r.spin)
 claim('afk','ออฟไลน์ '+r.afk*10+' นาที • สูงสุด 8 ชม.','รับเสบียง',r.afk>0)
 claim('season','ฤดูกาล • ขั้น '+r.tier+'/10 • '+r.points+' แต้ม','รับขั้นถัดไป',r.tier<10&&r.points>=(r.tier+1)*5)
 claim('mail','จดหมายรางวัล '+r.mail.length+' ฉบับ','รับทั้งหมด',!!r.mail.length)
 const f=document.createElement('form')
 f.innerHTML='<input aria-label="โค้ดของขวัญ" placeholder="โค้ดของขวัญ" maxlength="24"><button class="sub">แลกโค้ด</button>'
 f.onsubmit=e=>{e.preventDefault();send('reward',{key:'code',code:f.elements[0].value.trim().toUpperCase()})}
 content.append(f)
 const h=document.createElement('h3');h.className='lined';h.textContent='สมุดอสูร '+r.book.length+'/'+enemies.length+' • ปราบแล้ว '+r.kills;content.append(h)
 for(const id of r.book)content.insertAdjacentHTML('beforeend',art('e'+id,'title="'+enemies[id].name+'"'))
 content.insertAdjacentHTML('beforeend','<p>สะสมแต้มจากการลงชื่อ 1 แต้ม และภารกิจ 3 แต้ม รับรางวัลทุก 5 แต้ม • ล่าอสูรชนิดใหม่หรือปราบครบ 10, 100 และ 500 ตัวเพื่อรับจดหมาย</p>')
}
