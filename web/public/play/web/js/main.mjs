import {casualRun,powers,command} from './powers.mjs?v=keys3';
// PEPE RUN • Practice entry point, adapted from RobertKodes/pepe-run (bc8441f).
import { ControlState, bindControls } from './controls.mjs';
import { formatMeters, formatSpeed } from './hud.mjs';
import { PracticeRecords } from './storage.mjs';
import { PracticeSession } from './session.mjs?v=owned1';
import { Renderer, loadSprites, worldIdAt } from './render.mjs?v=fx1';
import { GameAudio } from './audio.mjs';
import { FrameMeter } from './perf.mjs';
export const ENGINE_URL = new URL('../../game/engine.mjs', import.meta.url).href;

export async function boot(env = {}) {
  const doc = env.doc || globalThis.document;
  const win = env.win || globalThis.window;
  const raf = env.raf || ((f) => globalThis.requestAnimationFrame(f));
  const mono = env.now || (() => globalThis.performance.now());
  const $ = (id) => doc.getElementById(id);
  const el = {
    stage: $('stage'), canvas: $('playfield'), overlay: $('overlay'), ovTitle: $('ov-title'), ovBody: $('ov-body'),
    primary: $('primary'), pause: $('pause'), jump: $('btn-jump'), duck: $('btn-duck'), sound: $('sound'),
    distance: $('hud-distance'), speed: $('hud-speed'), best: $('hud-best'), lives: $('hud-lives'), mode: $('hud-mode'),
    status: $('status'), error: $('engine-error'), perf: $('perf'),
  };

  // Keep these references stable while the renderer uses its built-in fallbacks.
  let extras,shop;
  const sprites = { meta: {} };
  if (!env.loadSprites) {
    loadSprites(import.meta.url, sprites, () => shop?.render()).catch(() => {});
  }
  let engine = env.engine;
  try {
    if (!engine) engine = await import(ENGINE_URL);
    if (typeof engine.createRun !== 'function' || typeof engine.stepRun !== 'function') throw new Error('engine exports missing');
  } catch (err) {
    el.error.hidden = false;
    el.error.textContent = tr('The game could not load. Reload the page. (', 'Chargement impossible. Recharge la page. (') + err.message + ')';
    return null;
  }

  const controls = new ControlState();
  const records = env.records || new PracticeRecords();
  const audio = env.audio || new GameAudio(import.meta.url);
  const meter = new FrameMeter();
  const showPerf = new URLSearchParams(win.location?.search || '').has('perf');
  el.perf.hidden = !showPerf;

  let hudKey = '';

  if (env.loadSprites) Object.assign(sprites, await env.loadSprites(import.meta.url));
  const renderer = new (env.Renderer || Renderer)(el.canvas, sprites);

  let powerFlash=0,power
  const bursts=[]
  const trigger=$('power-action')
  const activate=()=>{
    if(doc.querySelector('dialog[open]'))return
    if(['ready','dead'].includes(practice.phase)&&shop?.current())practice.primary(mono())
    if(practice.phase==='running')power?.activate?.(practice.run)
  }
  trigger.addEventListener('click',()=>{activate();trigger.blur()})
  const powerKey=e=>{
    if((e.code==='KeyF'||e.key?.toLowerCase()==='f')&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.isContentEditable&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))activate()
  }
  win.addEventListener('keydown',powerKey)
  const powerRecords = new PracticeRecords({
    powerStore:true,
    getItem:k=>win.localStorage.getItem('power.'+k),
    setItem:(k,v)=>win.localStorage.setItem('power.'+k,v),
    removeItem:k=>win.localStorage.removeItem('power.'+k)
  })
  const onEvent = (type, d) => {
    if(type==='start'){
      const id=shop?.current()||0
      practice.powerId=id
      powerFlash=0;bursts.length=0
      practice.records=id?powerRecords:records
      power=casualRun(engine,id,event=>{
        powerFlash=mono()+480
        bursts.push(event)
        if(bursts.length>6)bursts.shift()
      })
      practice.engine={...engine,stepRun:power.stepRun}
      displayScores(practice.records);extras?.start()
    }
    if (type === 'death') {try {extras?.finish();} catch { /* Keep local scores playable. */ }}
    if (type === 'start') meter.reset();
    if (type === 'death' && globalThis.navigator?.vibrate) try { globalThis.navigator.vibrate(60); } catch { /* ignore */ }
    if (type === 'death') displayScores(practice.records);
    audio.onGameEvent(type, type === 'death' ? { newBest: !!d.newBest } : d);
    hudKey = '';
  };
  const practice = new PracticeSession({ engine, controls, records, seedFn: env.seedFn, onEvent });
  import('./wardrobe.mjs?v=dev20').then(({wardrobe})=>{shop=wardrobe({doc,win,sprites,tr,onRevoke:()=>{
    if(!practice.powerId)return
    // Discard a powered run on wallet loss so it never becomes a Classic result.
    practice.phase='ready'
    practice.run=practice.cur=practice.prev=practice.result=null
    practice.records=records
    practice.controls.releaseAll()
    practice.powerId=0
    power=casualRun(engine,0)
    practice.engine=engine
    bursts.length=0;powerFlash=0
  }})}).catch(()=>{})
  import('./practice-extras.mjs?v=casual1').then(({practiceExtras}) => {
    extras = practiceExtras({doc,win,engine,practice,sprites,tr});
  }).catch(()=>{ $('share-result').textContent = tr('Leaderboard unavailable.','Classement indisponible.'); });
  // ---------------------------------------------------------------- overlay + HUD
  function overlayFor() {
    const best = practice.records.best;
    switch (practice.phase) {
      case 'ready': return { title: 'PEPE RUN', body: tr('Jump the ground obstacles, duck under the flying ones.', 'Saute par-dessus les obstacles au sol et baisse-toi sous ceux qui volent.'), primary: tr('Play free', 'Jouer gratuitement'), hint: true };
      case 'paused': return { title: tr('PAUSED', 'PAUSE'), body: tr('Practice is frozen.', 'Ta partie est en pause.'), primary: tr('Resume', 'Reprendre') };
      case 'countdown': return { title: String(Math.max(1, practice.countdownSeconds)), body: tr('Get ready', 'Prépare-toi') };
      case 'dead': {
        const r = practice.result || {};
        return { title: formatMeters(r.distanceMm ?? 0), body: (r.newBest ? tr('New personal best!', 'Nouveau record !') : tr('Personal best ', 'Record personnel ') + formatMeters(best) + '.'),
          primary: tr('Run again', 'Rejouer') };
      }
      default: return null;
    }
  }
  function updateHud() {
    const s = practice;
    const cur = s.cur;
    const ov = overlayFor();
    const key = [s.phase, cur ? Math.floor(cur.distanceMm / 1000) : 0, cur ? Math.round(cur.speedMmPerSec / 100) : 0, records.best,
      ov && ov.title, ov && ov.body, ov && ov.primary].join('|');
    if (key === hudKey) return;
    hudKey = key;
    el.distance.textContent = formatMeters(cur ? cur.distanceMm : 0);
    el.speed.textContent = formatSpeed(cur ? cur.speedMmPerSec : 0);
    el.best.textContent = formatMeters(practice.records.best);
    const title=$('scores-title')
    if(title)title.textContent=s.powerId?tr('Power runs · Local top 10','Pouvoirs · Top 10 local'):tr('My top 10','Mes 10 meilleurs scores')
    el.stage.dataset.phase = s.phase;
    el.pause.hidden = practice.phase !== 'running';
    el.overlay.hidden = !ov;
    if (ov) {
      el.ovTitle.textContent = ov.title || '';
      el.ovBody.textContent = ov.body || '';
      el.primary.hidden = !ov.primary;
      el.primary.textContent = ov.primary || '';
      el.primary.disabled = false;
    }
    el.status.textContent = ov ? [ov.title, ov.body].filter(Boolean).join('. ') : '';
  }

  // ---------------------------------------------------------------- input
  const press = (action, nowMs) => {
    if (action === 'input') return practice.input(nowMs);
    if (action === 'start') return practice.primary(nowMs);
    if (action === 'pause') return practice.togglePause(nowMs);
    return undefined;
  };
  const unbind = bindControls({
    target: win, controls, jumpEl: el.jump, duckEl: el.duck,
    isTyping: (e) => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName),
    onGesture: () => { if (audio.enabled) audio.unlock(); },
    onOrientation() { controls.releaseAll(); },
    onAction(action, bit) {
      if (action === 'mute') return void toggleSound();

      return press(action, mono(), bit);
    },
  });
  el.primary.addEventListener('click', () => {
    practice.primary(mono());
  });
  el.pause.addEventListener('click', () => { practice.pause('user'); });
  el.canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    if (practice.input(mono())) return;
    controls.press('canvas:' + e.pointerId, 1);
    controls.release('canvas:' + e.pointerId);
  });

  function toggleSound() {
    if (audio.enabled) audio.disable();
    else audio.enable()?.catch?.(() => {});
    el.sound.setAttribute('aria-pressed', String(audio.enabled));
    el.sound.textContent = audio.enabled ? tr('Sound on', 'Son activé') : tr('Sound off', 'Son coupé');
  }
  el.sound.addEventListener('click', toggleSound);

  function visibility(hidden) {
    audio.setHidden?.(hidden);
    if (hidden) practice.pause('hidden');
  }
  doc.addEventListener('visibilitychange', () => visibility(!!doc.hidden));
  win.addEventListener('blur', () => { practice.pause('blur'); controls.releaseAll(); });

  const RO = env.ResizeObserver === undefined ? globalThis.ResizeObserver : env.ResizeObserver;
  if (RO) new RO(() => renderer.resize()).observe(el.canvas);
  renderer.resize();

  // ---------------------------------------------------------------- loop
  let running = true;
  function frame(t) {
    if (!running) return;
    const s = practice;
    const ticks = s.frame(t);
    const view = s.cur ? s.view() : null;
    const backgrounds = sprites.meta.backgrounds;
    if (view && audio.enabled && backgrounds) { const w = worldIdAt(backgrounds, view.distanceMm); if (w != null) try { audio.updateWorld(w); } catch { /* audio is optional */ } }
    const idle=s.phase==='ready'||s.phase==='dead'
    const id=idle?shop?.current():s.powerId
    trigger.hidden=!id
    if(view&&s.powerId){
      view.bursts=bursts
      view.skinId=s.powerId;view.powerTicks=power.remaining(s.run);view.powerPulse=Math.max(0,powerFlash-t)
    }
    if(id){
      const left=idle?0:power.remaining(s.run),charges=idle?powers[id][3]:power.charges
      const wait=!idle&&power.queued,locked=!idle&&power.zoneLocked(s.run)
      const paused=!idle&&s.phase!=='running'
      trigger.disabled=paused||!charges||left>0||wait||locked
      const title=idle?tr('Start + power','Départ + pouvoir'):tr('POWER','POUVOIR')
      const status=paused?tr('Paused','Pause'):left?(left/60).toFixed(1)+'s':!charges?tr('Used up','Épuisé'):
       locked?tr('Next 150 m zone','Prochaine zone de 150 m'):wait?(id===6?tr('Boost on descent','Boost en descente'):[13,14].includes(id)?tr('On landing','À la réception'):id===12?tr('Next ground barrier','Prochain obstacle au sol'):tr('Next obstacle','Prochain obstacle')):
       title+' [F]'
      const text='⚡ '+powers[id][0]+' · '+status+' × '+charges
      if(trigger.textContent!==text){
       trigger.textContent=text
       trigger.title=command(id,tr)
      }
    }
    if(el.mode)el.mode.textContent=s.powerId?powers[s.powerId][0]+(powerFlash>t?' ⚡':''):'Distance'
    renderer.draw(view, { phase: s.phase });
    updateHud();
    if (s.phase === 'running') meter.sample(t, ticks); else meter.last = null;
    if (showPerf && (s.cur ? s.cur.tick : 0) % 30 === 0) {
      const st = meter.stats();
      el.perf.textContent = `fps ${st.fps}  avg ${st.avgMs}ms  p95 ${st.p95Ms}ms  long ${st.longFrames}/${st.frames}`;
    }
    raf(frame);
  }

  function syncLanguage() {
    locale = IMDlocale.current();
    localize();
    extras?.render();shop?.render();
    el.sound.textContent = audio.enabled ? tr('Sound on', 'Son activé') : tr('Sound off', 'Son coupé');
    displayScores(practice.records);
    hudKey = '';
    updateHud();
  }
  function switchLanguage() {
    IMDlocale.save(language.value);
    syncLanguage();
    language.blur();
  }
  language.disabled = false;
  language.addEventListener('change', switchLanguage);
  win.addEventListener('hashchange', syncLanguage);
  syncLanguage();
  audio.onGameEvent('menu', {});
  raf(frame);

  globalThis.peperunPerf = { stats: () => meter.stats(), reset: () => meter.reset() };
  return { practice, controls, audio, renderer, records, stop() { running = false; win.removeEventListener('keydown',powerKey); unbind(); language.removeEventListener("change", switchLanguage); win.removeEventListener("hashchange", syncLanguage); } };
}

