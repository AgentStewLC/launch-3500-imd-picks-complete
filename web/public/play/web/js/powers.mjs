// [atlas name, English, French, charges per run, manual only (others also have automatic assists)]
export const powers=[
 ['Classic','Original rules · Weekly board','Règles classiques · Classement',0],
 ['Ninja','Smoke bomb · Dodge a hit and phase for 1 second','Fumigène · Évite un choc et traverse pendant 1 s',1],
 ['Cyber','Auto crouch under flying obstacles','Esquive automatique des obstacles volants',4],
 ['Illuminati','Third eye · Erase every third obstacle','Troisième œil · Efface un obstacle sur trois',3],
 ['Dragon','Fireball · Burn the next obstacle','Boule de feu · Brûle le prochain obstacle',3,true],
 ['Pirate','Cannon · Blast a wide barrier','Canon · Détruit un obstacle large',3],
 ['Astronaut','Jetpack · Boost again while falling','Réacteur · Rebondis pendant la descente',3,true],
 ['Viking','Axe · Smash small barriers','Hache · Brise les petits obstacles',4],
 ['Wizard','Poof! Shrink tall barriers into small ones','Pouf! Réduit les grands obstacles',4],
 ['Punk','Stage dive · Duck to smash small barriers','Plongeon · Baisse-toi pour casser les petits obstacles',5],
 ['Zombie','Extra life · Rise after a crash','Vie de plus · Reviens après un choc',1],
 ['Pharaoh','Curse · Vanish flying obstacles','Malédiction · Efface les obstacles volants',3],
 ['Knight','Shield · Block a ground hit','Bouclier · Bloque un choc au sol',2],
 ['Robot','Autopilot · Jump small barriers for you','Pilote auto · Saute les petits obstacles',4],
 ['Skater','Kickflip · Tap jump for a full leap','Kickflip · Un toucher suffit pour un saut complet',5],
 ['Magma','Lava · Melt ground obstacles for 4 seconds','Lave · Fait fondre les obstacles au sol pendant 4 s',2,true],
 ['Frost','Ice tunnel · Narrow wide barriers','Tunnel de glace · Rétrécit les obstacles larges',5],
 ['Phantom','Ghost · Turn invisible and phase for 2.5 seconds','Fantôme · Deviens invisible et traverse pendant 2,5 s',2,true],
 ['Diamond','Prism · Save one crash per 150 m zone','Prisme · Évite un choc par zone de 150 m',2],
 ['Tycoon','Buyout · Skip two obstacles, starting at number five','Rachat · Saute deux obstacles à partir du cinquième',2],
 ['Samurai','Katana · Cut tall barriers while airborne','Katana · Tranche les grands obstacles en sautant',4]
]
// A manual command spends from the same pool as the original automatic assist.
const commands=[
 [],['Smoke · 1s','Fumée · 1 s'],['Slide · 1s','Glissade · 1 s'],['Erase next','Effacer le prochain'],
 ['Fireball','Boule de feu'],['Cannon','Canon'],['Jet jump','Saut propulsé'],['Axe throw','Lancer de hache'],
 ['Shrink or vanish','Réduire ou effacer'],['Stage dive','Plongeon'],['Sacrifice life','Sacrifier la vie'],
 ['Curse','Malédiction'],['Clear ground','Dégager le sol'],['Auto jump','Saut auto'],['Kickflip','Kickflip'],
 ['Lava · 4s','Lave · 4 s'],['Freeze or shatter','Geler ou briser'],['Ghost · 2.5s','Fantôme · 2,5 s'],
 ['Prism','Prisme'],['Buyout','Rachat'],['Katana','Katana']
]
export const command=(id,tr)=>tr(...commands[id])
const strikes=new Set([3,4,5,7,8,9,10,11,12,16,18,19,20])
const resize=(s,o)=>({...s,obstacles:s.obstacles.map(x=>x===o?
 {...o,kind:'ground_small',widthPx:24,heightPx:30}:x)})
