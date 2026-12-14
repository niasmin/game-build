export const paths=[
 ['นักลอบเร้น','Assassin','พรางตัว 3 วินาทีและแทงศัตรูใกล้สุด 7 เท่า'],
 ['นักบวช','Priest','ฟื้นเพื่อนที่ล้มและเพิ่ม HP ทีม 50%'],
 ['จ้าววิญญาณ','Necromancer','เรียกเงาโจมตีและดูดเลือด 10 วินาที'],
 ['อัศวินศักดิ์สิทธิ์','Paladin','มอบโล่ให้ทีม 6 วินาทีและโจมตีวงกว้าง'],
 ['ผู้เรียกอสูร','Summoner','เรียกวิหคโจมตีทุกวินาที 15 วินาที'],
 ['นักสู้หมัดดาว','Monk','โจมตีต่อเนื่อง 6 ครั้งและหยุดศัตรู']
]
export const talents=['พลังโจมตี','เกราะ','ชีวิต','มานา']
export const furniture=['โคมไฟ','ไม้ประดับ','โต๊ะน้ำชา','พรมดาว']
export const badges=['นักเดินทาง','นักล่า','ผู้พิชิต','เจ้าแห่งดาว']
export function init(p){
 const g=p.prog
 g.book??={path:-1,tal:[0,0,0,0],fish:0,crop:0,seed:0,home:[],title:0,pet:{},runs:0,fest:-1}
 Object.assign(p,{roll:0,ultimate:0,hide:0,spirit:0,ward:0})
}
export function bonus(p){
 const b=p.prog.book
 const [a,d,h,m]=b.tal
 p.atk+=a*4+(b.path===0?20:0)
 p.def+=d*3+(b.path===3?20:0)
 p.maxHp+=h*50
 p.maxMp+=m*10
}
export function titles(p){
 return [true,p.prog.journal.kills>=100,p.prog.star.floor>=10,p.prog.star.rebirth>=1]
}
export function act(p,msg,c,now){
 const b=p.prog.book,g=p.prog,k=msg.k
 const fail=()=>c.notify(p,'ตรวจสอบเงื่อนไขและวัตถุดิบ')
 if(msg.a==='roll'){
   if(p.roll||p.frozen)return
   p.roll=4;p.ward=.45
   const dx=p.vector?.x??p.dir,dy=p.vector?.y||0
   p.x+=dx*145;p.y+=dy*145;c.keepInside(p)
   return
 }
 if(msg.a==='ultimate'){
   if(p.ultimate||b.path<0||p.lv<60||p.mp<20||p.frozen)return fail()
   const foes=c.enemiesOf(p).filter(q=>c.dist(p,q)<380).sort((a,z)=>c.dist(a,p)-c.dist(z,p))
   const team=[...c.players.values()].filter(q=>c.together(p,q)&&q.team===p.team&&c.dist(p,q)<400)
   if([0,5].includes(b.path)&&!foes.length)return fail()
   p.mp-=20;p.ultimate=18
   c.emit(p,{type:'stars',id:p.id,cls:p.cls,x:p.x,y:p.y})
   switch(b.path){
    case 0:p.hide=3;c.strike(p,foes[0],7,0,true);break
    case 1:for(const q of team){if(q.dead&&p.zone!==11)q.dead=0;if(!q.dead)c.heal(q,q.maxHp*.5)}break
    case 2:p.spirit=10;break
    case 3:for(const q of team)q.shield=Math.max(q.shield,6);for(const q of foes)c.strike(p,q,3,0,true);break
    case 4:p.spirit=15;break
    case 5:for(let i=0;i<6;i++)c.strike(p,foes[0],1.5,.5,true)
   }
   return
 }
 if(p.instance)return fail()
 switch(msg.a){
 case 'path':
   if(!Number.isInteger(k)||!paths[k]||p.lv<60||p.job<0||p.ultimate||p.spirit)return fail()
   b.path=k;break
 case 'talent':
   if(!Number.isInteger(k)||!talents[k]||b.tal[k]>=12||b.tal.reduce((a,v)=>a+v)>=Math.floor(p.lv/3))return fail()
   b.tal[k]++;break
 case 'reset':if(p.gold<50)return fail();p.gold-=50;b.tal.fill(0);break
 case 'fish':
   if(now<(b.next||0))return fail()
   b.next=now+30000;b.fish++;break
 case 'sow':if(b.seed||p.gold<5)return fail();p.gold-=5;b.seed=now+60000;break
 case 'harvest':if(!b.seed||now<b.seed)return fail();b.seed=0;b.crop+=3;break
 case 'cook':if(!b.fish||!b.crop||p.potions>96)return fail();b.fish--;b.crop--;p.potions+=3;g.food++;break
 case 'decor':
   if(!Number.isInteger(k)||!furniture[k])return fail()
   if(!b.home.includes(k)){if(p.gold<30)return fail();p.gold-=30;b.home.push(k)}
   b.hidden??=[]
   if(msg.toggle)b.hidden=b.hidden.includes(k)?b.hidden.filter(i=>i!==k):[...b.hidden,k]
   break
 case 'fest':
   if(b.fest===g.journal.day||g.journal.today<3)return fail()
   b.fest=g.journal.day;g.crystal+=3;p.gold+=150;break
 case 'title':if(!Number.isInteger(k)||!titles(p)[k])return fail();b.title=k;break
 case 'evolve':
   if(p.pet<0||!(g.pets[p.pet]>=10)||g.crystal<5||b.pet[p.pet])return fail()
   b.pet[p.pet]=1;g.crystal-=5;break
 default:return
 }
 c.attributes(p)
}
export function pulse(p,c,timer){
 for(const k of ['roll','ultimate','hide','ward'])p[k]=timer(p[k])
 if(p.spirit){
   const last=Math.ceil(p.spirit)
   p.spirit=timer(p.spirit)
   if(last!==Math.ceil(p.spirit)&&!p.dead){
     const foe=c.enemiesOf(p).find(q=>c.dist(p,q)<500)
     if(foe){
       const d=c.strike(p,foe,p.prog.book.path===2?1:1.5,0,true)
       if(p.prog.book.path===2)c.heal(p,d*.2)
     }
   }
 }
}
