import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Realm } from '../realm/realm.js'
import { beast, release } from '../realm/models.js'
import { X, Z, height } from '../realm/landscape.js'
import {enemies} from '../public/data.js'
test('camera rotation preserves joystick length and completes a full orbit',()=>{
 const camera={yaw:0,pitch:.2}
 for(let i=0;i<360;i++){
   Realm.prototype.turn.call(camera,Math.PI/180/.006,0)
   const {dx,dy}=Realm.prototype.relative.call(camera,{dx:0,dy:-1})
   assert.ok(Math.abs(Math.hypot(dx,dy)-1)<1e-8)
 }
 assert.ok(Math.abs(Realm.prototype.relative.call(camera,{dx:0,dy:-1}).dy+1)<1e-8)
})
test('terrain positions remain finite across the play area',()=>{
 for(let x=252;x<=1848;x+=22)for(let y=168;y<=1232;y+=22){
   assert.ok(Math.abs(height(X(x),Z(y)))<.4)
 }
})
test('bestiary renders articulated meshes with finite extents',()=>{
 const scene=new T.Scene()
 for(let kind=0;kind<enemies.length;kind++){
   const g=new T.Group();scene.add(g)
   const animate=beast(g,{kind,boss:kind===27||kind%3===2})
   animate(.05,2,1,.51)
   const size=new T.Box3().setFromObject(g).getSize(new T.Vector3())
   assert.ok(size.y>.3&&size.y<12&&size.x>.2)
   release(g)
   assert.equal(scene.children.length,0)
 }
})
