export const modes={
 rift:{name:'รอยแยกโชคชะตา',min:5,time:360},
 tower:{name:'หอคอยร้อยชั้น',min:1,time:120},
 legend:{name:'วิหารผลึกตำนาน',min:60,time:240},
 raid:{name:'เรดมังกรสวรรค์',min:40,time:360}
}
export const styles={
 mount:['สัตว์ขี่','หมาป่าหมอก','เสือดาวน้ำแข็ง'],
 wings:['ปีก','ปีกอรุณ','ปีกจันทรา'],
 robe:['แฟชั่น','ผ้าคลุมทับทิม','ผ้าคลุมมรกต'],
 aura:['ออร่า','สุริยัน','จักรวาล']
}
export const unlock={mount:[1,15],wings:[3,25],robe:[0,5],aura:[2,10]}
export function initStar(p){
 p.prog.star??={floor:0,rebirth:0,legend:0,raid:0,world:0,mount:0,wings:0,robe:0,aura:0}
}
export function configure(p,key,n){
 const s=p.prog.star
 if(!Object.hasOwn(styles,key)||!Number.isInteger(n)||n<0||n>2||n&&s.floor<unlock[key][n-1])return
 s[key]=n
 p.dirty=true
}
export function rebirth(p,msg){
 const s=p.prog.star
 if(p.instance||p.queue||p.lv!==100||msg.confirm!==s.rebirth||s.rebirth>=5)return false
 s.rebirth++
 Object.assign(p,{lv:1,xp:0,quest:0,progress:0,zone:0,dirty:true,gather:null})
 return true
}
export function waves(mode,floor){
 if(mode==='tower')return [[floor%10?28:floor===100?29:27]]
 if(mode==='rift')return Array.from({length:5},(_,i)=>[i===4?29:Math.random()<.3?27:28])
 if(mode==='raid')return [[28,28],[27],[29]]
 return [[28,28],[27]]
}
export function finish(p,r,notify){
 const s=p.prog.star
 if(r.mode==='tower'){
   if(s.floor+1!==r.floor)return
   s.floor++
 }else if(r.mode==='rift')p.prog.book.runs++
 else s[r.mode]++
 const n=r.mode==='tower'?(r.floor%10?1:5):r.mode==='legend'?6:10
 p.prog.crystal+=n
 p.gold+=100*n
 p.dirty=true
 notify(p,'พิชิต'+modes[r.mode].name+(r.floor?' ชั้น '+r.floor:'')+' • ผลึกดาว +'+n+' ทอง +'+100*n)
}

export function towerKind(floor){
 const region=Math.floor((floor-1)/10)%9
 if(floor===100)return 29
 if(floor%10===0)return 3*region+2
 return floor%5===0?28:3*region+floor%2
}
