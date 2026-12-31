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
 let y,asset
 function draw(text,x,baseline,size,bold,color){
  ctx.fillStyle=color
  ctx.font=(bold?'bold ':'')+size+'px Inter,Arial,sans-serif'
  ctx.fillText(text,x,baseline,515)
 }
 function start(){
  ctx.fillStyle='white';ctx.fillRect(0,0,596,842)
  ctx.fillStyle='#0b1c2f';ctx.fillRect(0,0,596,61)
  draw('IMD PICKS',40,37,17,true,'#58f1bc')
  draw(heading,185,36,12,true,'white')
  draw(asset,40,87,13,true,'#0a5176')
  draw('imdpicks.com   /   '+id.slice(0,12),40,819,9,false,'#415973')
  draw(String(images.length+1),532,819,10,true,'#415973')
  y=111
 }
 function finish(){
  if(images.length>=64)throw Error('Use native print for long documents')
  const url=canvas.toDataURL('image/jpeg',0.93)
  if(!url.startsWith('data:image/jpeg;'))throw Error('JPEG unavailable')
  images.push(Uint8Array.from(atob(url.split(',')[1]),ch=>ch.charCodeAt(0)))
 }
 function block(text,size=11,bold=false,color='#152b43'){
  const lineHeight=size*1.36
  function line(s){
   if(y>785){finish();start()}
   draw(s,40,y,size,bold,color)
   y+=lineHeight
  }
  const font=(bold?'bold ':'')+size+'px Inter,Arial,sans-serif'
  for(const part of text.split(/\r?\n/)){
   let current=''
   ctx.font=font
   for(const word of part.match(/\S+\s*/gu)||[]){
    if(current&&ctx.measureText(current+word).width>514){line(current);current='';ctx.font=font}
    if(ctx.measureText(word).width<=514)current+=word
    else for(const c of word){
     if(ctx.measureText(current+c).width>514){line(current);current='';ctx.font=font}
     current+=c
    }
   }
   if(current)line(current)
  }
  y+=5
 }
 for(const card of root.querySelectorAll('article')){
  asset=card.querySelector('small')?.textContent||ids.join(' · ')
  start()
  if(!card.matches('.sentiment'))block(card.textContent)
  else{
   block(card.querySelector('.row b').textContent)
   for(const el of card.querySelectorAll('.lead>div,.figures>div')){
    const value=el.querySelector('h2,strong')
    const color=card.matches('.sell')?'#b02f4c':card.matches('.buy')?'#00795e':'#935c00'
    block(el.querySelector('span').textContent+'   '+value.textContent,value.matches('h2')?16:11,true,color)
   }
   for(const el of card.querySelectorAll('h3,p,.brief,summary,footer')){
    const title=el.matches('h3,summary'),small=el.matches('.evidence p,footer')
    const copy=el.cloneNode(true)
    copy.querySelectorAll('br').forEach(br=>br.replaceWith('\n'))
    block(copy.textContent.trim(),title?12:small?9:11,title,title?'#0a5176':small?'#425875':'#152b43')
   }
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
