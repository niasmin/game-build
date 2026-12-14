import * as T from 'three'
import {humanoid,beast,part,release,group,mat,vec,sin,cos,PI} from './models.js'
import {landscape,texture,X,Z,height} from './landscape.js'
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
const toWorld=d=>vec(X(d.x),height(X(d.x),Z(d.y)),Z(d.y))
const heroTint=[0xff9f3d,0x50ffb4,0x88aaff]
function circle(parent,color){
 const geometry=new T.RingGeometry(.937,1,64),material=new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,opacity:.86})
 geometry.userData.local=material.userData.local=true
 const mesh=new T.Mesh(geometry,material)
 mesh.rotation.x=-PI/2;parent.add(mesh);return mesh
}
export class Realm{
 constructor(canvas,atmosphere,npcs,enemies,zones){
   this.zones=zones
   this.atmosphere=atmosphere;this.npcs=npcs;this.enemies=enemies
   this.canvas=canvas;this.scene=new T.Scene()
   const s=this.scene,r=this.renderer=new T.WebGLRenderer({canvas,alpha:false,powerPreference:'high-performance'})
   const gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
   const quality=new URLSearchParams(location.search).get('quality')||localStorage.getItem('af.graphics')
   const software=ext&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
   const lite=this.lite=quality==='low'||(quality!=='high'&&(software||navigator.hardwareConcurrency<=4))
   r.shadowMap.enabled=true;r.shadowMap.type=lite?T.BasicShadowMap:T.PCFShadowMap
   r.shadowMap.autoUpdate=!lite
   r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.13
   this.camera=new T.PerspectiveCamera(53,1,.09,175)
   const sky=texture('alps_fieldtonemapped')
   sky.mapping=T.EquirectangularReflectionMapping;s.background=sky;s.environment=lite?null:sky;s.environmentIntensity=.65
   s.fog=new T.FogExp2(0xb5c9d0,.023)
   this.sun=new T.DirectionalLight(0xffdfad,3.3)
   this.sun.castShadow=true;this.sun.shadow.mapSize.set(lite?640:2048,lite?640:2048)
   Object.assign(this.sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.2,far:78})
   this.sun.shadow.normalBias=.024;this.sun.shadow.bias=-.00025
   this.fill=new T.HemisphereLight(0xd0e4ff,0x927863,1.43)
   s.add(this.sun,this.sun.target,this.fill)
   this.light=new T.PointLight(0xffb364,8,6);s.add(this.light)
   const spot=document.createElement('canvas');spot.width=spot.height=96
   const c=spot.getContext('2d'),gradient=c.createRadialGradient(48,48,0,48,48,48)
   gradient.addColorStop(0,'#fff');gradient.addColorStop(.5,'#ffffff82');gradient.addColorStop(1,'#ffffff00')
   c.fillStyle=gradient;c.fillRect(0,0,96,96)
   this.shadowTexture=new T.CanvasTexture(spot)
   this.units=new Map();this.yaw=0;this.pitch=.145;this.zoomFactor=1
   this.overlay=document.createElement('canvas')
   this.overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
   canvas.after(this.overlay)
   this.ray=new T.Raycaster();this.pointer=vec()
   this.target=circle(s,0xffb35b);this.ping=circle(s,0x87dfff)
   this.effects=[];this.tags=[]
   const drops=new Float32Array(540*3)
   for(let i=0;i<drops.length;i++)drops[i]=Math.random()*23-11.5
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.BufferAttribute(drops,3))
   this.rain=new T.Points(geo,new T.PointsMaterial({size:.041,transparent:true,opacity:.72}))
   s.add(this.rain)
 }
 turn(dx,dy){
   this.lastTurn=performance.now();this.yaw-=dx*.006
   this.pitch=clamp(this.pitch+dy*.004,-.04,1.19)
 }
 relative({dx,dy}){
   return {dx:dx*cos(this.yaw)+dy*sin(this.yaw),dy:dy*cos(this.yaw)-dx*sin(this.yaw)}
 }
 pick(x,y){
   const tag=this.tags.find(t=>Math.hypot(t.x-x,t.y-y)<t.radius)
   if(tag)return tag.result
   this.ray.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},this.camera)
   const hit=this.ray.intersectObject(this.land.floor,false)[0]
   if(!hit)return {}
   return {x:1050+hit.point.x/.035,y:700+hit.point.z/.035}
 }
 marker(x,y){
   this.ping.position.copy(toWorld({x,y}));this.ping.position.y+=.095;this.ping.end=performance.now()+930
 }
 update(state,id){
   const me=state.me
   this.id=id;this.state=state
   if(this.zone!==me.zone){
     this.scene.background=texture([7,10,11].includes(me.zone)?'kloppenheim_06_pureskytonemapped':'alps_fieldtonemapped')
     this.scene.background.mapping=T.EquirectangularReflectionMapping
     if(this.land)release(this.land.root)
     for(const fx of this.effects)release(fx.ring)
     for(const u of this.units.values())release(u.root)
     this.units.clear();this.zone=me.zone;this.land=landscape(this.scene,me.zone,this.lite)
     this.effects=[];this.ping.end=0
   }
   const residents=me.zone===9?this.npcs.map(([npc,name,x,y],i)=>({id:'npc'+i,npc,name,x,y,cls:i%3,look:{sex:i%2}})):[]
   const items=[...state.players,...state.enemies,...residents,...state.nodes.map(n=>({...n,node:n.id,name:({wood:'ไม้',ore:'แร่เงิน',herb:'สมุนไพร'})[n.type]}))]
   if(me.pet>=0)items.push({id:'pet',kind:me.pet,x:me.x+38,y:me.y+27,companion:true})
   if(me.spirit)items.push({id:'spirit',kind:me.path===2?19:21,x:me.x-35,y:me.y+20,companion:true})
   const visible=new Set(items.map(d=>d.id))
   for(const [key,u] of this.units)if(!visible.has(key)){release(u.root);this.units.delete(key)}
   for(const d of items){
     let u=this.units.get(d.id)
     const style=JSON.stringify([d.kind,d.cls,d.look,d.style?.wings,d.style?.robe,d.style?.aura,d.style?.mount,d.job])
     if(!u||u.style!==style){
       if(u)release(u.root)
       const root=group(this.scene),model=group(root)
       const shadow=new T.Mesh(new T.PlaneGeometry(1.42,1.42),new T.MeshBasicMaterial({map:this.shadowTexture,color:0x090807,transparent:true,opacity:.74,depthWrite:false}))
       shadow.geometry.userData.local=shadow.material.userData.local=true
       shadow.rotation.x=-PI/2;shadow.position.y=.039;shadow.scale.y=.69;root.add(shadow)
       let animate=()=>{}
       if(d.node){
         for(let i=0;i<6;i++)part(root,'g',mat(({wood:0xb37240,ore:0x6bceea,herb:0x85d144})[d.type],.25,.3,.34),sin(i)*.24,.31,cos(i)*.24,.14,.26+i*.06,.14).rotation.z=sin(i)*.57
       }else if(d.kind!=null){
         animate=beast(model,d)
         if(d.companion)model.scale.setScalar(.44)
       }else{
         animate=humanoid(model,d)
         if(d.style?.mount){
           model.position.y=.82
           const steed=group(root);steed.scale.setScalar(1.31)
           const gait=beast(steed,{kind:d.style.mount===1?1:13})
           const rider=animate
           animate=(dt,t,v,a,w)=>{gait(dt,t,v,0,w);rider(dt,t,0,a,w)}
         }
       }
       root.position.copy(toWorld(d))
       u={root,model,style,animate,goal:root.position.clone(),angle:0,attack:-2000,speed:0}
       this.units.set(d.id,u)
     }
     u.d=d;u.goal.copy(toWorld(d))
     if(u.goal.distanceTo(u.root.position)>8)u.root.position.copy(u.goal)
     if(d.cast){
       if(!u.warning)u.warning=circle(u.root,0xff3c22)
       u.warning.visible=true
     }else if(u.warning)u.warning.visible=false
   }
   for(const e of state.events){
     const u=this.units.get(e.id)
     if(e.type==='cast'&&u){
       u.attack=performance.now();u.angle=Math.atan2(e.x-e.tx,e.y-e.ty)
     }
     if(['cast','hit','stars','level'].includes(e.type)&&Number.isFinite(e.x)){
       const color=e.type==='hit'?e.value<0?0x6df693:0xffb877:heroTint[u?.d.cls]||0xff6931
       const ring=circle(this.scene,color)
       if(e.type==='cast'&&Number.isFinite(e.tx)&&Math.hypot(e.x-e.tx,e.y-e.ty)>120){
         const bolt=part(ring,'g',mat(color,.1,.34,2),0,0,0,.14,.14,.14)
         bolt.castShadow=false;ring.bolt=bolt
       }
       ring.position.copy(toWorld(e));ring.position.y+=.14
       this.effects.push({e,ring,start:performance.now()})
     }
   }
 }
 draw(time,target){
   const hero=this.units.get(this.id)
   if(!hero)return
   const t=time/1000,dt=clamp((time-(this.last||time-16))*.001,.001,.06)
   this.last=time;this.land.clock.value=t
   const r=this.renderer,w=innerWidth,h=innerHeight,camera=this.camera,s=this.scene
   if(w!==this.overlay.width||h!==this.overlay.height){
     this.overlay.width=w;this.overlay.height=h
     r.setPixelRatio(this.lite?Math.min(.92,752/w):Math.min(devicePixelRatio,1.4,1440/w));r.setSize(w,h,false)
     camera.aspect=w/h;camera.updateProjectionMatrix()
   }
   const ctx=this.overlay.getContext('2d')
   ctx.clearRect(0,0,w,h)
   const edge=ctx.createRadialGradient(.5*w,.48*h,h*.26,.5*w,.49*h,Math.hypot(w,h)*.54)
   edge.addColorStop(0,'#08111d00');edge.addColorStop(1,'#02081560')
   ctx.fillStyle=edge;ctx.fillRect(0,0,w,h)
   ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle='#091322'
   const sky=this.atmosphere(this.zone,this.state.hour),night=sky.darkness||0
   const wind=.54+.38*sin(t*.83)+.19*sin(t*1.5)
   for(const u of this.units.values()){
     const {d,root,goal}=u,dx=goal.x-root.position.x,dz=goal.z-root.position.z
     const atk=sin(PI*clamp((time-u.attack)/490,0,1))
     const moving=Math.hypot(dx,dz)>.036
     if(moving&&time-u.attack>450)u.angle=Math.atan2(-dx,-dz)
     root.rotation.y+=Math.atan2(sin(u.angle-root.rotation.y),cos(u.angle-root.rotation.y))*(1-Math.exp(-dt*15))
     root.position.lerp(goal,1-Math.exp(-dt*19))
     u.speed+=((moving?1:0)-u.speed)*(1-Math.exp(-dt*12))
     root.rotation.z=d.dead?1.48:0
     root.visible=!(d.hide&&d.id!==this.id)
     u.animate(dt,t,u.speed,atk,wind)
     if(d.phase)u.model.scale.setScalar(1.21)
     if(d.cast){
       const point=toWorld(d.cast);point.y+=.19
       u.warning.position.copy(root.worldToLocal(point));u.warning.scale.setScalar(d.cast.r*.035)
     }
   }
   const p=hero.root.position
   const enemy=this.units.get(target)
   if(enemy&&time-(this.lastTurn||-10000)>1800){
     const aim=Math.atan2(p.x-enemy.root.position.x,p.z-enemy.root.position.z)
     this.yaw+=Math.atan2(sin(aim-this.yaw),cos(aim-this.yaw))*(1-Math.exp(-dt*5))
   }
   const distance=(w<h?7.6:5.5)/this.zoomFactor
   camera.position.set(p.x+sin(this.yaw)*distance*cos(this.pitch),p.y+1.39+distance*sin(this.pitch),p.z+cos(this.yaw)*distance*cos(this.pitch))
   camera.position.y=Math.max(camera.position.y,height(camera.position.x,camera.position.z)+.54)
   camera.lookAt(p.x,p.y+1.39,p.z);camera.updateMatrixWorld()
   this.sun.target.position.copy(p);this.sun.position.set(p.x-17,p.y+14,p.z-9)
   this.sun.intensity=4.24-night*3.04
   this.sun.color.set(0xffe3b7).lerp(new T.Color(0x93b9ff),night)
   this.light.position.copy(p);this.light.position.y+=2.46;this.light.position.z+=1.5
   this.light.intensity=hero.d.awake?27:2.28+3.6*night
   s.backgroundIntensity=1.13-.64*night
   const haze=sky.kind==='mist'||sky.kind==='rain'
   s.fog.density=[5,8,10].includes(this.zone)?.057:haze?.037:.022
   s.fog.color.set(({2:0xdf8256,5:0x449bc1,8:0x8963bc,10:0x326070})[this.zone]||0xafc0cc).lerp(new T.Color(0x2b405c),night)
   this.rain.position.copy(p)
   this.rain.visible=['rain','snow','sand','ash','bubbles'].includes(sky.kind)
   if(this.rain.visible){
     const a=this.rain.geometry.attributes.position,wet=sky.kind==='rain'
     this.rain.material.color.set(sky.kind==='sand'?0xeab459:sky.kind==='ash'?0xff7623:0xeefaff)
     this.rain.material.size=wet?.032:.064
     for(let i=0;i<a.count;i++){
       const y=a.getY(i)-dt*(wet?13:sky.kind==='bubbles'?-1:1.42),x=a.getX(i)+dt*wind
       a.setXYZ(i,x>11?-11:x,y< -2?10:y>11?-1:y,a.getZ(i))
     }
     a.needsUpdate=true
   }
   this.ping.visible=time<this.ping.end
   const focus=this.units.get(target)
   this.target.visible=!!focus
   if(focus){this.target.position.copy(focus.root.position);this.target.position.y+=.096;this.target.scale.setScalar(focus.d.boss?1.55:.84)}
   this.tags=[]
   const point=(v,dy)=>{
     const q=v.clone();q.y+=dy;q.project(camera)
     if(q.z>1||q.z< -1||Math.abs(q.x)>1.15||Math.abs(q.y)>1.15)return null
     return [(q.x+1)*w/2,(1-q.y)*h/2]
   }
   for(const u of this.units.values()){
     const {d,root}=u
     if(u===hero||d.companion||d.dead||!root.visible)continue
     const dist=camera.position.distanceTo(root.position)
     const tall=d.boss?3.6:d.cls!=null?2.1:d.node||[0,15,24].includes(d.kind)?1.12:1.87
     const xy=point(root.position,tall),center=point(root.position,tall*.48)
     if(!xy||!center||dist>31||!root.visible||d.dead)continue
     const [x,y]=xy,active=target===d.id
     this.tags.push({x:center[0],y:center[1],radius:clamp(Math.abs(y-center[1]),22,80),result:{id:d.npc||d.node?null:d.id,x:d.x,y:d.y,npc:d.npc,node:d.node}})
     if(dist>18&&!active&&!d.boss&&!d.npc)continue
     const name=d.name||this.enemies[d.kind]?.name
     ctx.font='600 '+(active?15:12)+'px "Noto Sans Thai"'
     ctx.fillStyle=d.npc||active?'#ffe08c':'#f9faf2'
     const label=(d.lv?'Lv.'+d.lv+'  ':'')+name
     ctx.strokeText(label,x,y);ctx.fillText(label,x,y)
     if(d.maxHp){
       ctx.fillStyle='#10131c';ctx.fillRect(x-26,y+4,52,5)
       ctx.fillStyle=d.kind!=null||d.hostile?'#f36149':'#5bf6c5';ctx.fillRect(x-25,y+5,50*d.hp/d.maxHp,3)
     }
   }
   if(this.zone<9)for(const side of [-1,1]){
     const z=this.zone+side
     if(z<0||z>8)continue
     const coord=point(vec(27.4*side,4.96,0),0)
     if(!coord)continue
     const [x,y]=coord;this.tags.push({x,y:y+29,radius:45,result:{zone:z}});const label=(side>0?'◆ ':'◈ ')+this.zones[z].name+' • Lv.'+this.zones[z].lv
     ctx.font='bold 14px "Noto Sans Thai"';ctx.fillStyle=this.state.me.lv>=this.zones[z].lv?'#bff7ff':'#ffd59b'
     ctx.strokeText(label,x,y);ctx.fillText(label,x,y)
   }
   for(const fx of [...this.effects]){
     const {ring,e}=fx,k=(time-fx.start)/760
     if(k>1){release(ring);this.effects.splice(this.effects.indexOf(fx),1);continue}
     ring.scale.setScalar(.24+k*(e.type==='hit'?.82:e.slot?3:1.14))
     ring.material.opacity=(1-k)*.8
     if(ring.bolt){
       const l=clamp(k*2.8,0,1)
       ring.position.lerpVectors(toWorld(e),toWorld({x:e.tx,y:e.ty}),l)
       ring.position.y+=1+.47*sin(l*PI)
       ring.rotation.z=k*6
       ring.bolt.visible=l<1
     }
     if(e.type==='hit'){
       const xy=point(ring.position,1.57+k)
       if(xy){ctx.font='bold 21px sans-serif';ctx.fillStyle=e.value<0?'#72ff95':'#ffe7b1';ctx.strokeText(Math.abs(e.value),...xy);ctx.fillText(Math.abs(e.value),...xy)}
     }
   }
   if(this.lite){
     if(!this.shadowAt||time-this.shadowAt>400){r.shadowMap.needsUpdate=true;this.shadowAt=time}
   }
   r.render(s,camera)
 }
 dispose(){
   this.overlay.remove()
   this.scene.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)o.geometry.dispose();o.material?.dispose()})
   this.shadowTexture.dispose();this.sun.shadow.dispose();this.renderer.dispose()
 }
}
