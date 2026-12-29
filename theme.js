const key='scs-v3:extract:theme',media=matchMedia('(prefers-color-scheme: dark)');let preference=null;try{preference=localStorage.getItem(key);if(!['light','dark'].includes(preference))preference=null;}catch{}
function mode(){return preference||(media.matches?'dark':'light');}
function apply(){const theme=mode();for(const el of [document.documentElement,document.body]){el.classList.toggle('app-light',theme==='light');el.classList.toggle('app-dark',theme==='dark');}const button=document.getElementById('authHeaderThemeToggle');if(button){button.textContent=theme==='dark'?'☀️':'🌙';button.setAttribute('aria-label','Switch to '+(theme==='dark'?'light':'dark')+' theme');}}
export function bindTheme(){apply();const button=document.getElementById('authHeaderThemeToggle');if(button)button.onclick=()=>{preference=mode()==='dark'?'light':'dark';try{localStorage.setItem(key,preference);}catch{}apply();};}
media.addEventListener('change',()=>{if(!preference)apply();});bindTheme();
export function registerShell(){if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('./sw.js',document.baseURI),{scope:new URL('./',document.baseURI).pathname}).catch(console.warn);}
registerShell();
