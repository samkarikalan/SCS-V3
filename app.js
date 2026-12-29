const VERSION = '0.0.6';
const shell = document.querySelector('#shell');
const app = document.querySelector('#app');
const routes = {
  home: {title:'SCS'},
  tournament: {title:'Tournament Manager', load:()=>import('./tournament.js?v=0.0.6')},
  scoreboard: {title:'Scoreboard', load:()=>import('./scoreboard.js?v=0.0.6')}
};
const themeKey = 'scs-v3-theme';
const deviceTheme = window.matchMedia('(prefers-color-scheme: dark)');
let preference = null;
try { const saved = localStorage.getItem(themeKey); if(saved==='light'||saved==='dark') preference=saved; } catch {}
function currentTheme(){return preference || (deviceTheme.matches?'dark':'light');}
function applyTheme(){
  const theme=currentTheme();
  document.documentElement.dataset.theme=theme;
  document.querySelector('meta[name="theme-color"]').content=theme==='dark'?'#12335a':'#17549b';
  const toggle=shell.querySelector('#theme-toggle');
  if(toggle){
    const target=theme==='dark'?'light':'dark';
    const label='Switch to '+target+' theme';
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
    toggle.textContent=toggle.classList.contains('header-action')?(theme==='dark'?'☀':'☾'):label;
  }
}
function switchTheme(){
  preference=currentTheme()==='dark'?'light':'dark';
  try {localStorage.setItem(themeKey,preference);}catch{}
  applyTheme();
}
deviceTheme.addEventListener('change',()=>{if(!preference)applyTheme();});
applyTheme();

let sequence = 0;
function routeName() {
  const key = location.hash.slice(1).split('/')[0];
  return Object.hasOwn(routes,key) ? key : 'home';
}
function header(key,view) {
  const nested=key==='tournament'&&!!view,parts=view.split('/');
  const title=nested?(view==='new'?'Create tournament':parts[1]==='new-event'?'Create event':parts[1]==='event'?(parts[3]==='edit'?'Event settings':parts[3]==='players'?'Player registration':'Event'):'Tournament'):routes[key].title;
  const back=nested?(parts[1]==='event'&&['edit','players'].includes(parts[3])?'#tournament/'+parts.slice(0,3).map(encodeURIComponent).join('/'):parts.length>1?'#tournament/'+encodeURIComponent(parts[0]):'#tournament'):'#home';
  shell.onkeydown = null;
  shell.innerHTML = key === 'home'
    ? '<div class="header-inner"><h1 class="header-title brand">SCS</h1><button class="header-action" id="theme-toggle" type="button"></button></div>'
    : '<div class="header-inner"><a class="header-action" href="'+back+'" aria-label="Back">‹</a><h1 class="header-title">'+title+'</h1><button class="header-action" id="menu-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav-menu">☰</button></div><nav class="menu" id="nav-menu" hidden aria-label="Navigation"><a href="#home">Home</a><a href="#tournament">Tournament Manager</a><a href="#scoreboard">Scoreboard</a><button id="theme-toggle" type="button"></button></nav>';
  shell.querySelector('#theme-toggle')?.addEventListener('click',switchTheme);
  applyTheme();
  const toggle = shell.querySelector('#menu-toggle');
  const menu = shell.querySelector('#nav-menu');
  if (toggle) {
    const close = () => { menu.hidden = true; toggle.setAttribute('aria-expanded','false'); };
    toggle.addEventListener('click',()=>{menu.hidden=!menu.hidden;toggle.setAttribute('aria-expanded',String(!menu.hidden));});
    menu.addEventListener('click',close);
    shell.onkeydown=event=>{if(event.key==='Escape'){close();toggle.focus();}};
  }
}
function home() {
  app.innerHTML = '<h2 class="home-title">Select workspace</h2><div class="module-list"><a class="module-card" href="#tournament"><span class="module-icon" aria-hidden="true">🏆</span><span class="module-copy"><strong>Tournament Manager</strong><small>Set up and conduct tournaments</small></span><span class="chevron" aria-hidden="true">›</span></a><a class="module-card" href="#scoreboard"><span class="module-icon" aria-hidden="true">0–0</span><span class="module-copy"><strong>Scoreboard</strong><small>Score assigned matches</small></span><span class="chevron" aria-hidden="true">›</span></a></div>';
}
async function render() {
  const request = ++sequence, key = routeName(), view=key==='tournament'?location.hash.slice(1).split('/').slice(1).join('/'):'';
  header(key,view); document.title = key==='home'?'SCS-V3':routes[key].title+' · SCS-V3';
  if (key==='home') home();
  else {
    app.textContent='Loading…';
    try {
      const access = await import('./access.js?v=0.0.6');
      if(request!==sequence)return;
      const rerender=()=>{if(request===sequence)render();};
      const context=await access.requireAccess(app,key,rerender,()=>request===sequence);
      if(request!==sequence||!context)return;
      const module = await routes[key].load();
      if(request!==sequence)return;
      app.replaceChildren();
      await module.render(app,context,{view,isCurrent:()=>request===sequence});
      if(request!==sequence)return;
      access.accountBar(app,key,context,rerender);
    } catch(error) {
      if(request!==sequence)return;
      app.textContent='Unable to open this workspace. Return home and try again.';
      console.error(error);
    }
  }
  app.focus({preventScroll:true});
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',render);
render();
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.warn),{once:true});
export {VERSION};
