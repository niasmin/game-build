import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import * as T from 'three'
import {humanoid,release} from '../realm/models.js'
import {landscape} from '../realm/landscape.js'

test('all regions and classes use bundled textures and finite meshes at both quality settings',t=>{
 const textures=new Set()
 globalThis.window={}
 t.after(()=>delete globalThis.window)
 t.mock.method(T.TextureLoader.prototype,'load',url=>{
   textures.add(url)
   assert.ok(existsSync(new URL('../public/'+url,import.meta.url)),url)
   return new T.Texture()
 })
 const scene=new T.Scene()
 for(const lite of [true,false])for(let zone=0;zone<12;zone++){
   const {root,floor}=landscape(scene,zone,lite)
   const bounds=new T.Box3().setFromObject(root)
   assert.ok(Number.isFinite(bounds.getSize(new T.Vector3()).length()))
   assert.ok(floor.material.normalMap)
   release(root)
   assert.equal(scene.children.length,0)
 }
 for(const cls of [0,1,2]){
   const root=new T.Group()
   scene.add(root)
   const animate=humanoid(root,{cls,look:{color:2}})
   for(let i=0;i<90;i++)animate(.016,i*.016,1,.25,.65)
   const dims=new T.Box3().setFromObject(root).getSize(new T.Vector3())
   assert.ok(dims.y>1.7&&dims.y<3&&Number.isFinite(dims.length()))
   release(root)
   assert.equal(scene.children.length,0)
 }
 for(const id of ['brocade','spruce','grassy_cobblestonenor_gl','brown_leatherDiffuse'])assert.ok(textures.has('art/'+id+'.webp'))
})
