import * as auth from './auth.js?v=Rev3-009';
import {bindTheme} from './theme.js?v=Rev3-009';
import {showClubView,clearClubView} from './club-view.js?v=Rev3-009';
const module=document.body.dataset.module,root=document.getElementById('authOverlay');
const id=x=>document.getElementById(x);
let busy=false;
function screen(name){for(const key of ['authWelcome','authLogin','authSignedIn'])id(key).hidden=key!==name;}
function status(text,error=false){const e=id('welcomeStatus');e.textContent=text;e.classList.toggle('auth-error',error);}
function lock(value){busy=value;for(const e of root.querySelectorAll('button:not(#authHeaderThemeToggle),input'))e.disabled=value;}
function signedIn(context){showClubView(module,context,logout);screen('authSignedIn');}
async function logout(){if(busy)return;lock(true);let message='';try{await auth.signOut(module);}catch(error){message=error.message;}finally{clearClubView();lock(false);screen('authWelcome');status(message);}}
async function attempt(action,screenId){
 if(busy)return;lock(true);id('loginError').hidden=true;
 try{const context=await action();if(!context)throw Error('Sign-in could not be verified. Please retry.');signedIn(context);}
 catch(error){if(screenId==='authLogin'){id('loginError').hidden=false;id('loginError').textContent=error.message;}else status(error.message,true);}
 finally{lock(false);}
}
async function boot(){
 try{const response=await fetch('./auth.html?v=Rev3-009');if(!response.ok)throw Error('The sign-in interface could not load.');root.innerHTML=await response.text();root.removeAttribute('aria-busy');bindTheme();
 root.querySelector('[data-scs-sport-brand]').textContent=module==='scoreboard'?'SCS Scoreboard':'SCS Tournaments';
 for(const button of root.querySelectorAll('[data-provider]'))button.addEventListener('click',()=>attempt(()=>auth.signInProvider(module,button.dataset.provider,message=>status(message)),'authWelcome'));
 id('openLogin').onclick=()=>{screen('authLogin');id('loginEmail').focus();};
 id('backLogin').onclick=()=>{screen('authWelcome');status('');};
 id('loginForm').onsubmit=e=>{e.preventDefault();const user=id('loginEmail').value,password=id('loginPassword').value;id('loginPassword').value='';void attempt(()=>auth.signInPassword(module,user,password),'authLogin');};
 lock(true);try{const context=await auth.restore(module);if(context)signedIn(context);}catch(error){status(error.message,true);}finally{lock(false);}
 }catch(error){root.textContent=error.message;root.removeAttribute('aria-busy');}
}
boot();
