import * as T from 'three'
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
