// Voluntary free practice. Nothing leaves the browser until a player requests the
// leaderboard or explicitly shares a run. No funds, wallet access or sign-in.
export function practiceExtras({doc,win,engine,practice,sprites,tr}) {
  const $=id=>doc.getElementById(id), tag=$('runner-tag'), share=$('share-run'), remove=$('hide-run'), open=$('open-board'), list=$('public-ranks'), output=$('share-result');
  const key='pr.free.id.v1', alias='pr.free.alias.v1', savedWeek='pr.free.week.v1';
  const week=()=>Math.floor((Date.now()-331200000)/604800000);
  const read=k=>{try{return win.localStorage.getItem(k)||'';}catch{return '';}};
  const write=(k,v)=>{try{win.localStorage.setItem(k,String(v));return read(k)===String(v);}catch{return false;}};
  let last, busy=false, selected=0, submitted, notice=null, started=0;
  tag.value=read(alias);
  function initSkins() {
    const choose=$('skin-choice'), catalog=sprites?.meta?.characters?.skins || [];
    const putSkin=()=>{
      const n=Number(choose.value);
      selected=Number.isInteger(n)&&n>=0&&n<=20?n:0;
      const ctx=$('skin-demo').getContext('2d');
      if(ctx && sprites.characters) {
        ctx.clearRect(0,0,64,64);
        ctx.drawImage(sprites.characters,0,catalog[selected].row*64,64,64,0,0,64,64);
      }
      practice.skinId=selected;
    };
    if(catalog.length>=21 && sprites.characters) {
      for(const item of catalog.slice(0,21)){
        const opt=doc.createElement('option');opt.value=String(item.row);opt.textContent=item.name;
        choose.append(opt);
      }
      choose.value=read('pr.free.look.v1')||'0';
      if(choose.selectedIndex<0) choose.value='0';
      putSkin();
      choose.addEventListener('change',()=>{putSkin();write('pr.free.look.v1',selected);choose.blur();});
      $('wardrobe').hidden=false;
    }
  }
  initSkins();
  function message(en,fr,error=false) {
    notice={en,fr,error};
    output.textContent=tr(en,fr);output.dataset.error=error?'yes':'no';
  }
  function render(){
    tag.placeholder=tr('Username','Pseudo');
    open.textContent=list.hidden?tr('View leaderboard','Voir le classement'):tr('Refresh','Actualiser');
    open.disabled=remove.disabled=tag.disabled=busy;
    remove.hidden=read(savedWeek)!==String(week())||!read(key);
    share.disabled=busy||!last||last.week!==week()||(last===submitted&&tag.value.trim()===read(alias));
    share.textContent=busy?tr('Please wait…','Un instant…'):last?
      (last===submitted?tr('Update name','Changer le pseudo'):tr('Share ','Publier ')+last.meters+' m'):
      tr('Share my run','Publier ma course');
    if(notice)output.textContent=tr(notice.en,notice.fr);
    else output.textContent=last?'':tr('Finish a run to share your score.','Termine une course pour publier ton score.');
  }
  function display(rows){
    list.hidden=false;
    list.replaceChildren(...rows.map(row=>{
      const li=doc.createElement('li'),r=doc.createElement('span'),name=doc.createElement('b'),score=doc.createElement('strong');
      if(row.rank===1)li.className='lead';
      r.textContent='#'+row.rank;name.textContent=row.name;score.textContent=row.meters+' m';li.append(r,name,score);return li;
    }));
  }
  async function send(action) {
    if(busy)return;
    let body,run=last;
    if(action==='share'){
      if(!run||week()!==run.week)return;
      const name=tag.value.trim();
      if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,15}$/.test(name)) {
        tag.focus();return message('Use 3–16 letters, numbers, underscores or hyphens. Start with a letter or number.','Utilise 3 à 16 lettres, chiffres, tirets ou tirets bas. Commence par une lettre ou un chiffre.',true);
      }
      if(!read(key)){
        const id=Array.from(win.crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
        if(!write(key,id))return message('Allow local storage to manage a public score.','Autorise le stockage local pour gérer un score public.',true);
      }
      body={name,key:read(key),seed:run.seed,week:run.week,inputs:run.inputs};
    }else if(action==='remove'){
      if(!read(key))return;
      body={remove:true,key:read(key)};
    }
    busy=true;render();
    try{
      const res=await win.fetch('/api/pepe-run/practice',{method:body?'POST':'GET',credentials:'omit',cache:'no-store',
        headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:win.AbortSignal?.timeout?.(12000)});
      const data=await res.json();
      if(!res.ok||!Array.isArray(data.rows))throw Error(data.error||'OFFLINE');
      display(data.rows);
      if(action==='share'){
        submitted=run;write(savedWeek,data.week);write(alias,body.name);tag.value=body.name;
        message('Shared as '+body.name+' · Weekly best '+data.best+' m','Publié sous '+body.name+' · Record de la semaine '+data.best+' m');
      }else if(action==='remove'){
        submitted=null;write(savedWeek,'');write(alias,'');tag.value='';
        message('Your public score was removed.','Ton score public a été retiré.');
      }else if(!data.rows.length) message('No shared runs yet this week.','Aucune course publiée cette semaine.');
      else message('Best shared run per browser. Ties have the same rank.','Meilleure course publiée par navigateur. Les ex æquo partagent le même rang.');
    }catch(error){
      const msgs={TAKEN:['That name is taken. Choose another.','Ce pseudo est déjà pris. Choisis-en un autre.'],
        NAME:['This name is reserved. Try another.','Ce pseudo est réservé. Choisis-en un autre.'],
        WEEK:['New week. Finish a new run.','Nouvelle semaine. Termine une nouvelle course.'],
        REPEAT:['That replay has already been shared.','Cette course est déjà publiée.'],
        RUN:['Could not verify this run.','Impossible de vérifier cette course.'],
        SLOW_DOWN:['Please wait a minute before trying again.','Patiente une minute avant de réessayer.']};
      message(...(msgs[error.message]||['Leaderboard unavailable. Free play still works.','Classement indisponible. Tu peux continuer à jouer.']),true);
    }finally{busy=false;render();}
  }
  share.addEventListener('click',()=>send('share'));
  open.addEventListener('click',()=>send('view'));
  remove.addEventListener('click',()=>send('remove'));
  tag.addEventListener('input',render);
  tag.addEventListener('keydown',e=>{if(e.key==='Enter'&&!share.disabled){e.preventDefault();send('share');}});
  render();
  return {render, initSkins, start(){started=week();},finish(){
    if (week()!==started) { last=null; render(); return; }
    last={week:started,seed:practice.seed,inputs:engine.encodeInputs(practice.masks),meters:Math.floor(practice.result.distanceMm/1000)};
    notice=null;output.dataset.error='no';render();
  }};
}
