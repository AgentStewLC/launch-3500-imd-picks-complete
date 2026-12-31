;(()=>{
 const home=document.createElement('section')
 home.className='pick-launch'
 const words={
 de:['Wähle deine','Kategorie','Sport','Krypto','Aktien','Spiele','Vorschau'],
 pcm:['Pick your','category','Sports','Crypto','Stocks','Games','Preview'],
 en:['Choose your','category','Sports','Crypto','Stocks','Games','Preview'],
 fr:['Choisis ta','catégorie','Sports','Crypto','Actions','Jeux','Aperçu'],
 es:['Elige tu','categoría','Deportes','Cripto','Acciones','Juegos','Avance'],
 ru:['Выберите','категорию','Спорт','Крипто','Акции','Игры','Превью'],
 ja:['カテゴリーを','選択','スポーツ','暗号資産','株式','ゲーム','プレビュー'],
 zh:['选择','类别','体育','加密货币','股票','游戏','预览'],
 pt:['Escolha a','categoria','Esportes','Cripto','Ações','Jogos','Prévia'],
 it:['Scegli la','categoria','Sport','Cripto','Azioni','Giochi','Anteprima'],
 th:['เลือก','หมวดหมู่','กีฬา','คริปโต','หุ้น','เกม','ตัวอย่าง'],
 hi:['श्रेणी','चुनें','खेल','क्रिप्टो','शेयर','गेम','पूर्वावलोकन']
 }
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 let enabled=!motion.matches&&!navigator.connection?.saveData
 try{enabled=enabled&&sessionStorage.getItem('imd.motion')!=='off'}catch{}
 let lang
 function playback(){
  const control=home.querySelector('button')
  if(!control)return
  const fr=lang==='fr'
  const label=IMDlocale.t(enabled?'Pause animations':'Play animations',enabled?(fr?'Pause des animations':'Pause animations'):(fr?'Lire les animations':'Play animations'),lang)
  control.setAttribute('aria-label',label)
  control.title=label
  control.textContent=enabled?'Ⅱ':'▶'
  for(const video of home.querySelectorAll('video')){
   if(!enabled||document.hidden||!home.isConnected){video.pause();continue}
   if(!video.src)video.src=video.dataset.src
   video.muted=true
   video.play().catch(()=>{})
  }
 }
 document.addEventListener('visibilitychange',playback)
 window.addEventListener('pageshow',playback)
 motion.addEventListener('change',()=>{if(motion.matches){enabled=false;playback()}})
 function show(){
  const target=document.querySelector('#main[data-page="home"]')
  if(!target){if(home.isConnected)home.remove();if(lang){playback();lang=null}return}
  if(home.parentNode!==target){target.prepend(home);playback()}
  const l=document.documentElement.lang||'en'
  if(l===lang)return
  lang=l
  const w=words[l]||words.en
  const fr=l==='fr'
  const cards=[
   ['sports','#/sports','#59e9b8',IMDlocale.t('1–14 events','1 à 14 événements',l),'1–2 IMD'],
   ['crypto','./discover/#crypto','#ffc064',IMDlocale.t('1–3 assets','1 à 3 cryptos',l),'1 IMD'],
   ['stocks','./discover/#stocks','#79c8ff',IMDlocale.t('1–3 stocks','1 à 3 actions',l),'1 IMD'],
   ['pepe-run','https://play.imdpicks.com/play/','#c496ff','PEPE RUN',IMDlocale.t('Free play','Jeu gratuit',l)]
  ]
  const descriptions=true
  home.innerHTML=`<div class="launch-intro"><h1>${w[0]} <em>${w[1]}</em></h1><button type="button" class="launch-motion"></button></div>
  <div class="launch-grid">${cards.map(([asset,href,color,detail,price],i)=>`
   <a href="${href}" class="launch-tile" style="--tint:${color}" rel="noreferrer">
    <img src="./discover/${asset}.webp" alt="" fetchpriority="high">
    <video muted loop playsinline aria-hidden="true" preload="none" data-src="./discover/${i===0?'ice':i===3?'arcade':asset}.mp4"></video>
    <div class="launch-detail"><span>${descriptions?detail:i===3?'PEPE RUN':'IMD PICKS'}</span>
    <h2>${w[i+2]}</h2><div><b>${price}</b><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></div></div>
   </a>`).join('')}</div>`
  home.querySelector('button').onclick=()=>{
   enabled=!enabled
   try{sessionStorage.setItem('imd.motion',enabled?'on':'off')}catch{}
   playback()
  }
  playback()
 }
 const watch=new MutationObserver(show)
 watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-page']})
 new MutationObserver(show).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
 show()
})()
