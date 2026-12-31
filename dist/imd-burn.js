(()=>{
 const host=document.createElement('section'),shadow=host.attachShadow({mode:'open'});host.id='imd-burn'
 host.style.cssText='display:block;width:100%;margin:16px auto;max-width:1240px'
 let snapshot,busy=false,last=0,failed=false,lang=''
 const fmt=(value,fr,exact=false)=>{
  if(value==null)return '—'
  const raw=exact?BigInt(value):(BigInt(value)+50000000000000n)/100000000000000n*100000000000000n,unit=10n**18n
  const digits=String(raw%unit).padStart(18,'0').replace(/0+$/,'')
  return (raw/unit).toLocaleString(IMDlocale.region(lang))+(digits?new Intl.NumberFormat(IMDlocale.region(lang)).formatToParts(1.1).find(p=>p.type==='decimal').value+digits:'')
 }
 function draw(){
  const fr=lang.startsWith('fr'),t=(a,b)=>IMDlocale.t(a,b,lang)
  const x=snapshot
  const label=failed?t('Update unavailable','Actualisation indisponible'):x?t('Finalized','Finalisé'):t('Checking Ethereum…','Lecture d’Ethereum…')
  const stamp=x?new Date(x.at).toLocaleString(IMDlocale.region(lang),{dateStyle:'short',timeStyle:'short'}):''
  shadow.innerHTML=`<style>
  *{box-sizing:border-box}article{background:linear-gradient(105deg,#271b1a,#0c1826 46%,#0b2126);border:1px solid #334153;border-radius:18px;color:#f6fafc;font:14px/1.4 Inter,system-ui;padding:16px 22px}
  header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  header{font-weight:800;letter-spacing:.12em;font-size:12px;color:#ffbc74}small,footer{font-size:12px;font-weight:450;letter-spacing:normal;color:#bbcad8}
  div{display:grid;grid-template-columns:1fr 1fr;margin:12px 0;gap:18px}section+section{border-left:1px solid #ffffff29;padding-left:22px}
  b{display:block;color:#ffb66c;font-size:clamp(18px,2.6vw,32px);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
  section+section b{color:#63ead1}a{color:#c6eafa}svg{vertical-align:middle;margin-right:5px}
  @media(max-width:590px){article{padding:14px}div{grid-template-columns:1fr;gap:9px}section+section{padding:9px 0 0;border-left:0;border-top:1px solid #ffffff29}}
  </style><article><header><span><svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true"><path fill="#ff8048" d="M8 0Q17 5 15 12L18 9Q20 22 9 22Q-3 21 1 9L4 12Q3 7 8 0"/><path fill="#ffe489" d="M9 10Q17 19 9 22Q2 20 9 10"/></svg>${t('IMD BURN TRACKER','IMD BRÛLÉS')}</span><small>${label} ${stamp}</small></header>
  <div><section>${x?.gameActive?t('IMD PICKS + game','IMD PICKS + jeu'):t('IMD PICKS checkout','Achats IMD PICKS')}<b>${fmt(x?.picks,fr)} IMD</b></section>
  <section>${t('Ethereum · Total IMD burned','Ethereum · Total des IMD brûlés')}<b title="${fmt(x?.network,fr,true)} IMD">${fmt(x?.network,fr)} IMD</b></section></div>
  <footer>${t('IMD sent to the burn address is permanently out of circulation. The Ethereum total includes IMD PICKS.','Les IMD brûlés sont définitivement retirés de la circulation. Le total Ethereum inclut IMD PICKS.')}${x?`<a href="https://etherscan.io/block/${x.block}" target="_blank" rel="noopener noreferrer">Ethereum #${x.block} ↗</a>`:''}</footer>${x?`<details style="margin-top:6px;font-size:12px;color:#bbcad8;overflow-wrap:anywhere"><summary style="cursor:pointer">${t('Exact amounts','Montants exacts')}</summary>IMD PICKS · ${fmt(x.picks,fr,true)} IMD<br>Ethereum · ${fmt(x.network,fr,true)} IMD</details>`:''}</article>`
 }
 async function update(){
  if(document.hidden)return
  const anchor=document.querySelector('.pick-launch,.arena-cover,main>.cards')
  if(!anchor){host.remove();return}
  if(host.previousElementSibling!==anchor)anchor.after(host)
  const next=document.documentElement.lang||'en'
  if(next!==lang){lang=next;draw()}
  if(busy||Date.now()-last<60000)return
  busy=true;last=Date.now()
  try{
   const r=await fetch('/api/swarm/burns',{signal:AbortSignal.timeout(13000)})
   if(!r.ok)throw Error()
   const v=await r.json()
   if(![v.picks,v.network].every(n=>typeof n==='string'&&/^\d{1,78}$/.test(n))||!Number.isSafeInteger(v.block)||!Number.isSafeInteger(v.at)||Date.now()-v.at>3660000||v.block<(snapshot?.block||0))throw Error()
   snapshot=v;failed=false
  }catch{failed=true}
  finally{busy=false;draw()}
 }
 update();setInterval(update,2000);document.addEventListener('visibilitychange',update)
})()
