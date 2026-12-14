import {Realm} from './realm.js'
import {slots,tiers,starCount} from './equipment.js'
import {controls} from './controls.js'
import {audio} from './audio.js'
import {classes, zones, enemies, quests} from './data.js'
import {icons} from './icons.js'
import {World,drawPortrait,atmosphere,townsfolk} from './world.js'
import * as progression from './progression.js'
import * as socialUI from './socialUI.js'
import * as progressUI from './progressUI.js'
import * as adventure from './adventure.js'
import {connect} from './transport.js'

const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const ico = n => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||''}</svg>`
const asset = key => window.assets?.[key] || 'art/'+key+'.webp'
const art = (key,extra='')=> `<img alt="" src="${asset(key)}" ${extra}>`
const setText = (el,txt) => { if(el.textContent!==String(txt)) el.textContent=txt }
const isOffline=!!window.assets
if('serviceWorker' in navigator&&location.protocol!=='file:'&&isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{})
let cycle=Math.floor(Date.now()/300000)
setInterval(()=>{
 const n=Math.floor(Date.now()/300000)
 if(n===cycle)return
 cycle=n
 if(localStorage.aetherBoss==='yes'&&window.Notification?.permission==='granted'){
   const body='เวิลด์บอส • '+zones[n%9].name
   if(navigator.serviceWorker?.controller)navigator.serviceWorker.ready.then(r=>r.showNotification('Aetherfall',{body}))
   else notify(body)
 }
},5000)
const modal=$('#modal'), content=$('#content'), tip=$('#tip'), field=$('#nickname')
const tokenKey='aetherfall'+(isOffline?'-local':'')
let cache={}
try { cache=JSON.parse(localStorage.getItem(tokenKey))||{} } catch {}
const settings={music:38,sfx:60,muted:false,chars:{},...cache}
const save=()=>{try{localStorage.setItem(tokenKey,JSON.stringify(settings))}catch{}}
settings.token??=Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join('')
save()
function volume(){
  $('#volume').innerHTML=ico(settings.muted?'volume-x':'volume-2')
  audio.volume(settings.muted?0:settings.music/100,settings.muted?0:settings.sfx/100)
  save()
}
volume()
document.addEventListener('pointerdown',()=>audio.start(),{once:true})
document.addEventListener('keydown',()=>audio.start(),{once:true})
$('#volume').onclick=()=>{settings.muted=!settings.muted;volume();audio.play('click')}
$$('[data-icon]').forEach(b=>b.innerHTML=ico(b.dataset.icon))
if(isOffline) $('#serverLabel').textContent='3D • เดี่ยว'
let cls=0,session=null,state=null,world=null,uid=null,target=null,connecting=false,panel=''
let account={},lookDraft={},activeNPC,backstack=[],noticeTimer,checking=false
const chars=()=>account.username?account.chars:settings.chars
const defaultLook=i=>({sex:i?1:0,hair:0,color:0,face:0})
const look=()=>state?.me.look||lookDraft[cls]||chars()[cls]?.look||defaultLook(cls)
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const foes=()=>[...state.enemies,...state.players.filter(p=>p.hostile&&!p.dead)]
const skillAt=k=>state?progression.progressSkill(state.me,k):classes[cls].skills[k]
const skillArt=k=>'s'+(k===5?'3'+state.me.job:cls+String(k))
const classIcon=['swords','bow-arrow','wand-sparkles']
const resonance=['ลดความเสียหายที่ได้รับ 50% นาน 5 วินาที','ฟื้น 25 MP และลดคูลดาวน์สกิล 3 วินาที','ฟื้นพลังชีวิต 25%']
const roles=[
 ['Swordsman','นักรบแนวหน้า เชี่ยวชาญการโจมตีระยะประชิดด้วยคมดาบอันทรงพลัง', [9,8,6]],
 ['Ranger','นักล่าแห่งพงไพร เคลื่อนที่ว่องไว ยิงธนูสกัดศัตรูจากระยะไกล', [8,5,10]],
 ['Mage','ผู้ใช้เวทแห่งดวงดาว โจมตีศัตรูเป็นวงกว้างและฟื้นพลังให้เพื่อนร่วมทีม', [10,4,7]]
]
$('#embers').innerHTML=Array.from({length:45},()=>{
  const size=Math.random()*3+1
  return `<i style="width:${size}px;height:${size}px;top:${Math.random()*95+10}%;left:${Math.random()*110}%;animation-duration:${5+Math.random()*7}s;animation-delay:-${Math.random()*12}s"></i>`
}).join('')
$('#portraits').innerHTML=classes.map(({name},i)=>`<button class="choice" aria-label="${name}" data-cls="${i}"><div class="choiceBody">${art('face'+i)}<div class="label">${name}<small>${roles[i][0].toUpperCase()}</small></div></div><i class="tick">${ico('check')}</i></button>`).join('')
function select(i){
  if(connecting) return
  cls=i
  const c=classes[i], saved=chars()[i]
  $$('.hero').forEach((img,j)=>img.classList.toggle('show',i===j))
  $$('.choice').forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
  $('#profile').innerHTML=`<h2>${ico(classIcon[i])}${c.name}</h2>
   <p>${roles[i][1]}</p><div class="divider"><i></i></div>
   <div class="stats">${['พลังโจมตี','พลังป้องกัน','ความคล่องตัว'].map((label,j)=>`<div class="stat">${ico(['sword','shield','wind'][j])}${label}<span class="segments">${Array.from({length:10},(_,k)=>`<i class="${k<roles[i][2][j]?'on':''}"></i>`).join('')}</span></div>`).join('')}</div>
   <h3 class="lined">สกิลอาชีพ</h3>
   <div class="previewSkills">${c.skills.slice(1).map((s,j)=>`<button class="orb" data-tip="${j+1}" aria-label="${s.name}">${art('s'+i+(j+1))}</button>`).join('')}</div>`
  field.value=saved?.name||''
  field.readOnly=!!saved
  $('#dice').hidden=!!saved
  $('#create .field span').innerHTML=ico(saved?'user-round':'feather')
  $('#enter span').textContent=saved?'เล่นต่อ  •  Lv. '+saved.lv:'เริ่มการผจญภัย'
}
select(settings.selected||0)
async function auth(action='session',input){
  if(isOffline||checking)return
  checking=true
  const submit=$('#authForm button[type=submit]')
  if(submit)submit.disabled=true
  try{
    const r=await fetch('/api/'+action,{cache:'no-store',signal:AbortSignal.timeout(9000),...(input?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)}:{})})
    const data=await r.json()
    if(!r.ok||data.error){notify(data.error||'เชื่อมต่อไม่ได้');return}
    const before=field.value
    account=data
    $('#account span').textContent=account.username||'เข้าสู่ระบบ'
    if(action!=='session'){
      closePanel();lookDraft={}
      notify(action==='logout'?'ออกจากระบบแล้ว':'ยินดีต้อนรับ '+account.username)
    }
    if(!state&&!connecting){select(cls);if(action==='session'&&!field.readOnly)field.value=before}
  }catch{if(action!=='session')notify('เชื่อมต่อกับเซิร์ฟเวอร์ไม่ได้ กรุณาลองอีกครั้ง')}
  finally{checking=false;if(submit)submit.disabled=false}
}
$('#account').hidden=isOffline
auth()
$$('.choice').forEach((b,i)=>b.onclick=()=>{audio.play('select');select(i)})
const names=['อคิรา','ราตรี','นภา','ไอริน','วายุ','อารัณย์','จันทรา','คีริน','สายฟ้า','เรเวน','ลูนา','สุริยา','คาเอล','เซน','อรุณ']
const randomName=()=>names[Math.floor(Math.random()*names.length)]+Math.floor(10+Math.random()*90)
$('#dice').onclick=()=>{field.value=randomName();audio.play('click')}
let tipButton
function hideTip(){tip.hidden=true;tipButton=null}
function skillInfo(n){
  const s=skillAt(n)
  if(!s)return '<b>ยาฟื้นพลัง</b><p>ฟื้น HP 50% และ MP 35%</p>'
  return `<b>${s.name}</b><p>${s.desc}</p><small>Lv. ${s.lv}　${s.mp} MP　คูลดาวน์ ${s.cd} วิ</small>`
}
function showTip(b){
  tipButton=b
  tip.innerHTML=skillInfo(+b.dataset.tip)
  tip.hidden=false
  const r=b.getBoundingClientRect()
  tip.style.left=Math.max(10, Math.min(innerWidth-tip.offsetWidth-10,r.left+r.width/2-tip.offsetWidth/2))+'px'
  tip.style.top=(r.top>tip.offsetHeight+15?r.top-tip.offsetHeight-12:r.bottom+12)+'px'
}
document.addEventListener('pointerover',e=>{
  const b=e.target.closest('button')
  if(e.pointerType!=='mouse'||!b||b.contains(e.relatedTarget))return
  if('tip' in b.dataset)showTip(b)
  if(!state)audio.play('hover')
})
document.addEventListener('pointerout',e=>{if(tipButton&&!tipButton.contains(e.relatedTarget))hideTip()})
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b?.matches('#profile [data-tip]')) hideTip()
  else showTip(b)
  if(b?.dataset.modal){audio.play('click');openPanel(b.dataset.modal)}
})
window.addEventListener('resize',hideTip)
function notify(txt){
  if(modal.open){
    const n=$('#panelNotice')
    n.hidden=false
    n.textContent=txt
    clearTimeout(noticeTimer)
    noticeTimer=setTimeout(()=>n.hidden=true,3200)
    return
  }
  let item=document.createElement('div')
  item.textContent=txt
  const list=$('#toasts')
  list.append(item)
  if(list.children.length>4)list.firstChild.remove()
  setTimeout(()=>item.remove(),3100)
}
function closePanel(){
  modal.close();panel='';hideTip();backstack=[];$('#panelNotice').hidden=true
}
modal.addEventListener('cancel',e=>{e.preventDefault();closePanel()})
modal.onclick=e=>{if(e.target===modal)closePanel()}
$('#close').onclick=closePanel
const external=name=>['tree','forge','souls','pets'].includes(name)?progressUI:['market','guild','party','rank','arena','admin'].includes(name)?socialUI:adventure
function api(){
  return {content,panel,state,me:state?.me,send,open:openPanel,close:closePanel,notify,asset,art,ico,$,$$,esc,target,offline:isOffline,
    refresh:()=>fillPanel(panel),account,auth,cls,look:look(),drawPortrait,activeNPC,
    applyLook:value=>{
      lookDraft[cls]=value
      if(state)send('look',{look:value})
      closePanel()
      notify('บันทึกรูปลักษณ์แล้ว')
    }}
}
$('#back').onclick=()=>openPanel(backstack.pop()||'menu',true)
function openPanel(name,returning=false){
  if(!name||connecting)return
  if(!state&&!['account','look','settings','help'].includes(name))return
  if(!returning&&panel&&panel!==name)backstack.push(panel)
  $('#back').hidden=!backstack.length
  $('#panelNotice').hidden=true
  stopInput()
  hideTip()
  panel=name
  const [icon,title]={...adventure.titles,
    settings:['settings','ตั้งค่า'],help:['circle-help','วิธีเล่น'],map:['map','แผนที่โลก'],bag:['backpack','กระเป๋าและอุปกรณ์'],skills:['book-open','สกิลอาชีพ'],quest:['scroll-text','ภารกิจดาราร่วง'],chat:['message-circle','แชตโลก']
  }[name]
  $('.panelHead h2').innerHTML=ico(icon)+title
  modal.className=name
  content.innerHTML=''
  if(name==='settings'){
    content.innerHTML=`<div class="options">
     ${['music','sfx'].map((k,i)=>`<label>${ico(i?'volume-2':'music')}${i?'เสียงเอฟเฟกต์':'เพลงประกอบ'}<input type="range" value="${settings[k]}" data-volume="${k}" min="0" max="100"><output>${settings[k]}%</output></label>`).join('')}
     <button class="sub" id="graphics"></button>
     <button class="sub" id="mute"></button>
     ${document.fullscreenEnabled?`<button class="sub" id="full">${ico('maximize')}${document.fullscreenElement?'ออกจากโหมดเต็มจอ':'เล่นเต็มจอ'}</button>`:''}
     ${state?`<button class="sub" data-modal="help">${ico('circle-help')}วิธีเล่น</button><button class="gold" id="leave">${ico('log-out')}กลับไปเลือกอาชีพ</button>`:''}
     <small>บันทึกอัตโนมัติแยกตามอาชีพ • ${esc(account.username)||(isOffline?'ออฟไลน์':'ผู้เล่นทั่วไป')}</small></div>`
    const graphics=$('#graphics')
    const modes=['auto','high','low']
    function refreshMode(){
      graphics.textContent='คุณภาพ 3D • '+({auto:'อัตโนมัติ',high:'สูง',low:'ประหยัดพลังงาน'})[localStorage.getItem('af.graphics')||'auto']
    }
    refreshMode()
    graphics.onclick=()=>{
      const prev=localStorage.getItem('af.graphics')||'auto'
      localStorage.setItem('af.graphics',modes[(modes.indexOf(prev)+1)%3])
      refreshMode()
      notify('ใช้เมื่อเข้าเล่นครั้งถัดไป')
    }
    const updateMute=()=>$('#mute').innerHTML=ico(settings.muted?'volume-2':'volume-x')+(settings.muted?'เปิดเสียงทั้งหมด':'ปิดเสียงทั้งหมด')
    updateMute()
    $('#mute').onclick=()=>{$('#volume').click();updateMute()}
    $$('[data-volume]').forEach(s=>{
      s.oninput=()=>{settings[s.dataset.volume]=+s.value;settings.muted=false;volume();updateMute();s.nextElementSibling.value=s.value+'%'}
      s.onchange=()=>audio.play('click')
    })
    if($('#full'))$('#full').onclick=async()=>{
      try{await(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen());closePanel()}catch{notify('เบราว์เซอร์ไม่รองรับการเล่นเต็มจอ')}
    }
    if($('#leave'))$('#leave').onclick=()=>leave()
  }else if(name==='help'){
    content.innerHTML=`<div class="story">ดวงดาวแตกสลายเหนืออรุณา รวบรวมวิญญาณดาราจากเหล่าผู้พิทักษ์และตามหาต้นกำเนิดคำสาปในอเวจีแห่งดวงดาว</div>
    <div class="guide">${[
      ['หลบและท่าไม้ตาย','Shift หลบ • R ท่าไม้ตายอาชีพขั้น 3'],['เคลื่อนที่','แตะพื้น • จอยซ้าย • WASD / ลูกศร'],
      ['กล้อง','ลากเพื่อหมุนกล้อง 360° • เลื่อนล้อเมาส์หรือกด + และ −'],
      ['ปลุกพลัง','โจมตีสะสมดาวจนเต็มแล้วกด X หรือแตะแถบดาว เพิ่มพลังโจมตีและลดคูลดาวน์ 30 วินาที'],
      ['โจมตี','แตะศัตรูเพื่อโจมตีต่อเนื่อง หรือกด Space ค้าง'],
      ['ใช้สกิล','แตะไอคอนหรือกด 1 – 4 • ดูรายละเอียดที่ K'],
      ['ฟื้นพลัง','กด Q ใช้ยา • ซื้อเพิ่มในกระเป๋า B'],
      ['ภารกิจ','แตะแถบภารกิจหรือกด J เพื่อไปหาเป้าหมายและรับรางวัล'],
      ['ประสานดารา','เมื่อถึง Lv. 2 ลองใช้ 3 สกิลต่างกันภายใน 10 วินาที เพื่อเสริมพลังให้ตัวเองและเพื่อนใกล้ตัว'],
      ['เดินทาง','กด M ไปนครหลวงหรือพื้นที่ล่าทั้ง 9 แห่ง'],
      ['เมนู','กด Tab หรือแตะปุ่มเมนูเพื่อดูระบบทั้งหมด'],
      ['พัฒนา','กด T เพื่ออัปสกิลและเลือกอาชีพขั้นสูงที่ Lv. 30 • ใช้ท่าประจำสายด้วย E'],
      ['เก็บของ','แตะแหล่งแร่ ไม้ หรือสมุนไพรเพื่อเก็บวัตถุดิบ กด F เพื่อคราฟต์และตีบวก'],
      ['คู่หู','กด P เพื่อจับและเลี้ยงมอนสเตอร์ • กด O จัดวิญญาณดาราจากบอส'],
      ...isOffline?[]:[['เล่นด้วยกัน','กด Tab → ปาร์ตี้ ชวนเพื่อนได้สูงสุด 3 คน'],['แชตโลก','กด Enter เพื่อคุยกับผู้เล่นบนเซิร์ฟเวอร์']]
    ].map(([a,b])=>`<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
    <p>เก็บเลเวลได้ถึง 100 • หลบวงโจมตีสีแดงของบอส สวมอุปกรณ์ที่ดรอปจากศัตรูเพื่อเพิ่มพลัง${isOffline?'':' และช่วยกันสู้เพื่อรับรางวัลร่วมกัน'}</p>
    <button class="gold" id="got">เข้าใจแล้ว</button>`
    $('#got').onclick=closePanel
  }else fillPanel(name)
  if(!modal.open)modal.showModal()
  content.scrollTop=0
  if(name==='chat')focusChat()
}

