// Visual state only. Ages use simulation ticks, so pausing also freezes the effects.
const colors=['','#c2bbff','#39faff','#baff56','#ff6925','#ffbf55','#51eaff','#9ed5ff','#da79ff','#ff528f','#9fff5a','#ffd24f','#6cbeff','#38ffb7','#ffcb48','#ff4b19','#67eaff','#c28aff','#7cffff','#ffd548','#ff4567']
const tau=Math.PI*2
export function drawPowers(c,v,reduced,front,ground){
 const id=v.skinId,t=v.tick,X=front-16,Y=ground-v.heightPx-(v.ducking?12:23)
 const ink=colors[id],white='#fffde6',dark='#121730'
 if(!ink)return
 c.save()
 const dot=(x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
 const path=(pts,color,w=0)=>{
  c.beginPath();c.moveTo(pts[0],pts[1])
  for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1])
  if(w){c.strokeStyle=color;c.lineWidth=w;c.stroke()}else{c.fillStyle=color;c.fill()}
 }
 const line=(x,y,a,b,col,w)=>path([x,y,a,b],col,w)
 const star=(x,y,r,col)=>path([x-r,y,x-2,y-2,x,y-r*1.4,x+2,y-2,x+r,y,x+2,y+2,x,y+r*1.4,x-2,y+2],col)
 const ring=(x,y,r,col,w=2,start=0,end=tau)=>{
  c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.arc(x,y,r,start,end);c.stroke()
 }
 c.lineJoin='round'
 if(v.powerTicks>0){
  const phase=reduced?0:t/7
  if(id===15){
   for(let i=0;i<14;i++){
    const x=X+38-i*8,h=(10+9*Math.sin(i*5+phase))*(1-i/17)
    path([x-7,ground,x-4,ground-8-h,x+7,ground],ink)
    path([x-4,ground,x,ground-6-h/2,x+4,ground],'#ffdc42')
   }
  }else{
   for(let i=1;i<=4;i++){
    c.globalAlpha=(5-i)*0.115
    const x=X-i*16,y=Y+Math.sin(phase-i)*4
    if(id===1)dot(x,y,11+i*2,'#c3c8dc')
    else{
     path([x-12,y+14,x-12,y,x+12,y,x+12,y+14,x+6,y+9,x,y+14,x-6,y+9],ink)
     dot(x,y,12,ink);dot(x+4,y-2,2,dark);dot(x+9,y-2,2,dark)
    }
   }
   c.globalAlpha=1
   for(let i=0;i<3;i++){
    const a=phase+i*tau/3
    ring(X,Y,32,ink,2,a,a+1.6);star(X+32*Math.cos(a),Y+32*Math.sin(a),5,white)
   }
  }
 }
 for(const e of v.bursts){
  const age=t-e.tick
  if(age<0||age>=40)continue
  const p=reduced?0.32:age/40
  const sx=X+12,sy=ground-e.height-22
  const tx=e.x==null?X:Math.max(X,front+e.x-(v.distanceMm-e.mm)/20)
  const ty=e.y==null?Y:ground-e.y
  const a=Math.min(1,(40-age)/12)
  c.globalAlpha=a
  if(reduced){star(X+23,Y-22,9,ink);if(e.x!=null)ring(tx,ty,16,ink);continue}
  if(!e.impact){
   switch(id){
    case 1:
     for(let i=0;i<8;i++){c.globalAlpha=a*.55;dot(X-12+Math.cos(i*2)*p*62,Y+Math.sin(i*2)*p*43,10+p*7,i%2?dark:ink)}
     break
    case 2:
     for(let i=0;i<3;i++){const y=Y-46+i*12+p*16;path([X-15,y,X,y+8,X+15,y],ink,4)}
     break
    case 3:
     path([tx-24,ty+16,tx,ty-24,tx+24,ty+16,tx-24,ty+16],ink,3)
     dot(tx,ty+3,9,white);dot(tx,ty+3,5,dark);line(X,Y-22,tx,ty,ink,1);break
    case 4: case 5:{
     const u=Math.min(1,p*2.8),x=sx+(tx-sx)*u,y=sy+(ty-sy)*u-(id===5?Math.sin(u*Math.PI)*42:0)
     if(u<1){
      if(id===4){
       path([x-64,y+5,x-29,y-5,x-42,y-12,x,y-13,x,y+13],ink)
       dot(x,y,14,ink);dot(x+2,y,10,'#ffca31');dot(x+5,y,6,white)
      }else{dot(x,y,12,dark);ring(x,y,12,ink);dot(x+3,y-4,3,white);dot(sx,sy,12*(1-u),'#ada6ae')}
      continue
     }
     ring(tx,ty,8+(p-.35)*46,ink,4);star(tx,ty,22*(1-p),white);break
    }
    case 6:
     for(const x of [X-13,X-2]){
      const y=ground-v.heightPx-6
      path([x-6,y,x-7,y+45*(1-p),x+6,y],ink);line(x,y,x-3,y+24*(1-p),white,4)
     }break
    case 7:{
     const x=tx,y=ty-14+p*20
     line(x-18,y+20,x+10,y-12,'#ad6439',6)
     path([x-6,y-8,x+8,y-18,x+21,y-2,x+10,y+9],ink);break
    }
    case 8:
     for(let i=0;i<5;i++)star(tx+Math.cos(i*5+p*7)*32*(1-p),ty+Math.sin(i*5+p*7)*32*(1-p),8,ink)
     break
    case 9:
     path([tx-12,ty-33,tx+4,ty-5,tx-3,ty-5,tx+14,ty+17,tx+6,ty-12,tx+11,ty-12],ink);break
    case 10:{
     const y=Y-26-24*p
     dot(X-6,y,8,ink);dot(X+6,y,8,ink);path([X-13,y+4,X,y+17,X+13,y+4],ink)
     line(X-5,y+3,X+5,y+3,dark,3);line(X,y-2,X,y+8,dark,3);break
    }
    case 11:
     ring(tx,ty-12,10,ink,4);line(tx,ty-2,tx,ty+23,ink,4);line(tx-14,ty+3,tx+14,ty+3,ink,4);break
    case 12:
     path([X+6,Y-23,X+23,Y-30,X+40,Y-23,X+37,Y+5,X+23,Y+19,X+9,Y+5,X+6,Y-23],ink,4)
     star(X+23,Y-6,11,white);break
    case 13:
     for(let i=0;i<3;i++){const y=Y+29+i*9;path([X-13,y,X,y-7,X+13,y],ink,3)}break
    case 14:{
     const y=ground-v.heightPx+3
     line(X-22,y,X+22,y,ink,3+4*Math.abs(Math.cos(p*tau)))
     for(const x of [X-14,X+14])dot(x,y+6*Math.cos(p*tau),3,white)
     break
    }
    case 15:ring(X,Y,26+20*p,ink,4,0,Math.PI);break
    case 16:
     for(let i=0;i<6;i++)line(tx,ty,tx+22*Math.cos(i*tau/6),ty+22*Math.sin(i*tau/6),ink,3)
     break
    case 17:ring(X,Y,24+32*p,ink,2);break
    case 18:
     for(let i=0;i<3;i++){
      const r=34+i*5
      path([X-r,Y,X,Y-r,X+r,Y,X,Y+r,X-r,Y],['#ff80d0',ink,white][i],2)
     }break
    case 19:
     for(let i=-1;i<=1;i++){
      const y=ty-42*p+Math.abs(i)*9,x=tx+i*20
      dot(x,y,10,'#b56308');dot(x,y-2,9,ink);line(x,y-7,x,y+3,white,3)
     }break
    case 20:
     path([tx-44,ty+31,tx+39,ty-36,tx+5,ty],ink)
     line(tx-32,ty+23,tx+39,ty-36,white,3);break
   }
  }
  // Short-lived pixel debris, held in world coordinates on obstacle hits.
  for(let i=0;i<12;i++){
   const r=12+p*(24+(i*17)%37),angle=i*2.4
   c.globalAlpha=a*(1-p)
   c.fillStyle=i%3?ink:white
   c.fillRect(Math.round(tx+Math.cos(angle)*r),Math.round(ty+Math.sin(angle)*r-24*p+32*p*p),4,4)
  }
 }
 c.restore()
}
