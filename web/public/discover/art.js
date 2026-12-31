const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
export function art(key){
 if(key==='sports')return '<img src="../img/swarm-ice.webp" alt="">'
 const gold=key==='crypto'
 return `<svg viewBox="0 0 360 240" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
 <defs><linearGradient id="${key}" x2=".9" y2=".8"><stop stop-color="#fff"/><stop offset=".28" stop-color="var(--c)"/><stop offset=".54" stop-color="${gold?'#a74b07':'#1646a3'}"/><stop offset=".8" stop-color="var(--c)"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
 <g fill="none" stroke="var(--c)" opacity=".22">${repeat(20,i=>`<path d="M0 ${90+i*6} Q150 ${i*9-60} 360 ${i*4+80}"/>`)}</g>
 ${gold?`<g transform="translate(180 116) rotate(-18) scale(.87 1)" fill="url(#crypto)">
 ${repeat(10,i=>`<circle cx="${i-10}" r="90" stroke="#7d3808"/>`)}
 <circle r="90"/><circle r="84" fill="none" stroke="#783600" stroke-width="5" stroke-dasharray="1 3"/>
 <circle r="77" stroke="#ffdf95" fill="#e48410"/><circle r="72" stroke="#864307" fill="none"/>
 <text y="38" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="105" stroke="#854100" stroke-width="2">₿</text></g>`:
 `<g>${[54,82,69,104,139,113,178,208].map((h,i)=>`<g transform="translate(${23+i*40} ${249-h})"><path fill="url(#stocks)" d="M0 0l20 -9 16 6 -20 10Z"/><path fill="#163161" d="M0 0l16 7v220H0Z"/><path fill="url(#stocks)" d="M16 7l20 -10v220H16Z"/></g>`).join('')}</g>
 <path d="M15 156L85 112 112 128 175 63 212 95 310 18m-24 1 24 -1 -4 22" fill="none" stroke="#c0f2ff" stroke-width="4" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px #0af)"/>`}
 </svg>`
}