const canvas=$('#world'),hud=$('#hud')
let raf,joinTimeout,auto=false,held=false,attackTime=0,vectorTime=0,unread=false,chatHistory=[],lastPanelKey
const keys=new Set()
let joy=null
function zoom(step){
 settings.zoom=Math.min(1.6,Math.max(.8,(settings.zoom||1)+step))
 if(world)world.zoomFactor=settings.zoom
 save()
}
canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?.1:-.1)}
function send(type,data={}){session?.send({type,...data})}
$('#create').onsubmit=e=>{
  e.preventDefault()
  if(connecting||state)return
  field.value=field.value.trim()||randomName()
  field.blur()
  connecting=true
  $('#enter').disabled=true
  $('#enter span').textContent='กำลังเข้าสู่โลก...'
  audio.play('join')
  joinTimeout=setTimeout(()=>leave('เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่'),16000)
  session=connect(receive,code=>leave(code===4001?'ตัวละครนี้กำลังเล่นอยู่อีกหน้าต่าง':'การเชื่อมต่อขาดหาย กดเล่นต่อเพื่อกลับเข้าเกม'))
}
function leave(message){
  closePanel()
  stopInput()
  clearTimeout(joinTimeout)
  cancelAnimationFrame(raf)
  session?.close()
  world?.dispose?.()
  session=world=state=target=uid=null
  connecting=false
  chatHistory=[]
  hud.innerHTML=''
  $('#toasts').replaceChildren()
  $('#game').hidden=true
  $('#menu').hidden=false
  $('#enter').disabled=false
  audio.scene(-1)
  select(cls)
  if(message)notify(message)
}
function receive(msg){
  if(msg.type==='hello')send('join',{token:settings.token,cls,name:field.value,look:look(),account:!!account.username})
  if(msg.type==='welcome')uid=msg.id
  if(msg.type==='error')return leave(msg.text)
  if(msg.type!=='state')return
  const previous=state?.me, me=msg.me
  state=msg
  if(!previous){
    clearTimeout(joinTimeout)
    connecting=false
    closePanel()
    $('#menu').hidden=true
    $('#game').hidden=false
    const graphicsMode=new URLSearchParams(location.search).get('quality')||localStorage.getItem('af.graphics')
    if(canvas.getContext('webgl2',{antialias:graphicsMode==='high',powerPreference:'high-performance'})){
      world=new Realm(canvas,atmosphere,townsfolk,enemies,zones)
      notify('ลากเพื่อหมุนกล้อง • แตะพื้นเพื่อเดิน')
    }else{
      world=new World(canvas)
      notify('อุปกรณ์นี้ไม่รองรับ WebGL 2 • เปิดโหมด 2D')
    }
    buildHUD()
    raf=requestAnimationFrame(frame)
  }
  if(previous&&previous.job!==me.job)buildHUD()
  if(previous?.lv!==me.lv||previous?.job!==me.job||JSON.stringify(previous?.look)!==JSON.stringify(me.look)){
    settings.selected=cls
    chars()[cls]={name:me.name,lv:me.lv,job:me.job,look:me.look}
    if(me.look)lookDraft[cls]=me.look
    save()
  }
  if(previous?.zone!==me.zone||previous?.realm!==me.realm){
    stopInput()
    target=null
    audio.scene(me.zone)
    if(me.zone===11||me.zone===10)closePanel()
    $('#mapButton img').src=asset(adventure.mapKey(me.zone))
    $('#zone').textContent=zones[me.zone].name
    if(previous)notify('เดินทางถึง '+zones[me.zone].name)
  }
  if(me.dead&&!previous?.dead){
    audio.play('death');stopInput();closePanel();target=null
  }
  if(target&&!foes().some(m=>m.id===target)){target=null;auto=false}
  if(previous&&me.potions<previous.potions)audio.play('potion')
  if(previous&&me.bag.length>previous.bag.length){
    unread=panel!=='bag'
    audio.play('loot')
  }
  world.update(msg,uid)
  for(const e of msg.events){
    if(e.type==='notice')notify(e.text)
    if(e.type==='chat')addChat(e)
    if(e.type==='stars'&&Math.hypot(me.x-e.x,me.y-e.y)<=340){
      audio.play('loot')
      notify('ประสานดารา • '+resonance[e.cls])
    }
    if(e.type==='level'&&e.id===uid){audio.play('level');notify('เลเวลเพิ่มขึ้น • Lv. '+me.lv)}
    if(e.type==='hit'&&e.value>0)audio.play(e.id===uid?'hurt':'impact')
    if(e.type==='cast'){
      if(e.id===uid)audio.play('cast'+cls+e.slot)
      else if(e.slot===1&&msg.enemies.some(m=>m.id===e.id))audio.play('boss')
    }
  }
  refreshHUD()
  if(panel&&!['chat','settings','help','look','npc'].includes(panel)&&panelKey()!==lastPanelKey)fillPanel(panel)
}
function frame(t){
  if(!state)return
  if(!panel&&!state.me.dead){
    if((held||auto)&&t-attackTime>140)attack(0)
    if((joy||keys.size)&&t-vectorTime>420)move()
  }
  world.draw(t,target)
  raf=requestAnimationFrame(frame)
}
function attack(slot){
  if(!state||state.me.dead||panel)return
  attackTime=performance.now()
  if(slot===6)return send('potion')
  if(slot===5&&state.me.job<0)return notify('เปลี่ยนอาชีพที่เลเวล 30 เพื่อเปิดสกิลนี้')
  if(!target&&slot!==3){
    const {x,y}=state.me
    const d=m=>Math.hypot(x-m.x,y-m.y)
    target=foes().sort((a,b)=>d(a)-d(b))[0]?.id||null
  }
  send('cast',{slot,target})
}
function directional(negative,positive){return Number(positive.some(k=>keys.has(k)))-Number(negative.some(k=>keys.has(k)))}
function move(){
  vectorTime=performance.now()
  auto=false
  const vector=joy||{dx:directional(['KeyA','ArrowLeft'],['KeyD','ArrowRight']),dy:directional(['KeyW','ArrowUp'],['KeyS','ArrowDown'])}
  send('move',world?.relative?world.relative(vector):vector)
}
function stopInput(){
  auto=held=false
  if(joy||keys.size){joy=null;keys.clear();move()}
}
window.addEventListener('blur',stopInput)
const dirKeys=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyA','KeyW','KeyS','KeyD']
const shortcuts={Tab:'menu',KeyT:'tree',KeyF:'forge',KeyP:'pets',KeyO:'souls',KeyB:'bag',KeyK:'skills',KeyJ:'quest',KeyM:'map',KeyH:'help',Enter:'chat'}
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||e.target.matches('input'))return
  const k=e.code
  if(modal.open){
    if(!e.repeat&&shortcuts[k]===panel){e.preventDefault();closePanel()}
    return
  }
  if(!state){
    if(k==='ArrowLeft'||k==='ArrowRight'){audio.play('select');select((cls+(k==='ArrowRight'?1:2))%3)}
    return
  }
  if(e.repeat){e.preventDefault();return}
  if(dirKeys.includes(k)){keys.add(k);move()}
  else if(k==='Space'){held=true;attack(0)}
  else if(/^Digit[1-4]$/.test(k))attack(+k.slice(-1))
  else if(k==='KeyQ')attack(6)
  else if(k==='ShiftLeft'||k==='ShiftRight')send('book',{a:'roll'})
  else if(k==='KeyR')send('book',{a:'ultimate'})
  else if(k==='KeyX')send('awaken')
  else if(k==='KeyE')attack(5)
  else if(k==='Escape'){if(target){target=null;stopInput();move()}else openPanel('settings')}
  else if(shortcuts[k]&&!(isOffline&&k==='Enter'))openPanel(shortcuts[k])
  else return
  e.preventDefault()
})
window.addEventListener('keyup',e=>{
  if(keys.delete(e.code))move()
  if(e.code==='Space')held=false
})
canvas.oncontextmenu=e=>e.preventDefault()
let drag
canvas.onpointerdown=e=>{
  if(drag||!state)return
  drag={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false}
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove=e=>{
  if(!world?.turn||drag?.id!==e.pointerId)return
  const x=e.clientX-drag.x,y=e.clientY-drag.y
  if(!drag.moved&&Math.hypot(x,y)<5)return
  drag.moved=true;drag.x=e.clientX;drag.y=e.clientY
  world.turn(x,y)
  if((keys.size||joy)&&performance.now()-vectorTime>65)move()
}
canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null}
canvas.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  const tap=!drag.moved;drag=null
  if(!tap)return
  if(!state||state.me.dead)return
  const {x,y,id,npc,node,zone}=world.pick(e.clientX,e.clientY)
  if(zone!=null){send('travel',{zone});return}
  if(!Number.isFinite(x)&&!id&&!npc&&!node)return
  if(npc!=null){activeNPC=npc;openPanel('npc');return}
  if(node!=null){auto=false;target=null;send('gather',{id:node});world.marker(x,y);return}
  target=id
  auto=!!id
  if(id)attack(0)
  else{send('move',{x,y});world.marker(x,y)}
}
const shortcutButton=(name,icon,label,key)=>`<button data-modal="${name}" aria-label="${label}" title="${label} (${key})" class="round">${ico(icon)}</button>`
function buildHUD(){
  unread=false
  hud.innerHTML=`<button id="player" data-modal="bag">
    <div class="avatar">${art('face'+cls)}<b id="lv"></b></div>
    <div class="vitals"><b id="playerName"></b>
    ${['hp','mp','xp'].map(k=>`<div class="bar ${k}"><div></div><span></span></div>`).join('')}</div></button>
    <button id="tracker" data-modal="quest">${ico('scroll-text')}<div><b></b><span></span></div>${ico('chevron-right')}</button>
    <div id="tools">${shortcutButton('bag','backpack','กระเป๋า','B')}${shortcutButton('skills','book-open','สกิล','K')}${shortcutButton('map','map','แผนที่','M')}${shortcutButton('settings','settings','ตั้งค่า','Esc')}</div>
    <button id="mapButton" data-modal="map" aria-label="แผนที่โลก"><img alt=""><canvas width="300" height="200" id="radar"></canvas><span id="zone"></span></button>
    <button id="hub" data-modal="menu">${ico('layout-grid')}<span>เมนู</span></button>
    <button id="partyAlert" data-modal="party" hidden>${ico('users')}คำเชิญ</button>
    <button id="areaInfo" data-modal="map"></button>
    <button id="activity" hidden data-modal="map"></button>
    <div id="target" hidden><b></b><div class="bar hp"><div></div><span></span></div></div>
    <div id="bottomLeft">
      ${isOffline?shortcutButton('help','circle-help','วิธีเล่น','H'):`<button class="sub" data-modal="chat" id="chatButton">${ico('message-circle')}<span>แชตโลก</span><i class="liveDot"></i><b></b></button>`}
    </div>
    <div id="actions">${[6,1,2,3,4,...(state.me.job>=0?[5]:[]),0].map(k=>`<button class="orb act${k}" data-tip="${k}" aria-label="${skillAt(k)?.name||'ยาฟื้นพลัง'}">${k===0?ico(classIcon[cls]):k===6?ico('flask-round'):art(skillArt(k))}<div class="cd"></div><small></small><kbd>${['Space',1,2,3,4,'E','Q'][k]}</kbd></button>`).join('')}</div>
    <div id="death" hidden><h2>พ่ายแพ้</h2><p></p><button class="gold">ฟื้นคืนชีพ</button></div>`
  $('#actions').insertAdjacentHTML('afterbegin',`<button id="stars" data-modal="skills" hidden>${ico('sparkles')} ประสานดารา <span></span></button>`)
  world.zoomFactor=settings.zoom||1
  controls({hud,move:(dx,dy)=>{if(!joy||joy.dx!==dx||joy.dy!==dy){joy={dx,dy};move()}},release:()=>{joy=null;move()},zoom,awaken:()=>send('awaken')})
  $('#lens').insertAdjacentHTML('afterbegin','<button id="roll10" title="Shift">หลบ</button><button id="ult10" title="R">ท่าไม้ตาย</button>')
  for(const [id,a] of [['roll10','roll'],['ult10','ultimate']])$('#'+id).onclick=()=>send('book',{a})
  $('#playerName').textContent=state.me.name
  $('#actions').classList.toggle('advanced',state.me.job>=0)
  $('#death button').hidden=state.me.zone===11
  $('#death button').onclick=()=>send('revive')
  $$('#actions .orb').forEach(b=>{
    const slot=+b.dataset.tip
    b.onpointerdown=e=>{
      if(slot===0)held=true
      attack(slot)
    }
    b.onclick=e=>{if(!e.detail)attack(slot)}
  })
}
window.addEventListener('pointerup',e=>{if(!e.target.closest('#stick'))held=false})
window.addEventListener('pointercancel',()=>held=false)
function bar(el,n,max,prefix=''){
  el.firstChild.style.width=(max?100*n/max:100)+'%'
  setText(el.lastChild,max?prefix+n+' / '+max:'MAX')
}
function refreshHUD(){
  const me=state.me,q=quests[me.quest],ready=q&&me.progress>=q.count
  const awaken=$('#awaken')
  awaken.style.setProperty('--fill',me.charge+'%')
  awaken.classList.toggle('ready',me.charge===100)
  setText(awaken,me.awake>0?'ร่างเทพ '+Math.ceil(me.awake)+' วิ':me.charge===100?'ปลุกพลัง ✦ X':'✦ '+me.charge+'%')
  setText($('#lv'),'Lv. '+me.lv)
  bar($('.vitals .hp'),me.hp,me.maxHp)
  bar($('.mp'),me.mp,me.maxMp)
  bar($('.xp'),me.xp,me.next,'EXP ')
  $('#tracker').classList.toggle('ready',!!ready)
  setText($('#tracker b'),q?.name||'ผู้คืนแสงให้ดวงดาว')
  setText($('#tracker span'),!q?'ครบทุกภารกิจแล้ว':ready?'รับรางวัลภารกิจ':enemies[q.kind].name+'　'+me.progress+' / '+q.count)
  $('#tools button').classList.toggle('badge',unread)
  $('#death').hidden=!me.dead
  if(me.dead)setText($('#death p'),'ฟื้นอัตโนมัติใน '+Math.ceil(me.dead)+' วินาที')
  const m=foes().find(m=>m.id===target)
  setText($('#roll10'),me.roll?Math.ceil(me.roll):'หลบ')
  $('#ult10').hidden=me.prog.book.path<0||me.lv<60
  setText($('#ult10'),me.ultimate?Math.ceil(me.ultimate):'ท่าไม้ตาย')
  $('#partyAlert').hidden=!me.social?.invite
  $('#death button').hidden=me.zone===11
  const info=atmosphere(me.zone,state.hour)
  setText($('#areaInfo'),String(Math.floor(state.hour)).padStart(2,'0')+':'+String(Math.floor((state.hour%1)*60)).padStart(2,'0')+' • '+info.weather)
  const status=adventure.activity(state)
  $('#activity').hidden=!status
  if(status)setText($('#activity'),status)
  $('#hub').classList.toggle('badge',Boolean(me.social?.invite||me.social?.request))
  $('#target').hidden=!m
  if(m){
    setText($('#target b'),'Lv.'+(m.lv||enemies[m.kind]?.lv)+'  '+(m.name||enemies[m.kind]?.name))
    bar($('#target .bar'),m.hp,m.maxHp)
  }
  if(!isOffline)setText($('#chatButton b'),state.online)
  $('#stars').hidden=!(me.lv>=2&&me.starTime>0)
  if(!$('#stars').hidden)setText($('#stars span'),me.stars.length+'/3 • '+Math.ceil(me.starTime)+' วิ')
  for(const b of $$('#actions .orb')){
    const slot=+b.dataset.tip,cd=slot===6?me.potionCd:me.cd[slot],skill=skillAt(slot)
    const lock=me.lv<skill?.lv
    const label=lock?'Lv.'+skill.lv:cd>0?(slot?Math.ceil(cd):''):slot===6?'×'+me.potions:''
    setText(b.querySelector('small'),label)
    b.classList.toggle('locked',lock||me.mp<skill?.mp)
    b.classList.toggle('charged',me.lv>=2&&me.stars?.includes(slot))
    b.querySelector('.cd').style.setProperty('--angle',(360*cd/(skill?.cd||6))+'deg')
  }
  const ctx=$('#radar').getContext('2d')
  ctx.clearRect(0,0,300,200)
  function dot(unit,color,r){
    ctx.fillStyle=color;ctx.strokeStyle='#111627';ctx.lineWidth=2;ctx.beginPath();ctx.arc(unit.x/7,unit.y/7,r,0,2*Math.PI);ctx.fill();ctx.stroke()
  }
  for(const e of state.enemies)dot(e,e.boss?'#ffce35':e.kind===28?'#cc91ff':'#ff695d',e.boss?10:5)
  for(const p of state.players)if(p.id!==uid)dot(p,p.hostile?'#ff4c41':'#68ffa9',7)
  dot(me,'#fff',9)
}


