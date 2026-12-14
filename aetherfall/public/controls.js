export function controls({hud,move,release,zoom,awaken}){
  hud.insertAdjacentHTML('beforeend','<div id="stick"><i></i></div><button id="awaken" title="ปลุกพลัง (X)"></button><div id="lens"><button aria-label="ย่อ">−</button><button aria-label="ขยาย">+</button></div>')
  const pad=hud.querySelector('#stick'), thumb=pad.firstChild
  let pointer=null
  function drag(e){
    if(e.pointerId!==pointer)return
    const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2
    const d=Math.hypot(x,y),k=Math.min(1,r.width*.36/(d||1))
    thumb.style.transform='translate('+x*k+'px,'+y*k+'px)'
    const a=Math.round(Math.atan2(y,x)*4/Math.PI)*Math.PI/4
    move(d<9?0:Math.round(Math.cos(a)),d<9?0:Math.round(Math.sin(a)))
  }
  pad.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;pad.setPointerCapture(pointer);drag(e)}
  pad.onpointermove=drag
  pad.onlostpointercapture=()=>{pointer=null;thumb.style.transform='';release()}
  hud.querySelector('#awaken').onclick=awaken
  hud.querySelectorAll('#lens button').forEach((b,i)=>b.onclick=()=>zoom(i?.1:-.1))
}
