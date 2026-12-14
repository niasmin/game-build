import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export const {sin,cos,PI}=Math
export const vec=(...a)=>new T.Vector3(...a)
export function group(parent,x=0,y=0,z=0){
 const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
}
const mats=new Map()
export function mat(color,metalness=.06,roughness=.78,glow=0){
 const key=[color,metalness,roughness,glow].join()
 if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color,metalness,roughness,emissive:glow?color:0,emissiveIntensity:glow,side:T.DoubleSide}))
 return mats.get(key)
}
const sphere=new T.SphereGeometry(1,16,12),cube=new T.BoxGeometry(),gem=new T.OctahedronGeometry(),pole=new T.CylinderGeometry(.65,1,1,12),spike=new T.ConeGeometry(1,1,10)
export function part(g,shape,m,x,y,z,a=1,b=1,c=1){
 const mesh=new T.Mesh(({o:sphere,b:cube,g:gem,p:pole,s:spike})[shape]||shape,m)
 mesh.position.set(x,y,z);mesh.scale.set(a,b,c);mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);return mesh
}
// Collapse fixed components within each joint. Movable bones stay independent.
export function fuse(root){
 const byMaterial=new Map()
 for(const o of [...root.children])if(o.isMesh){
   o.updateMatrix()
   if(!byMaterial.has(o.material))byMaterial.set(o.material,[])
   const geom=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
   byMaterial.get(o.material).push(geom.applyMatrix4(o.matrix))
   root.remove(o)
 }
 for(const [m,geos] of byMaterial){
   const g=mergeGeometries(geos);g.userData.local=true
   part(root,g,m,0,0,0)
 }
}
export function release(root){
 root.removeFromParent()
 root.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry?.userData.local)o.geometry.dispose();if(o.material?.userData.local)o.material.dispose()})
}
const steel=mat(0x687789,.72,.31),gold=mat(0xecad51,.74,.28),boot=mat(0x261917),leather=mat(0x57321e),dark=mat(0x131926,.52,.46)
const accent=[0xaf1720,0x0b5443,0x473681]
const textiles=new Map()
function brocade(m){
 if(textiles.has(m))return textiles.get(m)
 const c=document.createElement('canvas');c.width=384;c.height=512
 const b=c.getContext('2d')
 b.fillStyle='#'+m.color.getHexString();b.fillRect(0,0,384,512)
 const gold='#efbf68'
 b.strokeStyle=gold;b.fillStyle=gold
 for(const pad of [7,17,23]){
   b.lineWidth=pad===17?6:2;b.strokeRect(pad,pad,384-2*pad,512-2*pad)
 }
 b.save();b.translate(192,203)
 for(const side of [-1,1]){
   b.save();b.scale(side,1)
   for(let i=0;i<6;i++){
     b.beginPath();b.moveTo(14,i*9-11);b.lineTo(135-i*13,-89+i*26);b.lineTo(111-i*12,-55+i*23);b.closePath();b.fill()
   }
   b.restore()
 }
 b.lineWidth=3
 for(const radius of [59,65]){b.beginPath();b.arc(0,0,radius,0,2*PI);b.stroke()}
 b.beginPath()
 for(let i=0;i<16;i++){
   const rad=i%2?13:i%4?42:85
   b.lineTo(cos(i*PI/8)*rad,sin(i*PI/8)*rad)
 }
 b.closePath();b.fill()
 b.restore()
 for(let x=42;x<372;x+=25){
   b.beginPath();b.moveTo(x-10,480);b.lineTo(x,464);b.lineTo(x+10,480);b.stroke()
 }
 b.globalAlpha=.11
 for(let i=0;i<512;i+=3){b.fillStyle='#120407';b.fillRect(0,i,384,1)}
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const fabric=new T.MeshStandardMaterial({map,roughness:.78,side:T.DoubleSide})
 textiles.set(m,fabric)
 return fabric
}

