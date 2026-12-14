import * as T from 'three'
import {group,mat,part,fuse,vec,sin,cos,PI} from './models.js'
import {texture} from './texture.js'
export {texture}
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
 return .235*sin(x*.34)*cos(z*.36)+.106*sin(z*.78+x*.28)+Math.min(2.7,edge*.097)*(.66+.28*sin(x*.45)+.24*sin(z*.57))
}
const climates=[0xc9d4b3,0xd5a4c5,0x883322,0xffc376,0xedfaff,0x59b8b4,0x8c8571,0xffeac2,0x7a5295,0xeacdae,0x537285,0xcc9a55]
export function landscape(scene,zone,lite){
 let seed=4719+zone*11
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const root=group(scene),arid=[2,3,7,8,9,10,11].includes(zone),winter=zone===4
 const surfaceMat=surface(arid||winter?rock:grass,climates[zone],18)
 // Blend albedo and tangent normals at the same world-space road boundary.
 const cobbles=texture('grassy_cobblestoneDiffuse'),relief=texture('grassy_cobblestonenor_gl',true)
 surfaceMat.onBeforeCompile=shader=>{
   shader.uniforms.cobbles={value:cobbles};shader.uniforms.relief={value:relief}
   shader.fragmentShader='uniform sampler2D cobbles, relief;\n'+shader.fragmentShader
     .replace('#include <map_fragment>',`
       vec2 world=(vMapUv/18.-.5)*vec2(158.,-158.);
       vec2 paving=vMapUv*2.74;
       vec4 grassSample=texture2D(map,vMapUv);
       float edge=min(abs(world.x-sin(world.y*.36)*1.75),abs(world.y-sin(world.x*.29)*1.3));
       float road=1.-smoothstep(1.10,1.96,edge+grassSample.r*1.3+.12*sin(world.x*5.+world.y*4.));
       diffuseColor*=mix(grassSample,texture2D(cobbles,paving)*vec4(1.45,1.65,1.94,1.),road);
     `)
     .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )','mix(texture2D(normalMap,vNormalMapUv),texture2D(relief,paving),road)'))
 }
 const n=lite?116:208,geo=new T.PlaneGeometry(158,158,n,n).rotateX(-PI/2)
 geo.userData.local=true
 const attr=geo.attributes.position
 for(let i=0;i<attr.count;i++)attr.setY(i,height(attr.getX(i),attr.getZ(i)))
 geo.computeVertexNormals()
 const floor=part(root,geo,surfaceMat,0,0,0);floor.castShadow=false
 const stone=surface(walls,0xbeb6ac),roof=surface('roof_slates_02',0x626d78,2),trim=surface('medieval_blocks_06',0xbbb9b1),lit=mat(0xffad44,.1,.4,3)
 const architecture=group(root),gilt=mat(0xe0aa59,.64,.35)
 const drum=new T.CylinderGeometry(1,1,1,20)
 function tower(x,z,h,r){
   const y=height(x,z)
   part(architecture,drum,stone,x,y+h/2-1,z,r,h+2,r)
   for(const v of [h*.69,h-.43,h])part(architecture,drum,trim,x,y+v,z,r*1.1,.23,r*1.1)
   part(architecture,'s',roof,x,y+h+r*1.22,z,r*1.24,r*2.53,r*1.24)
   part(architecture,'p',gilt,x,y+h+r*2.54,z,.06,1.48,.06)
   for(let i=0;i<12;i++){
     const a=i*PI/6
     part(architecture,'b',trim,x+sin(a)*r,y+h-.64,z+cos(a)*r,.42,.85,.54).rotation.y=a
     part(architecture,'b',i%3?lit:roof,x+sin(a)*r,y+h-1.62,z+cos(a)*r,.18,.81,.09).rotation.y=a
   }
 }
 for(const s of [-1,1]){
   for(let i=-1;i<=1;i++)tower(i*4.5+s*18,38*s+rand()*4,8+(1-Math.abs(i))*5+rand()*3,1.99)
   for(let i=0;i<2;i++)tower(s*39,rand()*30-15,8+rand()*6,2.4)
   for(let i=0;i<4;i++){
     const x=s*(6.8+3*i),h=3.3-i*.5
     part(architecture,'b',stone,x,h/2-.62,-14.4,3.1,h+1.1,1.24)
     part(architecture,'b',trim,x,h,-14.4,3.14,.28,1.5)
     for(let j=-1;j<=1;j++)part(architecture,'b',trim,x+j,h+.42,-14.4,.55,.67,1.12)
   }
 }
 const banner=new T.MeshStandardMaterial({map:texture('brocade'),roughness:.73,side:T.DoubleSide})
 banner.userData.local=true
 const folds=new T.PlaneGeometry(1,1,28,16),v=folds.attributes.position
 for(let i=0;i<v.count;i++){
   const x=v.getX(i),k=.5-v.getY(i)
   v.setZ(i,.04*cos(29*x)+k*.05*sin(x*12+k*7))
   v.setY(i,.5-k-k*k*.18*(1-2*Math.abs(x)))
 }
 folds.computeVertexNormals()
 for(const s of [-1,1]){
   const x=4*s,z=-14
   part(architecture,'b',stone,x,2.53,z,1.82,6,1.85)
   for(const side of [-1,1]){
     const u=x+side*.77
     part(architecture,drum,trim,u,2.61,z+.84,.19,5.24,.19)
     for(const y of [.44,.68,4.04,4.33,5.18])part(architecture,drum,trim,u,y,z+.84,.26,.17,.26)
   }
   for(const [y,width,h] of [[.16,2.17,.54],[.52,2,.17],[4.31,2,.21],[5.26,2,.15],[5.53,2.28,.36]])
     part(architecture,'b',trim,x,y,z,width,h,width)
   for(let j=-1;j<=1;j++)for(const dz of [-.8,.8])part(architecture,'b',trim,x+j*.85,5.98,z+dz,.51,.62,.56)
   part(architecture,folds,banner,x,3.06,z+1.004,1.07,2.23,1)
   part(architecture,'b',gilt,x,4.19,z+1.012,1.53,.06,.074)
 }
 // Bevelled radial voussoirs, with a recessed inner ring.
 for(const [r,w,depth,count] of [[3.1,.84,1.37,23],[2.93,.18,1.06,31],[3.94,.17,1.55,35]]){
   for(let i=0;i<count;i++){
     const key=i===(count-1)/2&&count===23
     const a=PI*i/count+.006,b=PI*(i+1)/count-.006,block=new T.Shape()
     block.moveTo(r*cos(a),r*sin(a)*.84)
     for(const [t,d] of [[a,r+w],[b,r+w],[b,r]]){
       block.lineTo(d*cos(t),d*sin(t)*.84)
     }
     block.closePath()
     const len=depth+(key?.36:0)
     const masonry=new T.ExtrudeGeometry(block,{depth:len,bevelSize:.012,bevelThickness:.018,bevelSegments:1})
     part(architecture,masonry,key?gilt:trim,0,3.85,-14-len*.5)
   }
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
   for(const z of [-12.63,-15.37]){
     part(architecture,'b',bronze,x,1.42,z,.21,.46,.23)
     part(architecture,'g',glow,x,1.86,z,.083,.27,.083)
   }
   const lamp=new T.PointLight(glow.color,12,5)
   lamp.position.set(x,2.15,-12.27);root.add(lamp)
 }

 fuse(architecture)
 const batches=new Map(),matrix=new T.Object3D()
 function instance(key,shape,m,x,y,z,a,b,c,rx=0,ry=0,rz=0){
   if(!batches.has(key))batches.set(key,{shape,m,items:[]})
   matrix.position.set(x,y,z);matrix.scale.set(a,b,c);matrix.rotation.set(rx,ry,rz,"YXZ");matrix.updateMatrix()
   batches.get(key).items.push(matrix.matrix.clone())
 }
 const boulder=new T.IcosahedronGeometry(1,lite?1:2),p=boulder.attributes.position
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=1+.18*sin(x*4+z*3)*cos(y*5)+.09*cos(8*z+3*y)
   p.setXYZ(i,x*f+.17*y,Math.min(y*f,.77+x*.16),z*f)
 }
 boulder.computeVertexNormals()
 const trunk=new T.CylinderGeometry(.09,1,1,10),leaf=new T.PlaneGeometry(1,1).translate(0,.5,0)
 for(const g of [boulder,trunk,leaf])g.userData.local=true
 const stoneGrey=surface('mossy_rock',winter?0xffffff:0xc5c9bd),bark=surface('pine_bark',0xb5a489,2)
 const leaves=new Map(),clock={value:0}
 function plant(id,x,y,z,w,h,tilt,yaw,roll=0){
   if(!leaves.has(id)){
     const shade=id!=='spruce'?0xdde0c5:winter?0xc1eceb:zone===1?0xff9681:0x97b59e
     const m=new T.MeshLambertMaterial({color:shade,map:texture(id),alphaTest:.34,side:T.DoubleSide,emissive:shade,emissiveIntensity:.031})
     m.userData.local=true;leaves.set(id,m)
   }
   instance(id,leaf,leaves.get(id),x,y,z,w,h,1,tilt,yaw,roll)
 }
 function spruce(x,z,h){
   const y=height(x,z)
   instance('wood',trunk,bark,x,y+h*.44,z,h*.039,h*.97,h*.039)
   const n=lite?29:54
   for(let i=0;i<n;i++){
     const k=i/n,a=i*2.4+rand()*.6,l=h*(.28-.21*k)*(.75+rand()*.37)
     plant('spruce',x,y+h*(.22+.73*k),z,l*1.69,l,1.99-1.13*k+(rand()-.5)*.94,a,(rand()-.5)*1.36)
   }
   for(let i=0;i<3;i++)plant('spruce',x,y+h*.82,z,h*.102,h*.194,.21,i*2.09)
 }
 for(let i=0;i<(lite?130:260);i++){
   const x=rand()*84-42,z=rand()*72-36,y=height(x,z),border=Math.abs(z)>21||Math.abs(x)>31
   if(Math.abs(x)<3||Math.abs(z)<3)continue
   const size=border?.52+rand()*2.1:rand()*.29
   instance('rocks',boulder,stoneGrey,x,y,z,size*1.27,size*.81,size,rand(),rand(),rand())
   if(!border||arid||rand()>.58)continue
   spruce(x,z,4+rand()*8)
 }
 if(!arid){
   for(let i=0;i<10;i++){
     const x=(i-4.5)*2.2
     if(Math.abs(x)>2)spruce(x,-28-rand()*5,3+rand()*4)
   }
 }
 for(const s of [-1,1]){
   if(!arid){
     for(const [x,z,h] of [[7,-6,9.3],[7.2,-11,7],[10,-9,11],[12,-17,10],[5.3,-19,7.5],[8,13,9],[15,7,11],[20,-8,8],[23,17,9]]){
       spruce(s*(x+rand()),z+rand(),h+rand()*2)
     }
     if(!winter)for(let i=0;i<8;i++){
       plant('ivy',s*(i?5.18+i*1.24:4.85),i?3.9-.23*i:5.6,i?-13.51:-12.86,1.8,1.32+rand()*1.55,PI-.06,PI)
     }
   }
   for(let i=0;i<33;i++){
     const x=s*(3.25+rand()*7),z=-12.61+rand()*6,y=height(x,z),r=.14+rand()**3*.99
     instance('rocks',boulder,stoneGrey,x,y,z,1.22*r,r,.82*r,rand(),rand()*5,rand())
   }
 }
 for(let i=0;i<(lite?130:360);i++){
   const z=rand()*42-21,x=sin(z*.36)*1.75+(rand()>.5?1:-1)*(1.19+rand()*.94),r=.025+rand()**3*.125
   instance('rocks',boulder,stoneGrey,x,height(x,z),z,r,r*.72,.85*r,.2,rand()*6,.1)
 }
 if(!arid&&!winter){
   for(let i=0;i<(lite?1350:3800);i++){
     const near=i%3===0,x=(rand()-.5)*(near?18:62),z=(rand()-.5)*(near?23:41)
     if(Math.abs(x-1.75*sin(z*.36))<1.47||Math.abs(z-1.3*sin(x*.29))<1.43)continue
     const h=.19+rand()**2*.38,a=rand()*PI,y=height(x,z)-.065
     const id=i%9===0?'fern':i%13===0?'lupine':'daisy'
     for(let j=0;j<2;j++)plant(id,x,y,z,h*1.7,h,.12,a+j*PI/2)
   }
 }
 for(const [key,{shape,m,items}] of batches){
   const mesh=new T.InstancedMesh(shape,m,items.length)
   items.forEach((v,i)=>mesh.setMatrixAt(i,v))
   mesh.castShadow=!leaves.has(key)||key==='spruce'||key==='ivy';mesh.receiveShadow=true;root.add(mesh)
 }
 // Cut away scenery crossing the near camera line without hiding actors.
 const tested=new Set()
 root.traverse(o=>{
   if(o===floor||!o.material||tested.has(o.material))return
   tested.add(o.material)
   o.material.onBeforeCompile=shader=>{
     if(o.material.isMeshLambertMaterial){
       shader.uniforms.windClock=clock
       shader.vertexShader='uniform float windClock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
         #include <begin_vertex>
         transformed.x+=position.y*position.y*.063*sin(windClock*1.65+instanceMatrix[3].x+instanceMatrix[3].z*.47);
       `)
     }
     shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (-vViewPosition.z > -2.15) discard;')
   }
 })
 return {root,floor,clock}
}
