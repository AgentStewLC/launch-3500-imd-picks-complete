// Rasterize locally so browser fonts handle every report language, even offline
// once loaded. Only JPEG bytes and numeric offsets go into the PDF syntax.
function pdf(images){
 const parts=[],offsets=[0]
 let size=0
 function add(piece){parts.push(piece);size+=piece.length}
 function obj(id,body,stream){
  offsets[id]=size
  add(id+' 0 obj\n<< '+body+(stream?' /Length '+stream.length:'')+' >>\n')
  if(stream){add('stream\n');add(stream);add('\nendstream\n')}
  add('endobj\n')
 }
 add('%PDF-1.4\n')
 obj(1,'/Type /Catalog /Pages 2 0 R')
 obj(2,'/Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']')
 images.forEach((image,i)=>{
  const n=3+i*3
  obj(n,'/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R')
  obj(n+1,'/Type /XObject /Subtype /Image /Width 1488 /Height 2105 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',image)
  obj(n+2,'','q 595 0 0 842 0 0 cm /Im Do Q')
 })
 const start=size
 add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 for(const pos of offsets.slice(1))add(String(pos).padStart(10,'0')+' 00000 n \n')
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
 return new Blob(parts,{type:'application/pdf'})
}
export function downloadPDF(root,heading,category,ids,id){
 const canvas=document.createElement('canvas'),images=[]
 canvas.width=1488
 canvas.height=2105
 const ctx=canvas.getContext('2d')
 ctx.font='12px Inter,sans-serif'
 if(!ctx.measureText('IMD').width)throw Error('Use native print without canvas fonts')
 ctx.scale(2.5,2.5)
 const accent=category==='crypto'?'#ffbf58':'#82caff',white='#f4f8ff',muted='#b2c4d8'
 const font=(size,bold)=> (bold?'bold ':'')+size+'px Inter,Arial,sans-serif'
 const box=(x,y,w,h,r,fill)=>{
  ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()
 }
 function draw(text,x,baseline,size,bold,color,width=500){
  ctx.fillStyle=color;ctx.font=font(size,bold)
  ctx.fillText(text,x,baseline,width)
 }
 function lines(text,size,bold,width){
  ctx.font=font(size,bold)
  const result=[]
  for(const part of text.split(/\r?\n/)){
   let current=''
   for(const word of part.match(/\S+\s*/gu)||[]){
    if(current&&ctx.measureText(current+word).width>width){result.push(current);current=''}
    if(ctx.measureText(word).width<=width)current+=word
    else for(const c of word){
     if(ctx.measureText(current+c).width>width){result.push(current);current=''}
     current+=c
    }
   }
   if(current)result.push(current)
  }
  return result
 }
 function finish(){
  if(images.length>=64)throw Error('Use native print for long documents')
  const url=canvas.toDataURL('image/jpeg',0.93)
  if(!url.startsWith('data:image/jpeg;'))throw Error('JPEG unavailable')
  images.push(Uint8Array.from(atob(url.split(',')[1]),ch=>ch.charCodeAt(0)))
 }
 const cards=Array.from(root.querySelectorAll('article'))
 for(const [index,card] of cards.entries()){
  const structured=card.matches('.sentiment')
  const signal=!structured?accent:card.matches('.sell')?'#ff988d':card.matches('.hold')?'#ffd37a':'#63efb9'
  const ticker=card.dataset.symbol||(structured?ids[index]:ids.join(' • '))
  const company=card.querySelector('.stock-identity span')?.textContent
  let y
  function start(){
   box(0,0,596,843,0,'#070f1b')
   draw('IMD',27,33,16,true,white)
   draw('PICKS',61,33,16,true,'#58f1bc')
   draw(heading,155,32,10,true,muted,280)
   box(460,15,109,26,13,'#17283d')
   draw(structured?(index+1)+'  /  '+cards.length+'    •    '+ticker:'IMD SWARM',473,32,10,true,accent,84)
   box(24,55,547,739,21,signal)
   box(24,58,547,738,20,'#101c2c')
   draw(ticker,43,91,24,true,white,245)
   draw(card.querySelector('.row b')?.textContent||'',350,89,11,true,muted,195)
   draw('imdpicks.com    /    '+id.slice(0,12),28,822,9,false,muted)
   draw(String(images.length+1),548,822,10,true,accent)
   y=105
   if(company){
    for(const line of lines(company,16,true,505)){
     draw(line,43,y+11,16,true,accent,505)
     y+=20
    }
    y+=4
   }
  }
  function room(h){if(y+h>780){finish();start()}}
  function panel(label,text,shade=accent,size=10.5,fill='#17283d'){
   const lh=size*1.32,body=lines(text,size,false,480)
   const top=label?30:10
   while(body.length){
    room(top+lh*Math.min(2,body.length)+9)
    const rows=body.splice(0,Math.floor((780-y-top-9)/lh))
    const height=top+lh*rows.length+9
    box(40,y,515,height,11,fill)
    if(label)draw(label,54,y+18,11,true,shade,480)
    rows.forEach((line,i)=>draw(line,54,y+top+size+i*lh,size,false,white,482))
    y+=height+7
   }
  }
  function tiles(els,lead){
   if(!els.length)return
   const width=(515-8*(els.length-1))/els.length
   const items=els.map(el=>{
    const title=el.querySelector('span').textContent,value=el.querySelector('h2,strong').textContent
    const size=lead?19:value.length>22?10:13
    return {title,rows:lines(value,size,true,width-22),size}
   })
   const height=Math.max(...items.map(item=>34+item.size*1.22*item.rows.length))
   if(height>170){
    els.forEach(el=>panel(el.querySelector('span').textContent,el.querySelector('h2,strong').textContent))
    return
   }
   room(height)
   items.forEach(({title,rows,size},i)=>{
    const x=40+i*(width+8)
    box(x,y,width,height,11,lead&&i===0?signal:'#091421')
    draw(title,x+11,y+17,9,true,lead&&i===0?'#112033':muted,width-22)
    rows.forEach((row,j)=>draw(row,x+11,y+23+size+j*size*1.22,size,true,lead?(i===0?'#07171f':signal):accent,width-22))
   })
   y+=height+7
  }
  start()
  if(!structured)panel('IMD SWARM',card.textContent)
  else{
   const lead=[...card.querySelectorAll('.lead>div')]
   tiles(lead.slice(0,2),true)
   panel(card.querySelector('h3').textContent,card.querySelector('h3+p').textContent,signal)
   const figures=[...card.querySelectorAll('.figures>div')]
   for(let i=0;i<figures.length;i+=3)tiles(figures.slice(i,i+3),false)
   panel(lead[2].querySelector('span').textContent,lead[2].querySelector('strong').textContent,'#ffd37a',10)
   for(const brief of card.querySelectorAll(':scope>.brief')){
    panel(brief.querySelector('b').textContent,brief.lastChild.textContent.trim(),accent,10)
   }
   const evidence=card.querySelector('details'),[ref,sources]=evidence.querySelectorAll('p')
   const split=el=>{const copy=el.cloneNode(true);copy.querySelectorAll('br').forEach(br=>br.replaceWith('\n'));return copy.textContent.trim()}
   panel(evidence.querySelector('summary').textContent,[split(ref).replace('\n','    •    '),...[...evidence.querySelectorAll('.brief')].map(el=>el.textContent.trim())].join('\n'),accent,9.4,'#0b1523')
   panel('',split(sources),accent,8.2,'#0b1523')
   const note=lines(card.querySelector('footer').textContent,8.6,false,505)
   room(note.length*11+4)
   for(const row of note){draw(row,45,y+10,8.6,false,muted);y+=11}
  }
  finish()
 }
 if(!images.length)throw Error('Empty report')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(pdf(images))
 a.download='IMD-PICKS-'+category+'-'+ids.join('-').replace(/[^a-z0-9._-]/gi,'_').slice(0,70)+'-'+id.slice(2,10)+'.pdf'
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}