let locale = IMDlocale.current();
const tr = (en, french) => IMDlocale.t(en,french,locale);

function displayScores(records) {
  const list = document.getElementById('ranks');
  const count = records.plays;
  const date = new Intl.DateTimeFormat(IMDlocale.region(locale), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  document.getElementById('plays').textContent = count + tr(count === 1 ? ' run' : ' runs', count === 1 ? ' course' : ' courses');
  document.getElementById('empty').hidden = count > 0;
  list.replaceChildren(...records.ranking.map((run, i) => {
    const li = document.createElement('li');
    const rank = document.createElement('span');
    const time = document.createElement('time');
    const distance = document.createElement('strong');
    rank.textContent = '#' + (i + 1);
    time.dateTime = new Date(run.at).toISOString();
    time.textContent = date.format(run.at);
    distance.textContent = formatMeters(run.distanceMm);
    li.append(rank, time, distance);
    return li;
  }));
  let saved = false;
  try { saved = records.storage === window.localStorage || !!records.storage.powerStore; } catch { /* private browsing */ }
  if(saved)document.getElementById('local').textContent=tr('Personal scores stay on this browser.','Les scores personnels restent sur ce navigateur.');
  if (!saved) document.getElementById('local').textContent = tr('Storage unavailable. Scores last until you close or reload the page.', 'Stockage indisponible. Les scores seront effacés en fermant ou en rechargeant la page.');
}

const language = document.getElementById('language');
const captions = Array.from(document.querySelectorAll('[data-fr]'), node => [node, node.textContent]);
function localize() {
  document.documentElement.lang = locale;
  IMDlocale.select(language,locale);
  for (const [node, english] of captions) node.textContent = tr(english, node.dataset.fr);
  document.getElementById('sound').title = tr('Sound (M)', 'Son (M)');
  document.getElementById('hud-best').previousElementSibling.textContent = tr('Best', 'Record');
  document.getElementById('hud-speed').previousElementSibling.textContent = tr('Speed', 'Vitesse');
  document.querySelector('.hud').setAttribute('aria-label', tr('Run status', 'Course'));
  document.querySelector('.pad').setAttribute('aria-label', tr('Touch controls', 'Commandes tactiles'));
  document.getElementById('playfield').setAttribute('aria-label', tr('PEPE RUN playfield', 'Piste de PEPE RUN'));
  for (const [id, label, aria] of [
    ['btn-duck', tr('▼ DUCK', '▼ SE BAISSER'), tr('Duck (hold)', 'Se baisser (maintenir)')],
    ['btn-jump', tr('▲ JUMP', '▲ SAUTER'), tr('Jump', 'Sauter')],
  ]) {
    const button = document.getElementById(id);
    button.textContent = label;
    button.setAttribute('aria-label', aria);
  }
}
localize();
// IMD PICKS links to the original Pages alias with an explicit language.
// Keep both entry points on the same origin for local scores.
if (location.hostname === 'pepe-run.launch-3500-imd-picks-complete.pages.dev' &&
    location.pathname === '/play/' && (location.hash === '#en' || location.hash === '#fr')) {
  location.replace('https://play.imdpicks.com/play/' + location.hash);
} else {
  boot().catch(() => {
    const error = document.getElementById('engine-error');
    error.hidden = false;
    error.textContent = tr('Unable to start. Reload the page.', 'Démarrage impossible. Recharge la page.');
  });
}
