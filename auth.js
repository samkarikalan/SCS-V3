import {WORKER,post} from './api.js?v=Rev3-008';
const states=new Map();
const key=module=>'scs-v3:extract:session:'+module;
const validSession=value=>!!value&&typeof value.accountId==='string'&&typeof value.sessionToken==='string'&&value.sessionToken.length>0&&Number(value.expiresAt)>Date.now();
const safeRead=module=>{try{return JSON.parse(localStorage.getItem(key(module))||'null');}catch{return null;}};
const state=module=>{if(!states.has(module))states.set(module,{session:null,snapshot:null,checked:false,flight:null});return states.get(module);};
function persist(module){
  const s=state(module);
  try{if(s.session)localStorage.setItem(key(module),JSON.stringify(s.session));else localStorage.removeItem(key(module));}catch{}
}
function clear(module){const s=state(module);s.session=null;s.snapshot=null;s.checked=true;persist(module);}
function snapshotValid(snapshot,id){
  return snapshot?.profile?.id===id&&['clubs','memberships','managerGrants','pending'].every(k=>Array.isArray(snapshot[k]));
}
function acceptSnapshot(module,snapshot){
  const s=state(module);
  if(!snapshotValid(snapshot,s.session?.accountId))throw Error('The club list could not be verified. Please retry.');
  s.snapshot=snapshot;
  s.checked=true;persist(module);
}
export function context(module){
  const s=state(module);
  if(!validSession(s.session)||!s.checked||!s.snapshot)return null;
  return {accountId:s.session.accountId,sessionToken:s.session.sessionToken,expiresAt:s.session.expiresAt,nickname:s.snapshot.profile.nickname||'SCS Member'};
}
async function verify(module){
  const s=state(module),session=s.session;
  if(!validSession(session)){clear(module);return null;}
  try{
    const result=await post(module,'/v2/session/check',{accountId:session.accountId,sessionToken:session.sessionToken,includeClubs:true});
    if(s.session!==session)return null;
    if(!result.valid||!(Number(result.expiresAt)>Date.now())){clear(module);return null;}
    session.expiresAt=Number(result.expiresAt);
    acceptSnapshot(module,result.snapshot);return context(module);
  }catch(error){if(s.session!==session)return null;if(error.status===401){clear(module);return null;}throw error;}
}
export async function restore(module){
  const s=state(module);
  if(s.checked&&validSession(s.session)&&s.snapshot)return context(module);
  if(s.flight)return s.flight;
  if(!s.session){const stored=safeRead(module);if(!validSession(stored)){clear(module);return null;}
    s.session={accountId:stored.accountId,sessionToken:stored.sessionToken,expiresAt:Number(stored.expiresAt)};}
  s.flight=verify(module).finally(()=>{s.flight=null;});
  return s.flight;
}
async function establish(module,data){
  if(!validSession(data))throw Error('Unable to start the session. Please sign in again.');
  const s=state(module);
  s.session={accountId:data.accountId,sessionToken:data.sessionToken,expiresAt:Number(data.expiresAt)};
  s.snapshot=null;s.checked=false;persist(module);
  if(snapshotValid(data.snapshot,data.accountId)){acceptSnapshot(module,data.snapshot);return context(module);}
  return verify(module);
}
function randomHex(n){return Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');}
function deviceCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>alphabet[v%alphabet.length]).join('');}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function signInProvider(module,provider,onStatus=()=>{}){
  if(!['google','line'].includes(provider))throw Error('Unsupported sign-in provider.');
  const popup=window.open('about:blank','_blank');
  if(!popup)throw Error('Allow pop-ups to sign in, then retry.');
  popup.opener=null;
  const id=crypto.randomUUID(),verifier=randomHex(32),code=deviceCode(),expires=Date.now()+600000,base='/auth/'+provider+'/handoff/';
  try{
    onStatus('Starting sign-in…');
    await post(module,base+'create',{id,verifier,deviceCode:code});
    popup.location.replace(WORKER+'/auth/'+provider+'/start?handoff_id='+encodeURIComponent(id));
    onStatus('Finish sign-in in the new tab, then return here.');
    let closedAt=0;
    while(Date.now()<expires){
      await delay(1800);
      if(document.hidden)continue;
      const response=await post(module,base+'status',{id,verifier});
      if(response.status==='complete'&&response.ticket){
        popup.close();
        const data=await post(module,'/v2/session/login',{ticket:response.ticket});
        return establish(module,data);
      }
      if(response.status!=='pending')break;
      if(popup.closed){closedAt ||= Date.now();if(Date.now()-closedAt>15000)break;}
    }
    throw Error('Sign-in expired or was cancelled. Please retry.');
  }finally{if(!popup.closed)popup.close();}
}
export async function signInPassword(module,id,password){
  const data=await post(module,'/v2/password/login',{id:id.trim(),password},25000);
  return establish(module,data);
}
export async function signOut(module){
  const s=state(module),session=s.session||safeRead(module);let error=null;
  try{if(validSession(session))await post(module,'/v2/session/logout',{accountId:session.accountId,sessionToken:session.sessionToken});}
  catch(e){error=e;}finally{clear(module);}
  if(error)throw Error('Signed out on this device; the server logout could not be confirmed.');
}
