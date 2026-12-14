import * as T from 'three'
import {group,mat,part,fuse,vec,sin,cos,PI} from './models.js'
const tex=new Map()
export function texture(id,linear=false){
 if(!tex.has(id)){
  const t=new T.TextureLoader().load(window.assets?.[id]||'art/'+id+'.webp')
  if(!linear)t.colorSpace=T.SRGBColorSpace
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
  tex.set(id,t)
 }
 return tex.get(id)
}
const walls='castle_brick_02_red',rock='rocky_terrain_02',grass='aerial_grass_rock'
function surface(id,color,repeat=1){
 const map=texture(id+'Diffuse'),normalMap=texture(id+'nor_gl',true)
 map.repeat.set(repeat,repeat);normalMap.repeat.set(repeat,repeat)
 const m=new T.MeshStandardMaterial({map,normalMap,color,roughness:.86,normalScale:new T.Vector2(.76,.76)})
 m.userData.local=true;return m
}
export const X=x=>(x-1050)*.035,Z=y=>(y-700)*.035
export function height(x,z){
 const edge=Math.max(0,Math.abs(z)-19,Math.abs(x)-30)
 return .235*sin(x*.34)*cos(z*.36)+.106*sin(z*.78+x*.28)+Math.min(5,edge*.14)*(.7+.32*sin(x*.45)+.28*sin(z*.57))
}
const climates=[0xeee4b5,0xd5a4c5,0x883322,0xffc376,0xedfaff,0x59b8b4,0x8c8571,0xffeac2,0x7a5295,0xeacdae,0x537285,0xcc9a55]
export function landscape(scene,zone,lite){
 let seed=4719+zone*11
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const root=group(scene),arid=[2,3,7,8,9,10,11].includes(zone),winter=zone===4
 const surfaceMat=surface(arid||winter?rock:grass,climates[zone],18)
 surfaceMat.vertexColors=true
 const geo=new T.PlaneGeometry(158,158,lite?60:138,lite?60:138).rotateX(-PI/2)
 geo.userData.local=true
 const attr=geo.attributes.position,colors=[]
 for(let i=0;i<attr.count;i++){
   const x=attr.getX(i),z=attr.getZ(i)
   attr.setY(i,height(x,z))
   const path=Math.min(Math.abs(x-sin(z*.36)*1.75),Math.abs(z-sin(x*.29)*1.3))
   const k=Math.min(1,Math.max(0,(path-1.37+rand()*.74)*.8))
   colors.push(1.46-.62*k,1.01+.06*k,.75+.09*k)
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals()
 const floor=part(root,geo,surfaceMat,0,0,0);floor.castShadow=false
 const stone=surface(walls,0xa69688,1),roof=mat(0x203345,.32,.65),trim=mat(0xb2a88b),lit=mat(0xffb54a,.1,.4,2.3)
 const architecture=group(root)
 function tower(x,z,h,r){
   const y=height(x,z)
   part(architecture,'b',stone,x,y+h/2-1,z,2*r,h+2,2*r)
   for(const v of [h*.69,h])part(architecture,'b',trim,x,y+v,z,r*2.22,.24,r*2.22)
   part(architecture,'s',roof,x,y+h+r*1.2,z,r*1.6,r*2.5,r*1.6)
   part(architecture,'s',trim,x,y+h+r*2.74,z,.085,1.7,.085)
   for(const s of [-1,1]){
    part(architecture,'b',lit,x+s*r*.49,y+h*.84,z+Math.sign(-z)*(r+.012),.21,.92,.08)
    part(architecture,'b',lit,x+Math.sign(-x)*(r+.012),y+h*.81,z+s*r*.48,.08,.95,.2)
   }
 }
 for(const s of [-1,1]){
   for(let i=-2;i<=2;i++)tower(i*5.7+14*s,35*s+rand()*6,7+(2-Math.abs(i))*3+rand()*4,2.45)
   for(let i=0;i<3;i++)tower(s*37,rand()*32-16,8+rand()*11,2.4)
   for(const z of [s*20]){
     for(let i=0;i<7;i++){
       const x=-20+6*i, h=1.25+rand()*5
       if(Math.abs(x)<6)continue
       part(architecture,'p',stone,x,h*.5-.3,z,1.02,h,1.02)
       part(architecture,'b',trim,x,h-.36,z,1.49,.38,1.49)
     }
   }
 }
 for(const s of [-1,1]){
   const x=4*s,z=-14
   part(architecture,'b',stone,x,2.9,z,1.26,6.7,1.35)
   for(const y of [.5,4.7,6.2])part(architecture,'b',trim,x,y,z,1.61,.31,1.68)
   part(architecture,'b',mat(0x831e23),x,3.19,z+.73,.79,2.77,.07)
   part(architecture,'g',mat(0xf3c079,.54,.36),x,3.32,z+.8,.28,.6,.053)
   part(architecture,'s',roof,x,7.34,z,1.14,2.22,1.14)
 }
 for(let i=0;i<19;i++){
   const a=PI*(i+.5)/19
   part(architecture,'b',stone,4*cos(a),4.67+2.6*sin(a),-14,.71,.88,1).rotation.z=Math.atan2(2.6*cos(a),-4*sin(a))
 }
 // Services, ruins and waypoint silhouettes stay clear of the main road.
 const bronze=mat(0x957047,.64,.36)
 const gate=mat(zone===8?0xc85aff:0x7defff,.24,.29,1.32)
 const glow=mat([0xf9ad50,0xff9aaa,0xff4916,0xffbc51,0x92d6ff,0x6ffafa,0x9cedbd,0xffffcc,0xc475ff,0xff9a42,0x44ddee,0xffc24a][zone],.21,.39,1.25)
 const gateway=new T.TorusGeometry(2.36,.095,8,42)
 for(const side of [-1,1]){
   if(zone<9&&zone+side>=0&&zone+side<9){
     const x=side*27.4
     part(architecture,gateway,gate,x,2.16,0).rotation.y=PI/2
     for(let i=0;i<16;i++){
       const a=i*PI/8
       part(architecture,'b',bronze,x,2.16+2.62*cos(a),2.62*sin(a),.44,.39,.95).rotation.x=a
     }
   }
   for(let i=-2;i<=2;i++){
     const x=i*8,z=side*21
     if(zone===9){
       const house=group(root,x,height(x,z),z)
       part(house,'b',stone,0,1.8,0,6.2,5.4,4)
       part(house,'s',roof,0,5.67,0,5,3,5)
       for(const k of [-1,1]){
         part(house,'b',lit,1.9*k,3.2,-side*2.03,.76,1.3,.14)
         part(house,'b',bronze,k*2.85,1.97,-side*2.1,.22,5,.2)
       }
       part(house,'b',mat(0x572f20),0,.91,-side*2.04,1.54,2.72,.17)
       part(house,'b',mat(i%2?0x722038:0x13717a),0,2.45,-side*2.76,4,.14,1.63).rotation.x=-side*.28
       fuse(house)
     }else if([2,4,5,8,10].includes(zone)){
       for(let j=0;j<6;j++){
         const y=rand()*4
         part(architecture,'g',j%3?stone:glow,x+rand()*2,y,z,1.1,y+2,.91).rotation.z=rand()-.5
       }
     }else if(zone===3){
       part(architecture,'s',stone,x,2,z,4.2,6.4,4.2)
     }else if(zone===11||zone===7){
       part(architecture,'p',trim,x,3,z,1,8,1)
       part(architecture,'b',stone,x,7,z,8.1,1.2,1.9)
     }
   }
 }
 // Lamps and inset bands separate the arch from the skyline.
 for(const side of [-1,1]){
   const x=side*4
   for(const z of [-13.21,-14.79]){
     part(architecture,'b',bronze,x,1.48,z,.33,.55,.38)
     part(architecture,'g',glow,x,2.05,z,.142,.42,.14)
   }
   const lamp=new T.PointLight(glow.color,12,5)
   lamp.position.set(x,2.15,-12.84);root.add(lamp)
 }

 fuse(architecture)
 const batches=new Map(),matrix=new T.Object3D()
 function instance(key,shape,m,x,y,z,a,b,c,rx=0,ry=0,rz=0){
   if(!batches.has(key))batches.set(key,{shape,m,items:[]})
   matrix.position.set(x,y,z);matrix.scale.set(a,b,c);matrix.rotation.set(rx,ry,rz);matrix.updateMatrix()
   batches.get(key).items.push(matrix.matrix.clone())
 }
 const boulder=new T.DodecahedronGeometry(1,0),cone=new T.ConeGeometry(1,1,8),trunk=new T.CylinderGeometry(.55,1,1,7)
 for(const g of [boulder,cone,trunk])g.userData.local=true
 const stoneGrey=mat(winter?0xc2cecf:0x686760)
 for(let i=0;i<43;i++){
   const angle=rand()*PI*2,r=52+rand()*32,dist=2+rand()*8
   instance('peaks',boulder,mat(0x526570),cos(angle)*r,3,sin(angle)*r,7,dist,7,rand()*.42,angle,.24)
 }
 for(let i=0;i<(lite?135:310);i++){
   const x=rand()*84-42,z=rand()*66-33,y=height(x,z)
   const border=Math.abs(z)>21||Math.abs(x)>31
   if(Math.abs(x)<5||Math.abs(z)<3)continue
   const size=border?.35+rand()*1.4:rand()*.23
   instance('rocks',boulder,stoneGrey,x,y,z,size*1.27,size*.81,size,rand(),rand(),rand())
   if(!border&&!arid&&Math.abs(x)<23||arid||rand()>.79||Math.abs(x)<6)continue
   const h=(border?5:3.5)+rand()*3.6
   instance('wood',trunk,mat(0x442e20),x,y+h*.29,z,h*.033,h*.65,h*.033)
   for(let j=0;j<7;j++){
     const radius=h*(.213-j*.019)
     const tint=winter?[0x537166,0xa2b8b4,0xd5e5ea]:zone===1?[0x80354c,0xbe6878,0xf399ac]:[0x193c2b,0x33532c,0x597431]
     instance('leaf'+j,cone,mat(tint[Math.floor(j/3)]),x,y+h*(.4+j*.085),z,radius,h*.37,radius,rand()*.28,rand()*5,rand()*.24)
     if(!lite)for(let i=0;i<5;i++){const a=i*1.256+j*1.7;instance("bough"+j,boulder,mat(tint[Math.floor(j/3)]),x+sin(a)*radius*.57,y+h*(.33+j*.085),z+cos(a)*radius*.57,radius*.32,h*.055,radius*.62,.22,a,0)}
   }
 }
 if(!arid&&!winter){
   const blades=[],shades=[]
   for(let i=0;i<(lite?700:5700);i++){
     const x=rand()*62-31,z=rand()*40-20
     if(Math.abs(x-1.75*sin(z*.36))<1.38||Math.abs(z-1.3*sin(x*.29))<1.46)continue
     const h=.095+rand()*.24
     for(let j=0;j<4;j++){
       const a=rand()*PI*2,b=x+.14*cos(a),c=z+.14*sin(a),y=height(b,c)-.045
       blades.push(b-.031,y,c,b+.031,y,c+.023,b+.19*cos(a),y+h,c+.14*sin(a))
       shades.push(.085,.116,.029,.12,.19,.02,.29+rand()*.31,.44+rand()*.25,.093)
     }
   }
   const turf=new T.BufferGeometry()
   turf.setAttribute('position',new T.Float32BufferAttribute(blades,3));turf.setAttribute('color',new T.Float32BufferAttribute(shades,3));turf.computeVertexNormals()
   const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
   turf.userData.local=m.userData.local=true
   const plant=part(root,turf,m,0,0,0);plant.castShadow=false
 }
 for(const [key,{shape,m,items}] of batches){
   const mesh=new T.InstancedMesh(shape,m,items.length)
   items.forEach((v,i)=>mesh.setMatrixAt(i,v))
   mesh.castShadow=key!=='peaks';mesh.receiveShadow=true;root.add(mesh)
 }
 // Cut away scenery crossing the near camera line without hiding actors.
 const tested=new Set()
 root.traverse(o=>{
   if(o===floor||!o.material||tested.has(o.material))return
   tested.add(o.material)
   o.material.onBeforeCompile=shader=>{
     shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (-vViewPosition.z > -2.15) discard;')
   }
 })
 return {root,floor}
}
