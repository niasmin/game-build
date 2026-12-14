export const slots={weapon:'อาวุธ',armor:'เกราะ',ring:'แหวน',helm:'หมวก',boots:'รองเท้า',pendant:'สร้อย'}
export const tiers=['ทั่วไป','พิเศษ','หายาก','มหากาพย์','ตำนาน','เทพนิยาย','สวรรค์']
export function rarityFor(m,r){
 if(m.kind>=27||m.boss){
   const elite=m.kind>=27
   return r<(elite?.02:.005)?6:r<(elite?.09:.03)?5:r<(elite?.22:.1)?4:r<(elite?.45:.28)?3:2
 }
 return r<.002?4:r<.01?3:r<.09?2:r<.38?1:0
}
export function rollBonus(tier){
 const pool=['atk','def','maxHp'], bonus={}
 for(let n=tier-3;n>0;n--){
   const key=pool.splice(Math.floor(Math.random()*pool.length),1)[0]
   bonus[key]=(3+Math.floor(Math.random()*tier))*(key==='maxHp'?10:1)
 }
 return bonus
}
export function bonusText(i){
 return Object.entries(i.bonus||{}).map(([k,v])=>({atk:'โจมตี',def:'ป้องกัน',maxHp:'HP'})[k]+' +'+v).join(' • ')
}
export function starCount(gear){return Object.values(gear).filter(i=>i?.rarity>=4).length}
export function reforge(p,msg){
 const item=p.gear[msg.slot]
 if(!item?.id||item.id!==msg.source)return false
 if(msg.a==='reroll'){
   if(!(item.rarity>=4)||p.gold<100||!(p.prog.crystal>=1))return false
   item.bonus=rollBonus(item.rarity)
   p.gold-=100
   p.prog.crystal--
   return true
 }
 const target=p.bag.find(i=>i.id===msg.target)
 if(msg.a!=='transfer'||target?.slot!==item.slot||target.plus||!(item.plus>0))return false
 target.plus=item.plus
 item.plus=0
 return true
}