function itemIcon(slot){return ico({weapon:classIcon[cls],armor:'shield',ring:'gem',boots:'compass',helm:'shield',pendant:'star'}[slot])}
function panelKey(){
  const tab=external(panel)
  if(!['bag','quest','skills'].includes(panel))return tab.uiKey(api())
  const {gold,potions,bag,gear,quest,progress,lv,zone}=state.me
  return JSON.stringify([gold,potions,bag,gear,quest,progress,lv,zone,state.me.job])
}
function itemInfo(item){
  const stats=progression.itemStats(item)
  return `<div class="itemInfo r${item.rarity}">${itemIcon(item.slot)}<div>${esc(item.name)}${item.plus?' +'+item.plus:''}${item.gem!=null&&item.gem>=0?' '+ico('gem'):''}<small>${tiers[item.rarity]} • ${[stats.atk?'โจมตี +'+stats.atk:'',stats.def?'ป้องกัน +'+stats.def:'',stats.maxHp?'HP +'+stats.maxHp:''].filter(Boolean).join(' • ')}</small></div></div>`
}
function fillPanel(type){
  lastPanelKey=panelKey()
  const me=state?.me
  const scroll=content.scrollTop
  if(!['skills','bag','quest','chat'].includes(type)){
    external(type).renderUI(api())
  }else if(type==='skills'){
    content.innerHTML=`<div class="story"><b>${ico('sparkles')} ประสานดารา • Lv. 2</b><p>ใช้ 3 สกิลต่างกันภายใน 10 วินาที เพื่อให้ตัวเองและเพื่อนใกล้ตัว${resonance[cls]}</p></div>`+[...classes[cls].skills,...(me.job>=0?[skillAt(5)]:[])].map((s,i)=>`<div class="skillRow ${me.lv<s.lv?'dim':''}"><span class="orb">${i?art(skillArt(i)):ico(classIcon[cls])}</span><div>${skillInfo(i)}</div><kbd>${me.lv<s.lv?ico('lock'):i===5?'E':i||'Space'}</kbd></div>`).join('')
    content.insertAdjacentHTML('afterbegin',`<button class="sub linkPanel" data-modal="tree">${ico('network')}ผังสกิลและอาชีพขั้นสูง ${ico('chevron-right')}</button>`)
  }else if(type==='bag'){
    unread=false
    content.innerHTML=`<div class="totals">${ico('sword')}${me.atk}　${ico('shield')}${me.def}<span></span>${ico('coins')}${me.gold} ทอง</div>
      <div class="gear">${Object.entries(me.gear).map(([slot,v])=>v?itemInfo(v):`<div class="itemInfo empty">${itemIcon(slot)}${slots[slot]}</div>`).join('')}</div>
      <div class="starSet"><b>เซตดารา ${starCount(me.gear)}/6</b> • ระดับตำนานขึ้นไปทุกชนิด<br>${['1 ชิ้น ดูดเลือด 3%','2 ชิ้น HP +150','4 ชิ้น ป้องกัน +20','6 ชิ้น โจมตี +40'].map((t,i)=>starCount(me.gear)>=[1,2,4,6][i]?'<strong>'+t+'</strong>':t).join(' · ')}</div>
      <div class="bagLinks"><button data-modal="forge" class="sub">${ico('hammer')}โรงตีเหล็ก</button><button class="sub" data-modal="souls">${ico('orbit')}วิญญาณดารา</button></div>
      <div class="totals shop">${ico('flask-round')} ยาฟื้นพลัง × ${me.potions}<span></span><button class="sub" id="buy">ซื้อยา • 15 ทอง</button></div>
      <h3 class="lined">ไอเทม ${me.bag.length} / 24</h3>
      ${me.bag.length?me.bag.map((v,i)=>`<div class="inventory">${itemInfo(v)}<button class="sub" data-sell="${i}">ขาย ${v.price}</button><button class="gold" data-equip="${i}">สวมใส่</button></div>`).join(''):'<p class="emptyBag">ยังไม่มีไอเทม • ปราบศัตรูเพื่อลุ้นรับอุปกรณ์</p>'}`
    $('#buy').onclick=()=>{send('buy');audio.play('click')}
    for(const action of ['equip','sell'])$$('[data-'+action+']').forEach(b=>b.onclick=()=>{
      send(action,{id:me.bag[+b.dataset[action]].id})
      b.disabled=true
      audio.play('click')
    })
  }else if(type==='quest'){
    const q=quests[me.quest]
    if(!q){
      content.innerHTML=`<div class="end">${art('p'+cls)}<h2>ผู้คืนแสงให้ดวงดาว</h2><p>ภารกิจสำเร็จทั้ง ${quests.length} บท แสงดาวกลับคืนสู่อรุณาอีกครั้ง คุณยังออกล่าบอสและสะสมอุปกรณ์ต่อได้</p></div>`
    }else{
      const z=Math.floor(q.kind/3), done=me.progress>=q.count
      content.innerHTML=`<div class="questBody">${art('e'+q.kind)}<div><small>บทที่ ${me.quest+1} / ${quests.length}　•　${zones[z].name}</small><h2>${q.name}</h2><p>${q.desc}　(${me.progress}/${q.count})</p></div></div>
        <div class="story">${q.story}</div>
        <div class="totals">${ico('trophy')} รางวัล <span></span>${me.lv<100?q.xp+' EXP':''}　${ico('coins')}${q.gold} ทอง</div>
        <button class="gold" id="questAction">${done?'รับรางวัล':z!==me.zone?'ดูแผนที่':'ไปหาเป้าหมาย'}</button>`
      $('#questAction').onclick=()=>{
        if(done){send('claim');audio.play('loot');return closePanel()}
        if(z!==me.zone)return openPanel('map')
        const dist=e=>Math.hypot(e.x-me.x,e.y-me.y)
        const mob=state.enemies.filter(e=>e.kind===q.kind).sort((a,b)=>dist(a)-dist(b))[0]
        closePanel()
        if(!mob)return notify('รอสักครู่ ศัตรูกำลังจะเกิดใหม่')
        target=mob.id
        auto=true
        attack(0)
      }
    }
  }else if(type==='chat'){
    $('#chatButton').classList.remove('badge')
    content.innerHTML=`<div id="messages"></div><form id="chatForm"><input aria-label="ข้อความ" autocomplete="off" maxlength="120" placeholder="พิมพ์ข้อความ..."><button class="gold" aria-label="ส่ง">${ico('send')}</button></form>`
    renderChat()
    $('#chatForm').onsubmit=e=>{
      e.preventDefault()
      const input=$('#chatForm input')
      if(input.value.trim())send('chat',{text:input.value})
      input.value=''
      input.focus()
    }
  }
  content.scrollTop=scroll
}
function focusChat(){
  $('#chatForm input').focus()
  $('#messages').scrollTop=$('#messages').scrollHeight
}
function addChat(msg){
  chatHistory.push(msg)
  if(chatHistory.length>60)chatHistory.shift()
  if(panel==='chat')renderChat()
  else if(!isOffline)$('#chatButton').classList.add('badge')
}
function renderChat(){
  const list=$('#messages')
  list.textContent=chatHistory.length?'':'ยังไม่มีข้อความ เริ่มทักทายผู้เล่นคนอื่นได้เลย'
  for(const e of chatHistory){
    const line=document.createElement('p'),name=document.createElement('b')
    name.textContent=e.name
    line.append(name,'  '+e.text)
    list.append(line)
  }
  list.scrollTop=list.scrollHeight
}
