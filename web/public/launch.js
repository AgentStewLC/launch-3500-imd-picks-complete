;(()=>{
 const home=document.createElement('section')
 home.className='pick-launch'
 const words={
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
 let lang
 function show(){
  const target=document.querySelector('#main[data-page="home"]')
  if(!target){home.remove();return}
  if(home.parentNode!==target)target.prepend(home)
  const l=document.documentElement.lang||'en'
  if(l===lang)return
  lang=l
  const w=words[l]||words.en
  const fr=l==='fr'
  const cards=[
   ['sports','#/sports','#59e9b8',fr?'1 à 14 événements':'1–14 events','1–2 IMD'],
   ['crypto','./discover/#crypto','#ffc064',fr?'1 à 3 cryptos':'1–3 assets',w[6]],
   ['stocks','./discover/#stocks','#79c8ff',fr?'1 à 3 actions':'1–3 stocks',w[6]],
   ['pepe-run','https://pepe-casual-powers.launch-3500-imd-picks-complete.pages.dev/play/','#c496ff','PEPE RUN',fr?'Essai gratuit':'Free trial']
  ]
  const descriptions=l==='en'||l==='fr'||l==='pcm'||l==='en-NG'
  home.innerHTML=`<div class="launch-intro"><h1>${w[0]} <em>${w[1]}</em></h1></div>
  <div class="launch-grid">${cards.map(([asset,href,color,detail,price],i)=>`
   <a href="${href}" class="launch-tile" style="--tint:${color}" rel="noreferrer">
    <img src="./discover/${asset}.webp" alt="" fetchpriority="high">
    <div class="launch-detail"><span>${descriptions?detail:i===3?'PEPE RUN':'IMD PICKS'}</span>
    <h2>${w[i+2]}</h2><div><b>${!descriptions&&i===3?w[6]:price}</b><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></div></div>
   </a>`).join('')}</div>`
 }
 const watch=new MutationObserver(show)
 watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-page']})
 new MutationObserver(show).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
 show()
})()
