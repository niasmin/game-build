import {texture} from './texture.js'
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
 const normalMap=texture('quatrefoil_jacquard_fabricnor_gl',true)
 normalMap.repeat.set(3,5)
 const fabric=new T.MeshStandardMaterial({map:texture('brocade'),normalMap,normalScale:new T.Vector2(.38,.38),roughness:.81,side:T.DoubleSide})
 fabric.onBeforeCompile=shader=>{
   shader.uniforms.dye={value:m.color}
   shader.fragmentShader='uniform vec3 dye;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
     #include <map_fragment>
     vec3 thread=diffuseColor.rgb;
     // Preserve the metallic stitching when the player changes the cloth dye.
     float embroidery=smoothstep(.035,.16,thread.g);
     diffuseColor.rgb=mix(dye*(thread.r*3.35)+thread.b*.44,thread*1.34,embroidery);
   `)
 }
 textiles.set(m,fabric)
 return fabric
}
function curve(g,m,r,...path){
 const line=new T.CatmullRomCurve3(path.map(p=>vec(...p)))
 return part(g,new T.TubeGeometry(line,14,r,6,false),m,0,0,0)
}
function trimRing(g,m,x,y,z,w,h,thickness){
 return part(g,new T.TorusGeometry(1,thickness,6,32),m,x,y,z,w,h,h).rotateX(PI/2)
}

function garment(g,cloth){
 const nx=32,ny=27,geo=new T.PlaneGeometry(1,1,nx,ny),pos=geo.attributes.position
 geo.userData.local=true
 const cape=part(g,geo,brocade(cloth),0,0,0)
 cape.frustumCulled=false
 let trail=0,v=0
 return (dt,time,speed,wind)=>{
   v+=((speed*.57+wind*.08-trail)*44-10*v)*dt
   trail+=v*dt
   for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
     const x=i/nx-.5,k=j/ny,wave=sin(19*x+3*k+time*3)*.035
     pos.setXYZ(j*(nx+1)+i,x*(.55+.36*k)+k*k*.075*sin(time*2+2*k),1.55-k*(1.22-.36*trail*trail)+.036*k*cos(x*13)+wave*k,
       .223+.197*k+trail*k*k+(.024+.033*k)*cos(31*x+.56*sin(4*k+time))+.009*sin(57*x)+k*.058*sin(time*5-k*8+4*x))
   }
   pos.needsUpdate=true;geo.computeVertexNormals()
 }
}
export function humanoid(root,d){
 const cls=d.cls||0,style=d.style||{},body=group(root),chest=group(body),arms=[],legs=[],hair=[]
 const color=style.robe?[0,0x8d2033,0x00795a][style.robe]:accent[cls]
 const cloth=mat(new T.Color(color).offsetHSL((d.look?.color||0)*.1,0,0).getHex(),.02,.9)
 const hide=new T.MeshStandardMaterial({map:texture('brown_leatherDiffuse'),normalMap:texture('brown_leathernor_gl',true),roughness:.62})
 hide.userData.local=true
 const plate=cls===0?new T.MeshStandardMaterial({color:0x97acc1,metalness:.77,roughness:.32,normalMap:hide.normalMap,normalScale:new T.Vector2(.15,.15)}):cls===1?hide:cloth
 if(!cls)plate.userData.local=true
 const female=d.look?.sex===1
 const skin=mat(0xd39876),locks=mat([0xe3d3ba,0x432c22,0xcfc0ed][cls],.1,.54)
 const jewel=mat([0xff6b22,0x42feca,0x98acff][cls],.36,.18,1.6)
 part(chest,'o',dark,0,1.15,0,.205,.31,.152)
 part(chest,'o',plate,0,1.375,0,female?.231:.26,.268,.18)
 part(chest,'p',hide,0,1.063,0,.232,.11,.17)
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
   for(let j=0;j<3;j++){
     const u=side*(.318+j*.013),y=1.46-.059*j,r=.151-.014*j
     part(chest,'o',plate,u,y,.016,r,.091,.159-j*.014)
     trimRing(chest,gold,u,y-.011,.016,r,.16-j*.014,.048)
     for(let i=-1;i<=1;i++)part(chest,'o',gold,u+side*r*sin(.64*i),y+.02,.016+(.158-j*.014)*cos(.64*i),.011,.012,.012)
   }
   part(chest,'o',gold,side*.284,1.532,.017,.187,.133,.203)
   part(chest,'o',plate,side*.284,1.55,.017,.186,.133,.202)
   trimRing(chest,gold,side*.284,1.536,.017,.187,.206,.046)
   for(let j=-2;j<=2;j++){
     const x=side*.284+j*.056,f=Math.sqrt(1-(j*.31)**2)
     curve(chest,j===0?gold:dark,.006,[x,1.548,.019+.201*f],[x,1.65-.013*j*j,.023+.14*f],[x,1.554+.132*f,.012],[x,1.65-.013*j*j,-.125*f],[x,1.55,.012-.199*f])
   }
   part(chest,'o',gold,side*.233,1.536,.228,.048,.048,.017)
   part(chest,'o',jewel,side*.233,1.536,.242,.026,.026,.011)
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
   for(let j=0;j<4;j++){
     part(arm,'p',j===1?gold:hide,0,-.386-j*.047,-.027-j*.02,.091,.036,.097).rotation.x=.41
     trimRing(shin,j===0?gold:hide,0,-.098-j*.095,-.009,.097,.104,.112)
   }
   part(shin,'p',hide,0,-.211,0,.089,.41,.095)
   part(shin,'p',plate,0,-.16,-.031,.094,.276,.095)
   part(shin,'o',boot,0,-.441,-.042,.096,.084,.164)
   if(style.wings)for(let i=0;i<8;i++)part(chest,'g',i%3?gold:jewel,side*(.39+i*.038),1.28+i*.09,.26,.09,.63,.055).rotation.z=-side*(1.36-i*.104)
 }
 part(chest,'g',jewel,0,1.31,-.195,.048,.075,.026)
 if(cls===1)part(chest,'o',cloth,0,1.78,.088,.174,.229,.156)
 if(cls)for(let i=0;i<13;i++){
   const a=(i-6)*.248,len=(cls? .39:.265)+.07*cos(i*4)+(d.look?.hair||0)*.039
   const lock=group(chest,sin(a)*.114,1.866,.025+cos(a)*.102)
   for(let j=-1;j<=1;j++){
     const x=.018*j
     curve(lock,locks,.023,[0,0,0],[x,-.103,.063],[x*.6+.02,-len*.71,.046],[x*.56,-len+.023*j,.054+.023*sin(i)])
   }
   hair.push(lock)
 }
 if(!cls){
   // Articulated nape plates and an arched, fluted parade helm.
   part(chest,'o',plate,0,1.812,-.01,.162,.197,.186)
   part(chest,'o',dark,0,1.767,-.05,.169,.043,.166)
   part(chest,'o',plate,0,1.704,-.064,.154,.067,.152)
   for(let i=0;i<3;i++){
     const y=1.759-i*.058
     part(chest,'o',plate,0,y,.052,.164+i*.012,.078,.146+i*.006)
     trimRing(chest,i===2?gold:dark,0,y-.038,.052,.149+i*.012,.129+i*.006,.035)
   }
   for(let i=-2;i<=2;i++){
     const x=i*.061
     curve(chest,i?dark:gold,.005,[x*.64,1.798,.182],[x,1.73,.204-.009*i*i],[x*1.14,1.647,.213-.008*i*i])
     for(let j=0;j<3;j++)part(chest,'o',gold,x,1.765-.058*j,.198+.006*j-.012*i*i,.007,.008,.007)
   }
   trimRing(chest,gold,0,1.815,-.009,.166,.192,.074)
   for(let j=-3;j<=3;j++){
     const a=j*.44
     curve(chest,j?dark:gold,j?.005:.012,[0,2.009,0],[.11*sin(a),1.958,.134*cos(a)],[.163*sin(a),1.83,.185*cos(a)])
     part(chest,'o',gold,.17*sin(a),1.815,.196*cos(a),.01,.01,.01)
   }
   for(const side of [-1,1]){
     part(chest,'o',gold,.164*side,1.764,-.025,.019,.064,.065)
     part(chest,'o',plate,.176*side,1.764,-.025,.014,.052,.052)
     for(let j=0;j<4;j++)curve(chest,gold,.009,[.169*side,1.735+j*.012,.008],[.173*side,1.749+j*.023,.101],[.185*side,1.79+j*.034,.165])
   }
   part(chest,'p',gold,0,2.002,0,.049,.097,.053)
   for(let j=-4;j<=4;j++){
     const k=Math.abs(j)/4
     curve(chest,j%2?cloth:mat(0x630e19),.021,[0,2.038,0],[j*.009,2.135-.06*k,.071],[j*.015,2.076-.02*k,.216],[j*.021,1.90+.06*k,.297],[j*.014,1.846+.07*k,.285])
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
   const sheath=group(chest,-.375,1.006,.025)
   sheath.rotation.x=-.42
   sheath.rotation.z=-.115
   part(sheath,'p',hide,0,.27,0,.029,.26,.029)
   part(sheath,'o',gold,0,.409,0,.039,.043,.039)
   part(sheath,'b',gold,0,.132,0,.22,.034,.044)
   part(sheath,'b',hide,0,-.338,0,.066,.927,.053)
   for(const j of [0,1,3,10,11])part(sheath,'b',gold,0,.096-j*.081,0,.074,.024,.062)
   fuse(sheath)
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
   const jelly=mat(k?coat.color.getHex():0x73993b,.16,.19)
   part(body,'o',jelly,0,.36,0,.51,.42,.46)
   for(let j=0;j<10;j++){
     const a=j*PI/5
     part(body,'o',jelly,.379*cos(a),.124,.337*sin(a),.148,.128,.153)
     part(body,'o',mat(0xc5da63,.22,.34),.389*cos(a),.611+.038*sin(j*2),.341*sin(a),.022,.019,.019)
   }
   for(const x of [-.15,.15]){
     part(body,'o',dark,x,.406,-.439,.065,.083,.034)
     part(body,'o',eye,x,.406,-.471,.023,.036,.012)
   }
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
 if(legs.length)for(const s of [-1,1])part(body,'o',eye,s*.122,1.15,-.956,.036,.024,.032)
 fuse(body)
 return (dt,t,speed,atk)=>{
   body.position.y=(bird?1.21+.2*sin(t*3):.032*sin(t*3))+speed*.081*Math.abs(sin(t*11))
   body.rotation.x=atk*.31
   legs.forEach((g,i)=>g.rotation.x=sin(t*12)*speed*(i===0||i===3?.7:-.7))
 }
}