const remove=(s,target)=>({...s,obstacles:s.obstacles.filter(o=>o!==target)})
export function casualRun(engine,id,flash=()=>{}){
 if(!Number.isInteger(id)||id<0||id>20)throw Error('Invalid casual skin')
 if(!id)return engine
 let charges=powers[id][3],zone=-1,jump=0,duck=0,flip=false,until=0,queued=false
 function emit(s,target,impact=false){
  flash({tick:s.tick,mm:s.distanceMm,height:s.heightPx,impact,
   x:target?target.xMm/20+target.widthPx/2:null,
   y:target?target.bottomPx+target.heightPx/2:null})
 }
 function use(s,span=0,target){charges--;until=s.tick+span;emit(s,target)}
 return {
  get charges(){return charges},
  remaining(s){return Math.max(0,until-s.tick)},
  get queued(){return queued},
  zoneLocked(s){return id===18&&zone===Math.floor(s.distanceMm/150000)},
  activate(s){
   if(!s?.alive||queued||!charges||s.tick<until||this.zoneLocked(s))return false
   queued=true;return true
  },
  stepRun(s,b){
   if(!s.alive)return s
   const before=charges
   if(queued){
    if(id===17||id===15||id===1||id===2){
     use(s,id===17?150:id===15?240:60)
    }else if(strikes.has(id)&&s.tick>0){
     const target=s.obstacles.find(o=>o.xMm+o.widthPx*20> -640&&o.xMm<16000&&(id!==12||o.kind!=='overhead'))
     if(target){
      use(s,0,target)
      if(id===18)zone=Math.floor(s.distanceMm/150000)
      const shrink=(id===8||id===16)&&['ground_tall','ground_wide'].includes(target.kind)
      s=shrink?resize(s,target):remove(s,target)
     }
    }else if(id===6){
     if(!s.airborne){if(!(s.prevButtons&1))jump=16;else b=0}
     else if(s.vyQ8<0){
      use(s)
      const boost=Math.min(1750,Math.floor(Math.sqrt(Math.max(0,25500-s.yQ8)*240)))
      s={...s,vyQ8:boost};jump=16
     }
    }else if((id===13||id===14)&&!s.airborne){
     if(s.prevButtons&1)b=0
     else{use(s);jump=16;flip=id===14}
    }
    if(before!==charges)queued=false
   }
   const next=s.obstacles.find(o=>o.xMm+o.widthPx*20> -640)
   const near=next&&next.xMm<s.speedMmPerSec*0.22
   const canAuto=before===charges&&!queued&&s.tick>=until
   if(id===2&&s.tick<until)b=2
   if(canAuto&&id===2&&near&&next.kind==='overhead'&&(charges||duck===next.id)){
    if(duck!==next.id){use(s);duck=next.id}
    b=2
   }
   if(canAuto&&id===13&&charges&&near&&next.kind==='ground_small'&&!s.airborne&&!(s.prevButtons&1)){
    use(s);jump=16
   }
   if(jump>0){b=1;jump--}
   if(id===14){
    if(!s.airborne&&!jump)flip=false
    if(canAuto&&s.airborne&&s.vyQ8>768&&!(b&3)&&!flip&&charges){use(s);flip=true}
    if(flip&&s.vyQ8>0&&!(b&2))b|=1
   }
   if(canAuto&&charges&&s.tick&&next&&next.xMm<7300){
    const {kind:k,id:n}=next
    const erase=(id===5&&k==='ground_wide')||(id===7&&k==='ground_small')||
     (id===11&&k==='overhead')||(id===3&&n%3===0)||(id===9&&k==='ground_small'&&(b&2)&&near)||
     (id===19&&n>=5)||(id===20&&k==='ground_tall'&&s.airborne&&near)
    const shrink=(id===8&&k==='ground_tall')||(id===16&&k==='ground_wide')
    if(erase||shrink){
     use(s,0,next)
     s=erase?remove(s,next):resize(s,next)
    }
   }
   const after=engine.stepRun(s,b)
   if(after.alive)return after
   const hit=after.obstacles.find(o=>o.id===after.killedBy)
   const current=Math.floor(after.distanceMm/150000)
   const active=s.tick<until&&([1,17].includes(id)||(id===15&&hit?.kind!=='overhead'))
   const rescue=canAuto&&charges>0&&(id===1||id===10||(id===12&&hit?.kind!=='overhead')||(id===18&&zone!==current))
   if(hit&&(active||rescue)){
    if(!active){use(s,id===1?60:0);zone=current}
    else emit(after,hit,true)
    return engine.stepRun({...s,obstacles:s.obstacles.filter(o=>o.id!==hit.id)},b)
   }
   return after
  }
 }
}