function garment(g,cloth){
 const nx=11,ny=14,geo=new T.PlaneGeometry(1,1,nx,ny),pos=geo.attributes.position
 geo.userData.local=true
 const cape=part(g,geo,brocade(cloth),0,0,0)
 cape.frustumCulled=false
 let trail=0,v=0
 return (dt,time,speed,wind)=>{
   v+=((speed*.57+wind*.08-trail)*44-10*v)*dt
   trail+=v*dt
   for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
     const x=i/nx-.5,k=j/ny,wave=sin(19*x+3*k+time*3)*.035
     pos.setXYZ(j*(nx+1)+i,x*(.59+.31*k)+k*k*.075*sin(time*2+2*k),1.53-k*(1.10-.35*trail*trail)+.065*k*cos(x*5)+wave*k,
       .18+.18*k+trail*k*k+.029*cos(32*x)+k*.071*sin(time*5-k*8+4*x))
   }
   pos.needsUpdate=true;geo.computeVertexNormals()
 }
}
export function humanoid(root,d){
 const cls=d.cls||0,style=d.style||{},body=group(root),chest=group(body),arms=[],legs=[],hair=[]
 const color=style.robe?[0,0x8d2033,0x00795a][style.robe]:accent[cls]
 const cloth=mat(new T.Color(color).offsetHSL((d.look?.color||0)*.1,0,0).getHex(),.02,.9)
 const plate=cls===0?steel:cls===1?leather:cloth
 const female=d.look?.sex===1
 const skin=mat(0xd39876),locks=mat([0xe3d3ba,0x432c22,0xcfc0ed][cls],.1,.54)
 const jewel=mat([0xff6b22,0x42feca,0x98acff][cls],.36,.18,1.6)
 part(chest,'o',dark,0,1.15,0,.205,.31,.152)
 part(chest,'o',plate,0,1.375,0,female?.231:.26,.268,.18)
 part(chest,'p',leather,0,1.063,0,.232,.11,.17)
 part(chest,'b',gold,0,1.07,-.155,.114,.09,.025)
 part(chest,'p',skin,0,1.596,0,.08,.16,.078)
 part(chest,'o',cloth,0,1.558,0,.207,.085,.18)
 part(chest,'o',skin,0,1.753,-.03,.125,.174,.137)
 part(chest,'o',locks,0,1.817,.015,.146,.145,.152)
 part(chest,'g',skin,0,1.738,-.16,.026,.045,.028)
 part(chest,'o',boot,0,1.686,-.15,.032,.005,.006)
 for(const side of [-1,1]){
   part(chest,'o',dark,side*.05,1.76,-.155,.018,.008,.009)
   part(chest,'b',boot,side*.052,1.785,-.156,.056,.009,.01).rotation.z=side*.15
   part(chest,'b',gold,side*.107,1.386,-.17,.018,.29,.02).rotation.z=-side*.66
   part(chest,'o',gold,side*.25,1.503,.014,.153,.126,.17)
   part(chest,'o',plate,side*.25,1.529,.014,.157,.126,.17)
   for(let i=0;i<3;i++)part(chest,'o',gold,side*(.18+i*.062),1.509,-.144,.014,.014,.014)
   const arm=group(body,side*.294,1.47,0);arms.push(arm)
   arm.rotation.z=side*.16
   part(arm,'p',dark,0,-.16,0,.079,.314,.082)
   part(arm,'o',plate,0,-.33,0,.083,.094,.092)
   part(arm,'p',plate,0,-.475,-.064,.083,.26,.085).rotation.x=.41
   part(arm,'o',boot,0,-.63,-.139,.069,.088,.069)
   part(arm,'p',gold,0,-.562,-.106,.085,.043,.085).rotation.x=.41
   const leg=group(body,side*.142,.969,0),shin=group(leg,0,-.44,0);legs.push([leg,shin])
   part(leg,'p',dark,0,-.22,0,.104,.45,.112)
   part(leg,'o',plate,0,-.42,-.052,.106,.118,.096)
   part(shin,'p',boot,0,-.211,0,.089,.41,.095)
   part(shin,'p',plate,0,-.16,-.031,.094,.276,.095)
   part(shin,'o',boot,0,-.441,-.042,.096,.084,.164)
   if(style.wings)for(let i=0;i<8;i++)part(chest,'g',i%3?gold:jewel,side*(.39+i*.038),1.28+i*.09,.26,.09,.63,.055).rotation.z=-side*(1.36-i*.104)
 }
 part(chest,'g',jewel,0,1.31,-.195,.048,.075,.026)
 if(cls===1)part(chest,'o',cloth,0,1.78,.088,.174,.229,.156)
 for(let i=0;i<13;i++){
   const a=(i-6)*.248,len=(cls? .39:.265)+.07*cos(i*4)+(d.look?.hair||0)*.039
   const lock=group(chest,sin(a)*.114,1.866,.025+cos(a)*.102)
   part(lock,'s',locks,0,-len*.45,0,.063,len,.067).rotation.z=PI
   hair.push(lock)
 }
 if(!cls){
   part(chest,'o',steel,0,1.835,.006,.165,.155,.177)
   part(chest,'o',gold,0,1.804,.01,.17,.032,.183)
   for(const side of [-1,1]){
     for(let j=0;j<4;j++)part(chest,'g',gold,.159*side,1.846+.034*j,.096,.025,.123,.034).rotation.x=.86
     part(chest,'g',steel,.13*side,1.75,-.06,.044,.135,.116)
   }
 }
 if(style.aura){
   const tone=mat(style.aura===1?0xffaa42:0xad72fc,.26,.19,1.34)
   for(let i=0;i<12;i++)part(chest,'g',tone,cos(i*PI/6)*.45,.29+.14*(i%5),sin(i*PI/6)*.45,.018,.051,.018)
 }
 const right=arms[1]
 if(cls===0){
   part(right,'b',gold,0,-.62,-.257,.316,.037,.043)
   part(right,'g',steel,0,-.62,-.759,.069,.026,.604)
   part(right,'b',gold,0,-.645,-.671,.012,.01,.76)
 }else if(cls===1){
   const bow=new T.TorusGeometry(.52,.023,7,26,PI)
   part(right,bow,gold,0,-.62,.35).rotation.y=PI/2
   right.children.at(-1).rotation.x=PI/2
   part(right,'b',dark,0,-.62,.35,.005,1.04,.005)
 }else{
   part(right,'p',gold,0,-.373,-.17,.028,1.75,.028)
   part(right,'g',jewel,0,.575,-.17,.079,.161,.079)
 }
 if(cls===0){
   const sheath=group(chest,.183,1.424,.255)
   sheath.rotation.z=-.64
   part(sheath,'p',leather,0,.333,0,.032,.331,.032)
   part(sheath,'o',gold,0,.516,0,.043,.054,.043)
   part(sheath,'b',gold,0,.197,0,.296,.035,.044)
   part(sheath,'b',dark,0,-.178,0,.077,.715,.061)
   for(let j=0;j<4;j++)part(sheath,'b',gold,0,.145-j*.216,0,.084,.032,.066)
 }
 for(const g of [chest,...arms,...legs.flat()])fuse(g)
 const cape=garment(chest,cloth)
 let velocity=0,bend=0,phase=0
 return (dt,t,speed,atk,wind)=>{
   phase+=dt*speed*11
   const wave=sin(phase)*speed
   body.position.y=.021*Math.abs(wave)+.006*sin(t*3)
   chest.rotation.y=wave*.1-atk*.68
   arms[0].rotation.x=wave*.52+atk*.45;arms[1].rotation.x=-wave*.52+atk*1.76
   arms[1].rotation.z=.16+atk*.61
   legs.forEach(([leg,knee],i)=>{
     const step=wave*(i?1:-1)
     leg.rotation.x=step*.69+.13;knee.rotation.x=-.15-Math.max(0,cos(phase)*(i?1:-1))*speed*1.03
   })
   velocity+=((speed*.83+wind*.12-bend)*66-11*velocity)*dt;bend+=velocity*dt
   hair.forEach((lock,i)=>{lock.rotation.x=-.32-bend-.08*sin(t*4+i);lock.rotation.z=(i-6)*.055+.08*cos(i*2+t*2)})
   cape(dt,t,speed,wind)
 }
}
export function beast(root,d){
 const k=d.kind,body=group(root),legs=[]
 const eye=mat(0xff8f34,.05,.25,2.2)
 const palette=[0x88ad39,0xb57463,0x752717,0xb59b54,0xa4c3cd,0x2d81a8,0x463e5c,0xc99744,0x53287a,0x4189cb]
 const coat=mat(palette[Math.floor(k/3)]),fur=mat(k===1?0x776961:k===25?0x251d35:coat.color.getHex())
 const slime=[0,15,24].includes(k),bird=[19,21,23].includes(k),dragon=[5,8,27,29].includes(k)
 if(slime){
   part(body,'o',mat(k?coat.color.getHex():0x83bc43,.15,.24),0,.36,0,.51,.42,.46)
   part(body,'p',mat(0x28612a),0,.84,0,.021,.19,.018)
   for(const s of [-1,1])part(body,'o',mat(0x659d36),s*.11,.95,0,.171,.046,.082).rotation.z=s*.46
 }else if(d.boss&&!dragon||[4,6,7,10,12,18,22].includes(k)){
   const stone=mat(k===2?0x636050:coat.color.getHex(),.22,.67)
   const rock=new T.DodecahedronGeometry(1)
   part(body,rock,stone,0,1.31,0,.58,.66,.4)
   part(body,rock,stone,0,1.89,-.15,.32,.365,.324)
   for(const s of [-1,1]){
     for(const h of [.42,1.5])part(body,rock,stone,s*(h>1?.624:.26),h,0,.28,.48,.298)
     part(body,rock,stone,s*.74,.97,-.14,.26,.49,.3)
     part(body,'s',gold,s*.245,2.27,0,.087,.53,.095).rotation.z=-s*.51
     part(body,'o',eye,s*.134,1.93,-.433,.068,.03,.04)
     for(let i=0;i<5;i++)part(body,rock,k===2?mat(0x566223):gold,s*(.39+i*.08),1.88-.07*i,-.02,.106,.137,.191)
   }
   body.scale.setScalar(d.boss?1.64:.81)
 }else{
   part(body,'o',fur,0,.73,0,.317,.346,.68)
   part(body,'o',fur,0,.95,-.535,.298,.387,.285).rotation.x=-.5
   part(body,'o',fur,0,1.12,-.745,.238,.244,.27)
   part(body,'o',fur,0,1.022,-.954,.147,.123,.229)
   part(body,'o',dark,0,1.062,-1.146,.088,.058,.052)
   for(const s of [-1,1]){
     part(body,'s',fur,.15*s,1.365,-.71,.114,.316,.105).rotation.z=-s*.24
     if(dragon||bird)for(let i=0;i<7;i++)part(body,'g',coat,s*(.63+i*.1),1.108+i*.079,i*.13-.36,.136,1.151,.125).rotation.z=-s*.96
     for(const z of [-.412,.4]){
       const leg=group(body,s*.176,.7,z);legs.push(leg)
       part(leg,'o',fur,0,-.103,0,.129,.27,.186)
       part(leg,'p',fur,0,-.418,0,.063,.494,.071)
       part(leg,'o',fur,0,-.63,-.04,.077,.066,.123)
       fuse(leg)
     }
   }
   part(body,'o',fur,0,.777,.867,.101,.126,.49).rotation.x=.34
   if(dragon)body.scale.setScalar(2.23)
 }
 if(slime||legs.length)for(const s of [-1,1])part(body,'o',slime?dark:eye,s*(slime?.18:.122),slime?.425:1.15,slime?-.425:-.956,slime?.05:.036,slime?.066:.024,.032)
 fuse(body)
 return (dt,t,speed,atk)=>{
   body.position.y=(bird?1.21+.2*sin(t*3):.032*sin(t*3))+speed*.081*Math.abs(sin(t*11))
   body.rotation.x=atk*.31
   legs.forEach((g,i)=>g.rotation.x=sin(t*12)*speed*(i===0||i===3?.7:-.7))
 }
}
