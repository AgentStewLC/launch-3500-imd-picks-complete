// Featured identities, with other US listings checked separately.
export const assets={
 crypto:{
 BTC:'Bitcoin',ETH:'Ethereum',SOL:'Solana',XRP:'XRP Ledger',ADA:'Cardano',DOGE:'Dogecoin',SHIB:'Shiba Inu',PEPE:'Pepe',
 AVAX:'Avalanche',LTC:'Litecoin',DOT:'Polkadot',BNB:'BNB Chain',TRX:'TRON',BCH:'Bitcoin Cash',
 SUI:'Sui',NEAR:'NEAR Protocol',XLM:'Stellar',HBAR:'Hedera',ATOM:'Cosmos Hub',ALGO:'Algorand',
 APT:'Aptos',ICP:'Internet Computer',FIL:'Filecoin',ETC:'Ethereum Classic',ZEC:'Zcash',XMR:'Monero',LINK:'Chainlink',AAVE:'Aave',UNI:'Uniswap',ARB:'Arbitrum',OP:'Optimism',INJ:'Injective',POL:'Polygon Ecosystem Token',RENDER:'Render Network',ONDO:'Ondo Finance',TAO:'Bittensor',HYPE:'Hyperliquid',CRV:'Curve DAO',LDO:'Lido DAO',RUNE:'THORChain',GRT:'The Graph',QNT:'Quant',VET:'VeChain',XDC:'XDC Network',ALPH:'Alephium',SEI:'Sei',TON:'Toncoin',KAS:'Kaspa'
 },
 stocks:{
 NVDA:'NVIDIA',AAPL:'Apple',TSLA:'Tesla',MSFT:'Microsoft',GOOGL:'Alphabet A',AMZN:'Amazon',
 META:'Meta Platforms',AMD:'Advanced Micro Devices',NFLX:'Netflix',COIN:'Coinbase',INTC:'Intel',PLTR:'Palantir',
 AVGO:'Broadcom',QCOM:'Qualcomm',MU:'Micron Technology',ADBE:'Adobe',CSCO:'Cisco',SHOP:'Shopify',
 COST:'Costco',SBUX:'Starbucks',PEP:'PepsiCo',ABNB:'Airbnb',PYPL:'PayPal',MSTR:'Strategy'
 }
}
export const groups={
 crypto:[
 ['Memecoins','Memecoins','DOGE SHIB PEPE'],
 ['Payments','Paiements','BTC XRP LTC XLM BCH DOGE ZEC XMR'],
 ['Smart contracts','Contrats intelligents','ETH SOL ADA AVAX BNB TRX SUI NEAR HBAR ALGO APT ICP ETC'],
 ['Infrastructure','Infrastructure','DOT ATOM FIL LINK AAVE UNI ARB OP INJ POL RENDER ONDO TAO HYPE CRV LDO RUNE GRT QNT VET XDC ALPH SEI TON KAS']
 ],
 stocks:[
 ['Tech','Tech','AAPL MSFT GOOGL PLTR ADBE CSCO'],
 ['Chips','Puces','NVDA AMD INTC AVGO MU QCOM'],
 ['Consumer','Consommation','AMZN TSLA SHOP COST SBUX PEP ABNB'],
 ['Media','Médias','META NFLX'],
 ['Finance & crypto','Finance et crypto','COIN PYPL MSTR']
 ]
}
const aliases={GOOGL:'Google GOOG YouTube',META:'Facebook Instagram',MSTR:'MicroStrategy',XRP:'Ripple',BTC:'XBT',XLM:'Lumens',MSFT:'Windows Xbox',AAPL:'iPhone',AMZN:'AWS',BNB:'Binance'}
const clean=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
export function findAssets(key,query,group='all',stars=[]){
 const q=clean(query)
 const scope=group==='stars'?stars:groups[key][Number(group)]?.[2].split(' ')
 const matches=Object.keys(assets[key]).filter(x=>!scope||scope.includes(x))
 if(!q)return query.trim()?[]:matches
 function score(x){
  const ticker=clean(x),name=clean(assets[key][x])
  if(q===ticker)return 0
  if(q===name)return 1
  if(ticker.startsWith(q)||name.startsWith(q))return 2
  if(name.includes(q)||ticker.includes(q)||clean(x+name).includes(q))return 3
  return (aliases[x]||'').split(' ').some(a=>clean(a).startsWith(q))?4:5
 }
 return matches.filter(x=>score(x)<5).sort((a,b)=>score(a)-score(b))
}

// Fixed identities for the reviewed meme shortlist. Never accept user-provided addresses.
export const memes={
 DOGE:'Dogecoin native',
 SHIB:'Ethereum 0x95ad61b0a150d79219dcf64e1e6cc01f0b64c4ce',
 PEPE:'Ethereum 0x6982508145454ce325ddbe47a25d4ec3d2311933'
}
