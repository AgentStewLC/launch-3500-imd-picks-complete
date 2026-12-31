;(()=>{
 const mode=document.currentScript.dataset.area
 const sport=mode==='sports',game=mode==='games'
 const market=mode==='markets'?'':'https://imdpicks.com/discover/'
 const links=[sport?'#/sports':'https://imdpicks.com/#/sports',market+'#crypto',market+'#stocks',game?'#play':'https://pepe-casual-powers.launch-3500-imd-picks-complete.pages.dev/play/']
 const names={
 de:['Sport','Krypto','Aktien','Spiele','Mehr','Vorschau'],
 nl:['Sport','Crypto','Aandelen','Spellen','Meer','Voorbeeld'],
 pcm:['Sports','Crypto','Stocks','Games','More','Preview'],
 en:['Sports','Crypto','Stocks','Games','More','Preview'],
 fr:['Sports','Crypto','Actions','Jeux','Plus','Aperçu'],
 es:['Deportes','Cripto','Acciones','Juegos','Más','Avance'],
 ru:['Спорт','Крипто','Акции','Игры','Ещё','Превью'],
 ja:['スポーツ','暗号資産','株式','ゲーム','その他','プレビュー'],
 zh:['体育','加密货币','股票','游戏','更多','预览'],
 pt:['Esportes','Cripto','Ações','Jogos','Mais','Prévia'],
 it:['Sport','Cripto','Azioni','Giochi','Altro','Anteprima'],
 th:['กีฬา','คริปโต','หุ้น','เกม','เพิ่ม','ตัวอย่าง'],
 hi:['खेल','क्रिप्टो','शेयर','गेम','और','पूर्वावलोकन']
 }
 const paths=[
 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H3q0 6 5 6m9-6h4q0 6-5 6m-4 2v6m-4 0h8',
 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10M8 5l9 5',
 'M3 20h18M5 16v-3m6 3V9m6 7v-5M3 10l6-5 5 2 6-5m-5 0h5v5',
 'M7 6h10q4 0 5 11-1 5-6-2H8q-5 7-6 2Q3 6 7 6ZM6 10.5h4M8 8.5v4M16 11h.1M18 9h.1'
 ]
 const colors=['#5ceab1','#ffbb52','#77c4ff','#bf9aff']
 const bar=document.createElement('nav')
 bar.className='imd-categories'
 bar.setAttribute('aria-label','IMD PICKS')
 const desktop=matchMedia('(min-width:1280px)')
 function place(){
  const head=document.querySelector('header')
  if(!head)return false
  if(sport){
   const nav=head.querySelector('.nav'),mobile=document.querySelector('#root>.mnav')
   if(!nav||!mobile)return false
   if(desktop.matches)nav.before(bar)
   else mobile.before(bar)
  }else head.after(bar)
  return true
 }
 function draw(){
  const lang=document.documentElement.lang
  const labels=names[lang]||names.en
  const active=game?3:sport?(/^#\/(sports|live|request|stake|picks)/.test(location.hash)?0:-1):location.hash.startsWith('#crypto')?1:location.hash.startsWith('#stocks')?2:-1
  bar.innerHTML=links.map((href,i)=>`<a href="${href}" rel="noreferrer" class="imd-cat"${i===active?' aria-current="page"':''}><svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="${colors[i]}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[i]}"/></svg><span>${labels[i]}</span></a>`).join('')
  if(game)bar.querySelector('[aria-current]').onclick=e=>{e.preventDefault();document.querySelector('#play')?.scrollIntoView()}
  if(!sport)return
  const items=[...document.querySelectorAll('#root>.mnav a')].filter(a=>a.hash!=='#/sports')
  const more=document.createElement('details')
  more.innerHTML='<summary>'+labels[4]+' <span aria-hidden="true">⌄</span></summary><div></div>'
  for(const a of items){
   const copy=a.cloneNode(true)
   if(desktop.matches&&['#/picks','#/mine'].includes(a.hash))bar.append(copy)
   else more.lastElementChild.append(copy)
  }
  bar.append(more)
  document.documentElement.classList.add('imd-has-tabs')
 }
 function close(focus=false){
  const menu=bar.querySelector('details[open]')
  if(!menu)return
  menu.open=false
  if(focus)menu.firstElementChild.focus()
 }
 function start(){
  if(!place())return false
  draw()
  const refresh=()=>requestAnimationFrame(draw)
  desktop.addEventListener('change',()=>{place();draw()})
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  window.addEventListener('hashchange',refresh)
  document.addEventListener('click',e=>{if(!e.target.closest('.imd-categories summary'))close()})
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close(true)})
  document.addEventListener('focusin',e=>{if(!bar.contains(e.target))close()})
  return true
 }
 if(!start()){
  const watch=new MutationObserver(()=>{if(start())watch.disconnect()})
  watch.observe(document.body,{childList:true,subtree:true})
 }
})()
