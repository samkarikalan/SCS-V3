// Existing V2 Worker contract. All privileged calls remain server-authorized.
export const WORKER='https://scs-app-v2.karikalan-indo.workers.dev';
const allowed=new Set(['tournaments','scoreboard']);
export async function post(module,path,body,timeout=20000){
  if(!allowed.has(module)||!path.startsWith('/'))throw Error('Invalid service request.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await fetch(WORKER+path,{method:'POST',headers:{'Content-Type':'application/json','X-SCS-App':module},body:JSON.stringify(body),signal:controller.signal,cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.error)throw Object.assign(Error(typeof data.error==='string'?data.error:'Service request failed.'),{status:response.status});
    return data;
  }catch(error){
    if(error.name==='AbortError')throw Error('Connection timed out. Please retry.');
    if(error instanceof TypeError)throw Error('Connection unavailable. Please retry.');
    throw error;
  }finally{clearTimeout(timer);}
}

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
  s.checked=true;
  if(s.session.clubId&&!availableClubs(module).some(c=>c.id===s.session.clubId))delete s.session.clubId;
  persist(module);
}
export function context(module){
  const s=state(module);
  if(!validSession(s.session)||!s.checked||!s.snapshot)return null;
  return {accountId:s.session.accountId,sessionToken:s.session.sessionToken,expiresAt:s.session.expiresAt,nickname:s.snapshot.profile.nickname||'SCS Member',clubId:s.session.clubId||null};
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
    s.session={accountId:stored.accountId,sessionToken:stored.sessionToken,expiresAt:Number(stored.expiresAt),clubId:typeof stored.clubId==='string'?stored.clubId:null};}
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

// Extracted V2 My Clubs permissions; Scoreboard also accepts verified organiser grants.
export function availableClubs(module){
 const s=state(module);if(!context(module))return [];
 const {clubs,memberships,managerGrants}=s.snapshot,id=s.session.accountId;
 const members=new Map(memberships.map(m=>[String(m.club_id),m]));
 const grants=new Set(managerGrants.filter(g=>g.vault_verified===true||(module==='scoreboard'&&g.organiser_verified===true)).map(g=>String(g.club_id)));
 return clubs.filter(c=>c.id&&c.name&&(module==='scoreboard'||!c.parent_club_id)).map(c=>{
   const cid=String(c.id),member=members.get(cid),owner=String(c.created_by||'')===id,admin=grants.has(cid);
   return owner||admin||member?{id:cid,name:String(c.name),sport:c.sport,role:owner?'owner':admin?'admin':'member',nickname:member?.nickname||''}:null;
 }).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name));
}
export function selectClub(module,clubId){
 const s=state(module);if(!context(module))throw Error('Sign in again.');
 if(clubId===null){if(module!=='scoreboard')throw Error('Select a club.');delete s.session.clubId;persist(module);return null;}
 const club=availableClubs(module).find(c=>c.id===String(clubId));if(!club)throw Error('This club is not available to your account.');
 s.session.clubId=club.id;persist(module);return club;
}

const themeKey='scs-v3:extract:theme',media=typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: dark)'):null;let preference=null;try{preference=localStorage.getItem(themeKey);if(!['light','dark'].includes(preference))preference=null;}catch{}
function mode(){return preference||(media?.matches?'dark':'light');}
function apply(){const theme=mode();for(const el of [document.documentElement,document.body]){el.classList.toggle('app-light',theme==='light');el.classList.toggle('app-dark',theme==='dark');}for(const button of document.querySelectorAll('[data-theme-toggle],#authHeaderThemeToggle')){button.textContent=theme==='dark'?'☀️':'🌙';button.setAttribute('aria-label','Switch to '+(theme==='dark'?'light':'dark')+' theme');}}
export function bindTheme(){apply();for(const button of document.querySelectorAll('[data-theme-toggle],#authHeaderThemeToggle'))button.onclick=()=>{preference=mode()==='dark'?'light':'dark';try{localStorage.setItem(themeKey,preference);}catch{}apply();};}
media?.addEventListener('change',()=>{if(!preference)apply();});
export function registerShell(){if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('./sw.js',document.baseURI),{scope:new URL('./',document.baseURI).pathname}).catch(console.warn);}
const id=x=>document.getElementById(x);
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const sportKey='scs-v3:extract:scoreboard-sport';
function selectedSport(){try{return localStorage.getItem(sportKey)==='pickleball'?'pickleball':'badminton';}catch{return 'badminton';}}
function sport(s){document.documentElement.dataset.scsSport=s==='pickleball'?'pickleball':'badminton';}
export function clearClubView(){delete document.documentElement.dataset.scsSport;}
export function showClubView(module,ctx,logout,onSelected,onBack){
 const tour=module==='tournaments';
 id('joinClubPage').hidden=!tour;id('scsScoreboardAppHome').hidden=tour;
 if(tour){
  id('clubsAccountName').textContent=ctx.nickname;
  id('clubsAccountAvatar').textContent=ctx.nickname.trim().slice(0,2).toUpperCase()||'U';
  id('clubsAccountAction').onclick=logout;
  id('clubsBack').hidden=!ctx.clubId;id('clubsBack').onclick=onBack;
  function tab(name){for(const n of ['Owned','Joined']){const active=n===name;id('clubs'+n+'Tab').classList.toggle('active',active);id('clubs'+n+'Tab').setAttribute('aria-selected',String(active));id('clubs'+n+'Panel').hidden=!active;}}
  id('clubsOwnedTab').onclick=()=>tab('Owned');id('clubsJoinedTab').onclick=()=>tab('Joined');
  function render(){
   const selected=context(module)?.clubId,clubs=availableClubs(module);
   sport(clubs.find(c=>c.id===selected)?.sport);
   for(const [host,list,empty] of [[id('myOwnedClubsListInner'),clubs.filter(c=>c.role!=='member'),'You do not manage any clubs yet.'],[id('myClubsListInner'),clubs.filter(c=>c.role==='member'),'No clubs yet.']]){
    host.replaceChildren();if(!list.length)host.append(node('div','jc-empty',empty));
    for(const club of list){
     const active=selected===club.id,row=node('button','jc-club-row jc-club-item'+(active?' jc-selected':''));
     row.type='button';row.dataset.cid=club.id;row.setAttribute('aria-pressed',String(active));
     const info=node('div','jc-club-info'),actions=node('div','jc-club-actions');
     const role=club.role==='owner'?'Club owner':club.role==='admin'?'Club login':'';
     info.append(node('div','jc-club-name',club.name),node('div','jc-club-nick',[role,club.nickname?'as '+club.nickname:''].filter(Boolean).join(' · ')));
     actions.append(node('span','jc-club-badge '+(active||club.role!=='member'?'jc-badge-active':'jc-badge-member'),club.role==='owner'?'Owner':club.role==='admin'?'Admin':active?'Active':'Member'));
     row.append(node('div','jc-club-icon',active?'✓':'›'),info,actions);
     row.onclick=()=>{try{selectClub(module,club.id);onSelected();}catch(error){id('clubSelectionStatus').textContent=error.message;}};
     host.append(row);
    }
   }
   id('clubSelectionStatus').textContent=selected?'Club selected.':'Select a club to continue.';
  }
  const current=availableClubs(module).find(c=>c.id===ctx.clubId);tab(current?.role==='member'||(!current&&!availableClubs(module).some(c=>c.role!=='member'))?'Joined':'Owned');render();
 }else{
  const home=id('scsScoreboardAppHome'),select=id('scsScoreboardClub'),status=home.querySelector('[role="status"]');
  home.querySelector('[data-score-logout]').onclick=logout;
  function render(){sport(selectedSport());for(const b of home.querySelectorAll('[data-score-sport]'))b.setAttribute('aria-pressed',String(b.dataset.scoreSport===selectedSport()));
   select.replaceChildren(new Option('No club — enter player names',''));for(const c of availableClubs(module))select.append(new Option(c.name,c.id));select.value=context(module)?.clubId||'';
  }
  select.onchange=()=>{try{selectClub(module,select.value||null);}catch(error){status.textContent=error.message;render();}};
  for(const b of home.querySelectorAll('[data-score-sport]'))b.onclick=()=>{if(selectedSport()===b.dataset.scoreSport)return;try{selectClub(module,null);localStorage.setItem(sportKey,b.dataset.scoreSport);render();}catch(error){status.textContent=error.message;}};
  render();
 }
}

function scsMyTournamentCompleted(row){
 const state=row.state||{};
 return String(row.status||'').toLowerCase()==='completed'||state.status==='completed'||state.completed===true;
}

// V338: Knockout server rows are leagues. Present one main tournament card
// per stable parent ID, while retaining the real server IDs for operations.
function scsMyTournamentStarted(row){
 const state=row.state||{};
 if(scsMyTournamentCompleted(row)||row.status==='live'||state.status==='live'||state.live===true||state.started===true||row.started_at||state.startedAt||state.started_at)return true;
 if(row.format==='team'&&Array.isArray(state.encounters)&&state.encounters.some(e=>(e.matches||[]).some(m=>m.status&&m.status!=='pending')))return true;
 // Master summaries can retain progress even before an event row is fetched.
 return Array.isArray(state.events)&&state.events.some(e=>e.live===true||e.started===true||e.status==='live'||e.status==='completed'||e.completed===true||Number(e.completed)>0);
}
function scsMyTournamentDisplayStatus(row){
 if(scsMyTournamentCompleted(row))return 'completed';
 return scsMyTournamentStarted(row)?'live':row.status||'draft';
}
function scsRowTime(row){return Date.parse(row.updated_at||row.created_at)||0;}
// PIN provisioning may create an online draft record with the same identity.
// Do not replace the editable local journal with that online draft on refresh.
// Actual online match activity always wins; never reopen a live tournament as a draft.
export function mergeTournamentDrafts(server,local){
 const aliases=row=>new Set([row.id,row.state?.id,row.state?._scsClientTournamentId].filter(Boolean).map(String));
 const same=(a,b)=>a.format===b.format&&String(a.club_id)===String(b.club_id)&&[...aliases(a)].some(id=>aliases(b).has(id))&&!!a.state?._scsMainTournament===!!b.state?._scsMainTournament;
 const hasProgress=row=>scsMyTournamentStarted(row)||!!row.state?.created||!!row.state?.matches?.length;
 const localParents=local.filter(r=>r._scsLocalOnly&&r.format==='group'&&r.state?._scsMainTournament);
 const editable=localParents.filter(p=>{
  const online=server.filter(r=>same(r,p));
  if(online.some(hasProgress))return false;
  const ids=new Set([...aliases(p),...online.flatMap(r=>[...aliases(r)])]);
  return !server.some(r=>!r.state?._scsMainTournament&&ids.has(String(r.state?._scsParentTournamentId||''))&&hasProgress(r));
 });
 const preferred=local.filter(r=>r._scsLocalOnly&&r.format==='group'&&(r.state?._scsMainTournament?editable.includes(r):editable.some(p=>aliases(p).has(String(r.state?._scsParentTournamentId||'')))));
 const online=server.filter(r=>!preferred.some(l=>same(r,l)));
 return [...online,...preferred];
}
function scsGroupKnockoutTournamentRows(rows){
 // Only actual parent tournament records belong on My Tournaments.
 const parents=new Map(),aliases=new Map(),result=[];
 for(const row of rows){
  const state=row.state||{};
  if(state._scsMainTournament!==true)continue;
  const id=state._scsClientTournamentId||state.id||row.id,key=row.format+':'+id;
  let parent=parents.get(key);
  if(!parent){
   parent={...row,_scsParentClientId:id,_scsLeagueRows:[]};
   parents.set(key,parent);result.push(parent);
  }else{
   const rank=r=>scsMyTournamentCompleted(r)?2:scsMyTournamentStarted(r)?1:0;
   if(rank(row)>rank(parent)||rank(row)===rank(parent)&&scsRowTime(row)>scsRowTime(parent))
    Object.assign(parent,row,{_scsParentClientId:id,_scsLeagueRows:[]});
  }
  for(const ref of [row.id,state.id,state._scsClientTournamentId])if(ref)aliases.set(String(ref),parent);
 }
 for(const row of rows){const state=row.state||{};if(state._scsMainTournament)continue;const ref=state._scsParentTournamentId||state._scsTeamMainId||state._scsKoMainId,parent=ref&&aliases.get(String(ref));if(!parent)continue;parent._scsLeagueRows.push(row);if(new Date(row.updated_at||0)>new Date(parent.updated_at||0))parent.updated_at=row.updated_at;}
 return result.map(function(row){
  // A main tournament is Completed only when explicitly marked so.
  if(scsMyTournamentCompleted(row))return row;
  const events=(row.state||{}).events;
  const currentIds=Array.isArray(events)?new Set(events.map(e=>String(e.id||e._scsClientTournamentId||''))):null;
  const seen=new Set();
  const children=(row._scsLeagueRows||[]).filter(function(child){
   const state=child.state||{};
   const id=String(state._scsGroupEventId||state._scsKoEventId||state._scsClientTournamentId||child.id||'');
   if(currentIds&&id&&!currentIds.has(id))return false;
   if(id&&seen.has(id))return false;if(id)seen.add(id);
   return true;
  });
  const started=scsMyTournamentStarted(row)||children.some(scsMyTournamentStarted);
  return {...row,status:started?'live':row.status||'draft'};
 });
}

function scsTournamentCardDate(row,completed){
 if(row._scsLocalOnly)return {label:'Saved on this device',datetime:''};
 const finished=completed&&(row.completed_at||(row.state||{}).completedAt||(row.state||{}).completed_at);
 const value=finished||row.updated_at;if(!value)return {label:'Saved online',datetime:''};
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return {label:'Saved online',datetime:''};
 const day=date.toLocaleDateString(undefined,{day:'numeric',month:'short',...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});
 const time=date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
 return {label:(finished?'Completed ':'Updated ')+day+' · '+time,datetime:date.toISOString()};
}

/* The sole startup/navigation controller. No extra membership downloads. */
export function startupPage(module,session){return !session?'login':module==='scoreboard'?'scoreboard':session.clubId?'home':'clubs';}
const tournamentFlights=new Map(),tournamentRows=new Map();
export async function loadClubTournaments(ctx,force=false){
 if(!ctx?.clubId)throw Error('Select a club first.');
 const scope=JSON.stringify([ctx.accountId,ctx.clubId,ctx.sessionToken]);
 if(force)tournamentRows.delete(scope);
 if(tournamentRows.has(scope))return tournamentRows.get(scope);
 if(tournamentFlights.has(scope))return tournamentFlights.get(scope);
 const task=(async()=>{
  const rows=[],ids=new Set(),limit=200;
  for(let offset=0;offset<20000;offset+=limit){
   const query=new URLSearchParams({club_id:'eq.'+ctx.clubId,status:'in.(draft,live,completed)',select:'*',order:'id.asc',limit:String(limit),offset:String(offset)}).toString();
   const page=await post('tournaments','/v2/tournament/store/get',{table:'tournaments',query,clubId:ctx.clubId,prefer:'return=representation',userAccountId:ctx.accountId,sessionToken:ctx.sessionToken},15000);
   if(!Array.isArray(page)||page.length>limit)throw Error('Invalid tournament list response.');
   for(const row of page){if(!row?.id||String(row.club_id)!==ctx.clubId||!row.state||typeof row.state!=='object'||Array.isArray(row.state)||!['group','knockout','team'].includes(row.format)||!['draft','live','completed'].includes(row.status)||!row.updated_at||ids.has(row.id))throw Error('Invalid or incomplete club tournament record.');ids.add(row.id);rows.push(row);}
   if(page.length<limit){tournamentRows.set(scope,rows);return rows;}
  }
  throw Error('Tournament list exceeds download limit.');
 })().finally(()=>tournamentFlights.delete(scope));
 tournamentFlights.set(scope,task);return task;
}
function scsRefreshHomeLiveTournaments(rows,onOpen){
 const grouped={Live:[],Draft:[],Completed:[]};
 for(const row of scsGroupKnockoutTournamentRows(rows))grouped[scsMyTournamentCompleted(row)?'Completed':scsMyTournamentStarted(row)?'Live':'Draft'].push(row);
 for(const [label,items] of Object.entries(grouped)){
  const list=id('scsTournamentHome'+label+'List');id('scsTournamentHome'+label+'Count').textContent=String(items.length);list.replaceChildren();
  if(!items.length){list.append(node('div','scs-tmgr-empty','No '+label.toLowerCase()+' tournaments.'));continue;}
  for(const row of items){
   const tone=label.toLowerCase(),card=node('article','scs-tmgr-tournament-card '+row.format),top=node('header','scs-tm-card-top');
   top.append(node('small','scs-tm-card-format','TOURNAMENT'),node('span','scs-tm-status scs-tm-status-'+tone,label));
   const body=node('button','scs-tmgr-tournament-open'),date=scsTournamentCardDate(row,label==='Completed');
   const time=node('time','scs-tm-card-date',date.label);if(date.datetime)time.dateTime=date.datetime;
   body.type='button';body.onclick=()=>onOpen(row);body.append(node('strong','scs-tm-card-title',row.title||row.state.title||'Tournament'),time,node('span','scs-tm-card-action',label==='Completed'?'View results →':label==='Draft'?'Continue setup →':'Open Tournament →'));card.append(top,body);list.append(card);
  }
 }
}
/* V2 tournament/access contract, reused by creation and entry. */
const accessGrants=new Map();
const accessMeta=state=>Object.fromEntries(['id','_scsMainTournament','_scsClientTournamentId','_scsGroupEventId','_scsKoEventId','_scsCourtPoolEventId','_scsParentTournamentId','_scsKoMainId','_scsTeamMainId'].filter(k=>state[k]!=null).map(k=>[k,state[k]]));
function accessDevice(){const key='scs-v3:extract:editor-device';try{let v=localStorage.getItem(key);if(!v){v=crypto.randomUUID();localStorage.setItem(key,v);}return 'browser:'+v;}catch{return 'browser:'+crypto.randomUUID();}}
let editorDevice;
function accessKey(ctx,row){return JSON.stringify([ctx.accountId,ctx.clubId,ctx.sessionToken,row.id]);}
async function accessRequest(ctx,row,action,password='',accessToken){
 if(!ctx?.clubId||String(row?.club_id)!==ctx.clubId||!row?.id||!['status','set','unlock'].includes(action))throw Error('Invalid tournament access.');
 editorDevice ||= accessDevice();
 const info=await post('tournaments','/v2/tournament/access',{action,clubId:ctx.clubId,eventId:row.id,state:accessMeta(row.state),parent:row.state._scsParentTournamentId||'',device:editorDevice,userAccountId:ctx.accountId,sessionToken:ctx.sessionToken,accessToken,password},15000);
 if(!info.enabled)throw Error('Tournament password service is unavailable.');
 return info;
}
export async function tournamentAccess(ctx,row,action,password=''){
 if(!ctx?.clubId||String(row?.club_id)!==ctx.clubId||!row?.id||row.state?._scsMainTournament!==true||!['status','unlock'].includes(action))throw Error('Invalid tournament access.');
 const key=accessKey(ctx,row),previous=accessGrants.get(key);
 if(previous&&previous.expires<=Date.now())accessGrants.delete(key);
 const grant=accessGrants.get(key);
 const info=await accessRequest(ctx,row,action,password,grant?.accessToken);
 if(action==='unlock'){
  if(!info.accessToken||info.admin!==true||!(Number(info.ttlMs)>0))throw Error('Tournament admin access was not granted.');
  accessGrants.set(key,{accessToken:info.accessToken,expires:Date.now()+Number(info.ttlMs)});
  return {authorized:true,adminConfigured:true};
 }
 return {authorized:!!(grant&&info.authorized),adminConfigured:info.adminConfigured===true};
}
// Use only current master event metadata. Never list removed historical child events.
export function tournamentEventRows(parent){
 const state=parent.state||{},children=parent._scsLeagueRows||[];
 const events=Array.isArray(state.events)?state.events:children.map(row=>({id:row.state?._scsClientTournamentId||row.id,title:row.title}));
 return events.map(event=>{
  const id=String(event.id||event._scsClientTournamentId||'');
  const child=children.find(r=>String(r.state?._scsGroupEventId||r.state?._scsKoEventId||r.state?._scsClientTournamentId||r.id)===id);
  return {id,title:event.title||event.name||child?.title||'Event',format:event.format||child?.state?._scsEventFormat||parent.format,status:child?scsMyTournamentDisplayStatus(child):'draft',available:!!child,updated_at:child?.updated_at};
 });
}

/* One local journal for V3, scoped exactly like the V2 tournament journal.
   Drafts are never submitted to the server before explicit publication. */
let draftDB;
function openDraftDB(){
 if(!draftDB)draftDB=new Promise((resolve,reject)=>{
  const req=indexedDB.open('scs-v3-tournament-local',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('scopes',{keyPath:'key'});
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Close other V3 tabs to open local drafts.'));
 }).catch(error=>{draftDB=null;throw error;});
 return draftDB;
}
const draftScope=ctx=>JSON.stringify([ctx.accountId,ctx.clubId]);
async function draftTransaction(ctx,change=null){
 if(!ctx?.accountId||!ctx.clubId)throw Error('Select a club first.');
 const db=await openDraftDB(),scope=draftScope(ctx);
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('scopes',change?'readwrite':'readonly'),store=tx.objectStore('scopes'),req=store.get(scope);let result,error;
  req.onsuccess=()=>{try{const bundle=req.result||{key:scope,rows:[],pending:{}};result=change?change(bundle):bundle.rows;if(change)store.put(bundle);}catch(e){error=e;tx.abort();}};
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(error||tx.error);tx.onabort=()=>reject(error||tx.error||Error('Local draft save failed.'));
 });
}
export const readLocalDrafts=ctx=>draftTransaction(ctx);
const normalizedName=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
function validDraftInput(name,pin,confirm){const value=String(name||'').trim();if(!value||value.length>100)throw Error('Enter a name (up to 100 characters).');if(!/^[0-9]{4}$/.test(pin))throw Error('Use exactly 4 digits for the PIN.');if(pin!==confirm)throw Error('Passwords do not match.');return value;}
export function groupParentState(id,title,courtCount){
 if(!Number.isSafeInteger(courtCount)||courtCount<1)throw Error('Enter at least one court.');
 return {id,_scsClientTournamentId:id,_scsCloudTournamentId:id,_scsMainTournament:true,_scsTournamentFormat:'group',events:[],activeEventId:null,createdAt:new Date().toISOString(),title,courtCount};
}
export function groupEventState(id,parent,title,playersPerEntry){
 if(![1,2].includes(playersPerEntry))throw Error('Choose Singles or Doubles.');
 return {_scsCloudTournamentId:id,_scsClientTournamentId:id,_scsGroupEventId:id,_scsKoEventId:id,_scsCourtPoolEventId:id,_scsParentTournamentId:parent._scsClientTournamentId||parent.id,_scsMainTournament:false,title,_scsParentFormat:'group',_scsEventFormat:'group',playersPerEntry,created:false,assistMode:true,config:{groups:0,per:0,knockouts:0,top:0,bottom:0},pool:[],selectedPlayerDetails:[],teamDrafts:[],assignments:{},matches:[],started:false};
}
function draftRow(ctx,st){return {id:st._scsCloudTournamentId,club_id:ctx.clubId,format:'group',title:st.title,status:'draft',state_version:1,state:st,created_by:ctx.accountId,updated_at:new Date().toISOString(),_scsLocalOnly:true};}
function sameCurrent(ctx){const c=context('tournaments');return c?.accountId===ctx.accountId&&c?.clubId===ctx.clubId&&c?.sessionToken===ctx.sessionToken;}
function requireCurrent(ctx){if(!sameCurrent(ctx))throw Error('The account or club changed. Reopen the tournament.');}
function canCreateTournament(ctx){const s=state('tournaments');return !!ctx&&availableClubs('tournaments').some(c=>c.id===ctx.clubId&&(c.role!=='member'||s.snapshot?.managerGrants.some(g=>String(g.club_id)===ctx.clubId&&g.organiser_verified===true)));}
function scopeGrant(ctx,row){if(!ctx||!row)return null;const grant=accessGrants.get(accessKey(ctx,row));return grant?.expires>Date.now()?grant:null;}
async function provisionPIN(ctx,row,pin,parent=null){
 requireCurrent(ctx);
 const parentGrant=parent&&scopeGrant(ctx,parent);
 if(parent&&!parentGrant)throw Error('Reopen Prepare Tournament and confirm the admin PIN.');
 const info=await accessRequest(ctx,row,'status','',parentGrant?.accessToken);requireCurrent(ctx);
 // On a retry, never reset an already configured PIN.
 let unlocked;
 if(!info.configured&&!(row.state._scsMainTournament&&info.adminConfigured)){
  await accessRequest(ctx,row,'set',pin,parentGrant?.accessToken);requireCurrent(ctx);
 }
 unlocked=await accessRequest(ctx,row,'unlock',pin);requireCurrent(ctx);
 if(!unlocked.accessToken||!(Number(unlocked.ttlMs)>0)||row.state._scsMainTournament&&unlocked.admin!==true)throw Error('PIN authorization was not granted.');
 if(row.state._scsMainTournament)accessGrants.set(accessKey(ctx,row),{accessToken:unlocked.accessToken,expires:Date.now()+Number(unlocked.ttlMs)});
}
export async function createGroupTournament(ctx,{name,courts,pin,confirm}){
 const title=validDraftInput(name,pin,confirm);if(!canCreateTournament(ctx))throw Error('Club owner or authorized manager required.');
 groupParentState('validation',title,courts);requireCurrent(ctx);
 const server=await loadClubTournaments(ctx,true);requireCurrent(ctx);
 if(server.some(r=>r.state._scsMainTournament&&normalizedName(r.title||r.state.title)===normalizedName(title)))throw Error('This tournament name is already used in this club.');
 const pendingKey='t:'+normalizedName(title);
 const row=await draftTransaction(ctx,b=>{
  if(b.rows.some(r=>r.state._scsMainTournament&&normalizedName(r.title)===normalizedName(title)))throw Error('This tournament name is already used in this club.');
  const id=b.pending[pendingKey]||crypto.randomUUID();b.pending[pendingKey]=id;
  return draftRow(ctx,groupParentState(id,title,courts));
 });
 await provisionPIN(ctx,row,pin);
 await draftTransaction(ctx,b=>{if(!b.rows.some(r=>r.id===row.id))b.rows.push(row);delete b.pending[pendingKey];});
 return row;
}
export async function createGroupEvent(ctx,parent,{name,playersPerEntry,pin,confirm}){
 const title=validDraftInput(name,pin,confirm);requireCurrent(ctx);
 if(!parent._scsLocalOnly||parent.format!=='group'||!scopeGrant(ctx,parent))throw Error('Reopen Prepare Tournament and confirm the admin PIN.');
 const pendingKey='e:'+parent.id+':'+normalizedName(title);
 const child=await draftTransaction(ctx,b=>{
  const p=b.rows.find(r=>r.id===parent.id&&r.state._scsMainTournament);if(!p)throw Error('This draft is no longer available.');
  if(p.state.events.some(e=>normalizedName(e.title)===normalizedName(title)))throw Error('This event name is already used in this tournament.');
  const id=b.pending[pendingKey]||crypto.randomUUID();b.pending[pendingKey]=id;
  return draftRow(ctx,groupEventState(id,p.state,title,playersPerEntry));
 });
 await provisionPIN(ctx,child,pin,parent);
 return draftTransaction(ctx,b=>{
  const p=b.rows.find(r=>r.id===parent.id&&r.state._scsMainTournament);if(!p)throw Error('This draft is no longer available.');
  if(!p.state.events.some(e=>e.id===child.id)){
   if(p.state.events.some(e=>normalizedName(e.title)===normalizedName(title)))throw Error('This event name is already used in this tournament.');
   p.state.events.push({id:child.id,title,playersPerEntry,format:'group'});p.state.activeEventId=child.id;p.updated_at=child.updated_at;b.rows.push(child);
  }
  delete b.pending[pendingKey];return p;
 });
}
// Shared V2 roster contract and Group Assist step 1.
const rosterCache=new Map(),rosterFlights=new Map();
export async function rosterRequest(ctx,op,args={}){
 requireCurrent(ctx);
 const key=JSON.stringify([ctx.accountId,ctx.clubId,ctx.sessionToken,op,args]);
 if(rosterCache.has(key))return rosterCache.get(key);
 if(rosterFlights.has(key))return rosterFlights.get(key);
 const work=(async()=>{const result=await post('tournaments','/v2/tournament/roster',{userAccountId:ctx.accountId,currentClub:ctx.clubId,sessionToken:ctx.sessionToken,op,args},15000);requireCurrent(ctx);
 if(op==='list'&&(!result?.parent?.id||!Array.isArray(result.clubs))||op==='players'&&!Array.isArray(result?.rows))throw Error('Invalid roster response.');
 rosterCache.set(key,result);return result;})().finally(()=>rosterFlights.delete(key));rosterFlights.set(key,work);return work;
}
export function rosterDetails(rows,club){
 const seen=new Set();return rows.filter(r=>String(r.club_id)===String(club.id)&&String(r.nickname||'').trim()).map(r=>{const g=String(r.players?.gender||'').toLowerCase(),n=Number(r.players?.level);return {playerId:r.player_id||null,player:String(r.nickname).trim(),subClubId:String(club.id),subClub:String(club.name||''),gender:/^(f|female|woman|women|lady|ladies|l)$/.test(g)?'Female':/^(m|male|man|men)$/.test(g)?'Male':r.players?.gender||null,level:Number.isInteger(n)&&n>=1&&n<=5?n:null};}).filter(p=>{const k=playerKey(p);if(seen.has(k))return false;seen.add(k);return true;});
}
const playerKey=p=>p.playerId?'id:'+p.playerId:'name:'+p.subClubId+':'+normalizedName(p.player);
export function applyGroupRoster(st,details){
 const before=JSON.stringify(st.teamDrafts);
 const byId=new Map(),names=new Set();
 for(const p of details){const name=normalizedName(p.player),key=playerKey(p);if(!name)throw Error('Player name is empty.');if(byId.has(key))continue;if(names.has(name))throw Error('Two players have the same nickname. Use distinct nicknames in Players Manager.');names.add(name);byId.set(key,p);}
 const selected=[...byId.values()],pool=selected.map(p=>p.player);
 if(st.playersPerEntry===1&&pool.length>64)throw Error('Maximum 64 Singles players.');
 if(st.playersPerEntry===2&&st.teamDrafts.some(t=>t.some(p=>!pool.includes(p))))throw Error('Remove the affected team before removing its players.');
 st.selectedPlayerDetails=selected;st.pool=pool;if(st.playersPerEntry===1)st.teamDrafts=pool.map(p=>[p]);
 invalidateRosterApproval(st,before);
}
export function editGroupTeam(st,index,players){
 const before=JSON.stringify(st.teamDrafts);
 if(st.playersPerEntry!==2)throw Error('Singles does not need teams.');
 if(index!==null&&(!Number.isInteger(index)||index<0||index>=st.teamDrafts.length))throw Error('Team no longer exists.');
 if(players===null){if(index===null)throw Error('Choose a team.');st.teamDrafts.splice(index,1);}
 else{
  if(players.length!==2||new Set(players).size!==2||players.some(p=>!st.pool.includes(p)||st.teamDrafts.some((t,i)=>i!==index&&t.includes(p))))throw Error('Select exactly two available players.');
  if(index===null){if(st.teamDrafts.length>=64)throw Error('Maximum 64 teams.');st.teamDrafts.push([...players]);}else st.teamDrafts[index]=[...players];
 }
 invalidateRosterApproval(st,before);
}
export function groupRosterComplete(st){return st.teamDrafts.length>=2&&st.teamDrafts.every(t=>t.length===st.playersPerEntry&&t.every(p=>st.pool.includes(p)))&&new Set(st.teamDrafts.flat()).size===st.teamDrafts.flat().length;}
// V2 Group Assist step 2: Group-only setup and the same slot-preservation rule.
function groupLabel(i){let out='';do{out=String.fromCharCode(65+i%26)+out;i=Math.floor(i/26)-1}while(i>=0);return out}
function groupSizes(config){return Array.from({length:Number(config.groups)||0},(_,g)=>Number(config.groupSizes?.[g]??config.per)||0);}
function groupSlotIds(sizes){return sizes.flatMap((size,g)=>Array.from({length:size},(_,t)=>g+':'+t));}
export function groupSetupStatus({teamDrafts,playersPerEntry,config}){
 const count=teamDrafts.filter(team=>Array.isArray(team)&&team.length===playersPerEntry&&team.every(name=>String(name||'').trim())).length,groups=Number(config.groups),per=Math.ceil(count/groups),minimum=Math.floor(count/groups),sizes=Number.isInteger(groups)&&groups>0&&groups<=64?Array.from({length:groups},(_,g)=>minimum+(g<count%groups?1:0)):[];
 let message='';if(count<2)message=playersPerEntry===1?'Select at least 2 players before setting up groups.':'Form at least 2 complete teams before setting up groups.';else if(!Number.isInteger(groups)||groups<1)message='Enter the number of groups to calculate teams per group.';else if(groups>64||minimum<2||per>64)message='Choose groups with at least 2 actual teams each.';
 const distributionValid=!message;if(distributionValid){const byes=groups*per-count;message=sizes.map((n,g)=>'Group '+groupLabel(g)+': '+n+' teams'+(n<per?' + 1 BYE':'')).join(' · ');if(!byes)message=count+' teams ÷ '+groups+' groups = '+per+' teams per group.';}
 return {count,per:distributionValid?per:0,sizes:distributionValid?sizes:[],distributionValid,valid:distributionValid,message};
}

export function confirmGroupSetup(st,groups){
 if(!groupRosterComplete(st)||st.groupUserApprovals?.[1]!==JSON.stringify(st.teamDrafts))throw Error('Confirm Players and Teams first.');
 const {teamDrafts,playersPerEntry,assignments}=st,config={...st.config,groups:Number(groups)};
 const status=groupSetupStatus({...st,config});if(!status.valid)throw Error(status.message);
 config.per=status.per;config.groupSizes=status.sizes;st.config=config;st.assistPatternReady=true;
 const expected=groupSlotIds(groupSizes(config)),key=team=>JSON.stringify((team||[]).slice().sort()),preserve=Object.keys(assignments).length===expected.length&&expected.every(k=>Array.isArray(assignments[k])&&assignments[k].length===playersPerEntry)&&JSON.stringify(expected.map(k=>key(assignments[k])).sort())===JSON.stringify(teamDrafts.map(key).sort());
 if(!preserve){st.assignments={};expected.forEach((slot,i)=>st.assignments[slot]=teamDrafts[i].slice());}
 st.groupUserApprovals={1:JSON.stringify(teamDrafts),2:JSON.stringify([config.groups,config.per,config.groupSizes])};
}
function invalidateRosterApproval(st,before){
 if(before===JSON.stringify(st.teamDrafts))return;
 st.assignments={};st.assistPatternReady=false;st.config={...st.config,per:0,groupSizes:[]};delete st.groupUserApprovals;
}
export async function updateGroupDraft(ctx,parent,eventId,change){
 requireCurrent(ctx);if(!parent?._scsLocalOnly||!scopeGrant(ctx,parent))throw Error('Reopen Prepare Tournament and confirm the admin PIN.');
 return draftTransaction(ctx,b=>{
  requireCurrent(ctx);if(!scopeGrant(ctx,parent))throw Error('Admin access expired. Reopen Prepare Tournament.');
  const p=b.rows.find(r=>r.id===parent.id&&r.state._scsMainTournament),meta=p?.state.events.find(e=>e.id===eventId),e=b.rows.find(r=>r.id===eventId&&r.state._scsParentTournamentId===p?.state._scsClientTournamentId);
  if(!meta||!e||!e._scsLocalOnly||e.format!=='group'||e.state.started||e.state.created||e.state.matches.length)throw Error('Only an unstarted local Group draft can be edited.');
  change(e.state);meta.teams=e.state.teamDrafts.length;p.updated_at=e.updated_at=new Date().toISOString();return e;
 });
}
function bootWorkspace(){
 const module=document.body.dataset.module,root=id('authOverlay');
 let busy=false,homeGeneration=0,activeTournament=null,entryGeneration=0,activeEvent=null,chooserGeneration=0;
 function screen(name){
  for(const k of ['authWelcome','authLogin','authSignedIn','scsTournamentManager','scsTournamentAccessChoice','scsTournamentOverview','scs-api-create-overlay','scsGroupPrepare','scsGroupAddEvent','scsGroupAssist','scsGroupRoster','scsGroupPicker','scsGroupSetup'])id(k).hidden=k!==name;
  root.querySelector('.auth-app-header').hidden=['scsTournamentManager','scsTournamentAccessChoice','scsTournamentOverview','scs-api-create-overlay','scsGroupPrepare','scsGroupAddEvent','scsGroupAssist','scsGroupRoster','scsGroupPicker','scsGroupSetup'].includes(name);
 }
 function status(text,error=false){const e=id('welcomeStatus');e.textContent=text;e.classList.toggle('auth-error',error);}
 function lock(value){busy=value;for(const e of root.querySelectorAll('button:not(#authHeaderThemeToggle),input,select'))e.disabled=value||e.hasAttribute('data-pending');}
 function closeMenu(){id('scsTournamentSideMenu').classList.remove('is-open');id('scsTournamentSideMenu').setAttribute('aria-hidden','true');id('tournamentMenuOpen').setAttribute('aria-expanded','false');id('tournamentMenuShade').hidden=true;}
 function showClubs(){const ctx=context(module);if(!ctx){screen('authWelcome');return;}++homeGeneration;++entryGeneration;activeTournament=null;showClubView(module,ctx,logout,route,route);screen('authSignedIn');}
 async function home(){
  const ctx=context(module);if(!ctx?.clubId){route();return;}
  ++entryGeneration;activeTournament=null;const generation=++homeGeneration,club=availableClubs(module).find(c=>c.id===ctx.clubId);
  id('scsHomeNewTournament').hidden=!canCreateTournament(ctx);sport(club?.sport);id('tournamentClubName').textContent=club?.name||'SCS';closeMenu();screen('scsTournamentManager');
  const status=id('scsTournamentDataStatus');status.textContent='Downloading club tournaments…';
  for(const key of ['Live','Draft','Completed']){id('scsTournamentHome'+key+'List').replaceChildren();id('scsTournamentHome'+key+'Count').textContent='—';}
  const current=()=>generation===homeGeneration&&context(module)?.accountId===ctx.accountId&&context(module)?.clubId===ctx.clubId;
  try{const local=await readLocalDrafts(ctx);if(!current())return;if(local.length){scsRefreshHomeLiveTournaments(local,openTournament);id('scsTournamentHomeDraftList').closest('details').open=true;}const rows=await loadClubTournaments(ctx);if(!current())return;scsRefreshHomeLiveTournaments(mergeTournamentDrafts(rows,local),openTournament);status.textContent='Club tournament list loaded.';}
  catch(error){if(!current())return;status.textContent=error.message+' ';const retry=node('button',null,'Retry download');retry.type='button';retry.onclick=home;status.append(retry);}
 }
 function openTournament(row){
  const ctx=context(module);if(!ctx||String(row.club_id)!==ctx.clubId||!row.state?._scsMainTournament)return;
  ++entryGeneration;activeTournament=row;id('scsTournamentAccessChoice').querySelector('[data-entry-title]').textContent=row.title||row.state.title||'Tournament';
  const prepare=id('scsTournamentAccessChoice').querySelector('[data-entry-admin]');const editable=!!row._scsLocalOnly&&row.format==='group'&&!scsMyTournamentStarted(row);prepare.disabled=!editable;prepare.toggleAttribute('data-pending',!editable);prepare.querySelector('small').textContent=editable?'Create events, teams and draws':row.format!=='group'?'Group-only setup in V3 for now':'Online tournament — editing not yet available in V3';prepare.querySelector('.scs-soft-action').textContent=editable?'Open setup →':'Read only';id('scsTournamentAccessChoice').querySelector('[data-entry-status]').textContent=editable?'':row.format==='group'?'To prepare a new Group tournament, use the + button on Tournament Home.':'';screen('scsTournamentAccessChoice');
 }
 function paintOverview(row){
  const host=id('scsTournamentOverviewList');host.replaceChildren();
  const heading=node('div','scs-tm-family-head');heading.append(node('h3',null,row.title||row.state.title||'Tournament'),node('p',null,'Events · View only'));host.append(heading);
  const rows=tournamentEventRows(row);
  if(!rows.length)host.append(node('div','scs-tmgr-empty','No events have been added yet.'));
  for(const event of rows){
   const card=node('article','scs-tmgr-tournament-card '+event.format),top=node('header','scs-tm-card-top');
   top.append(node('small','scs-tm-card-format',String(event.format||'').toUpperCase()),node('span','scs-tm-status scs-tm-status-'+event.status,event.status==='live'?'Live':event.status==='completed'?'Completed':'Draft'));
   const body=node('div','scs-tmgr-tournament-open');body.append(node('strong','scs-tm-card-title',event.title),node('span','scs-tm-card-date',event.available?scsTournamentCardDate(event,event.status==='completed').label:'Event not available'));card.append(top,body);host.append(card);
  }
  screen('scsTournamentOverview');
 }
 async function openOverview(destination='overview'){
  const row=activeTournament,ctx=context(module),generation=entryGeneration;
  if(!row||!ctx||destination==='prepare'&&(!row._scsLocalOnly||row.format!=='group'||scsMyTournamentStarted(row)))return;
  const button=id('scsTournamentAccessChoice').querySelector(destination==='prepare'?'[data-entry-admin]':'[data-entry-overview]'),status=id('scsTournamentAccessChoice').querySelector('[data-entry-status]');
  const current=()=>generation===entryGeneration&&activeTournament===row&&context(module)?.sessionToken===ctx.sessionToken&&context(module)?.clubId===ctx.clubId;
  button.disabled=true;status.textContent='Checking tournament access…';
  try{
   const info=await tournamentAccess(ctx,row,'status');if(!current())return;
   if(info.authorized){status.textContent='';destination==='prepare'?await paintPrepare(row):paintOverview(row);return;}
   if(!info.adminConfigured)throw Error('Set the tournament admin password in V2 before opening this overview.');
   const dialog=id('scsTournamentPin'),input=id('tournamentPinValue'),form=id('tournamentPinForm'),pinStatus=id('tournamentPinStatus'),submit=form.querySelector('[type="submit"]');
   input.value='';input.maxLength=4;input.minLength=4;input.pattern='[0-9]{4}';input.inputMode='numeric';input.placeholder='4-digit PIN';pinStatus.textContent='';id('tournamentPinLegacy').textContent='Use existing password';submit.disabled=false;
   id('tournamentPinLegacy').onclick=()=>{const legacy=input.maxLength===4;input.value='';input.maxLength=legacy?64:4;input.minLength=legacy?0:4;input.pattern=legacy?'.*':'[0-9]{4}';input.inputMode=legacy?'text':'numeric';input.placeholder=legacy?'Existing password':'4-digit PIN';id('tournamentPinLegacy').textContent=legacy?'Use 4-digit PIN':'Use existing password';input.focus();};
   id('tournamentPinCancel').onclick=()=>dialog.close();
   dialog.onclose=()=>{input.value='';status.textContent='';button.disabled=false;};
   form.onsubmit=async event=>{event.preventDefault();const password=input.value;input.value='';submit.disabled=true;pinStatus.textContent='Checking…';try{await tournamentAccess(ctx,row,'unlock',password);if(!dialog.open||!current())return;dialog.close();destination==='prepare'?await paintPrepare(row):paintOverview(row);}catch(error){if(dialog.open)pinStatus.textContent=error.message;}finally{submit.disabled=false;}};
   dialog.showModal();input.focus();status.textContent='';
  }catch(error){if(current())status.textContent=error.message;}
  finally{button.disabled=false;}
 }
 async function paintPrepare(row){
  const ctx=context(module);if(!ctx||!row._scsLocalOnly||row.format!=='group')return;
  const rows=await readLocalDrafts(ctx);if(!sameCurrent(ctx))return;
  const parent=rows.find(r=>r.id===row.id&&r.state._scsMainTournament);if(!parent)return;
  activeTournament={...parent,_scsLeagueRows:rows.filter(r=>r.state._scsParentTournamentId===parent.state._scsClientTournamentId)};
  id('groupPrepareTitle').textContent=parent.title;pageStatus('groupPrepare','');const host=id('groupPrepareEvents');host.replaceChildren();
  if(!parent.state.events.length)host.append(node('p','scs-team-event-empty','No events yet. Add an event to get started.'));
  for(const event of activeTournament.state.events){
   const card=node('button','scs-team-event-row'),copy=node('span','scs-team-event-details');
   copy.append(node('strong',null,event.title),node('small',null,(event.playersPerEntry===1?'Singles':'Doubles')+' · Group · Draft'));
   card.type='button';card.onclick=()=>openAssist(event.id);card.append(copy,node('span',null,'›'));host.append(card);
  }
  screen('scsGroupPrepare');
 }
 function pageStatus(page,message){id(page+'Status').textContent=message;}
 function action(label,fn,cls='scs-team-event-row'){const b=node('button',cls,label);b.type='button';b.onclick=fn;return b;}
 async function openAssist(eventId){
  const ctx=context(module),parent=activeTournament;
  try{if(!scopeGrant(ctx,parent))throw Error('Admin access expired. Reopen Prepare Tournament.');
   const rows=await readLocalDrafts(ctx);requireCurrent(ctx);if(activeTournament!==parent)return;
   activeEvent=rows.find(r=>r.id===eventId&&r.state._scsParentTournamentId===parent.state._scsClientTournamentId);
   if(!activeEvent)throw Error('Event is unavailable.');paintAssist();
  }catch(e){pageStatus('groupPrepare',e.message);}
 }
 function paintAssist(){
  const s=activeEvent.state;id('groupAssistEvent').textContent=s.title;
  const host=id('groupAssistSteps');host.replaceChildren();
  const complete=groupRosterComplete(s)&&s.groupUserApprovals?.[1]===JSON.stringify(s.teamDrafts);
  const steps=[s.playersPerEntry===1?'Players':'Players and Teams','Setup Groups','Assign '+(s.playersPerEntry===1?'Players':'Teams')+' to Groups','Sets & Points','Review'];
  const groupReady=complete&&s.assistPatternReady&&s.groupUserApprovals?.[2]===JSON.stringify([s.config.groups,s.config.per,s.config.groupSizes]);
  steps.forEach((label,i)=>{const b=action((i+1)+'. '+label+((i===0&&complete||i===1&&groupReady)?' ✓':''),i===0?paintRoster:paintGroupSetup,'scs-shared-assist-step scs-team-event-row');if(i>1||i===1&&!complete)b.disabled=true;host.append(b);});
  pageStatus('groupAssist','');screen('scsGroupAssist');
 }
 async function saveRoster(change,then=paintRoster,status='groupRoster'){
  if(busy)return;const ctx=context(module),parent=activeTournament,event=activeEvent;busy=true;pageStatus(status,'Saving…');
  try{const saved=await updateGroupDraft(ctx,parent,event.id,change);if(activeEvent!==event)return;activeEvent=saved;then();}
  catch(e){pageStatus(status,e.message);}finally{busy=false;}
 }
 function paintGroupSetup(){
  if(busy)return;
  const st=activeEvent.state,root=id('scsGroupSetup'),groups=root.querySelector('[data-config="groups"]'),per=root.querySelector('[data-config="per"]'),note=root.querySelector('[data-group-setup-status]'),done=root.querySelector('[data-assist-done="2"]');
  if(!groupRosterComplete(st)||st.groupUserApprovals?.[1]!==JSON.stringify(st.teamDrafts))return;
  groups.value=st.config.groups||'';
  function refreshGroupSetup(){
   const status=groupSetupStatus({...st,config:{...st.config,groups:Number(groups.value)}});
   per.disabled=!status.distributionValid;per.value=status.per||'';
   note.textContent=status.message;note.classList.toggle('is-invalid',!status.valid);done.disabled=!status.valid;
   root.querySelector('[data-available-entries]').textContent=status.count+(st.playersPerEntry===1?' players available':' formed teams available');
  }
  groups.oninput=refreshGroupSetup;
  done.onclick=()=>saveRoster(s=>confirmGroupSetup(s,Number(groups.value)),paintAssist,'groupSetup');
  refreshGroupSetup();pageStatus('groupSetup','');screen('scsGroupSetup');
 }
 function paintRoster(){
  const s=activeEvent.state,host=id('groupRosterCards');host.replaceChildren();
  id('groupRosterTitle').textContent=s.playersPerEntry===1?'Players':'Players and Teams';
  const card=(title,add,fn)=>{const c=node('section','scs-tm-pool'),head=node('div','scs-roster-head');head.append(node('strong',null,title),action(add,fn,'scs-roster-action'));c.append(head);host.append(c);return c;};
  const pool=card('Players ('+s.pool.length+')','+ Players Manager',openPlayerPicker);
  for(const p of s.pool){const row=node('div','scs-gt-player scs-team-level-row');row.append(node('span',null,p));if(s.playersPerEntry===1||!s.teamDrafts.some(t=>t.includes(p)))row.append(action('Remove',()=>saveRoster(st=>applyGroupRoster(st,(st.selectedPlayerDetails||[]).filter(d=>d.player!==p))),'scs-roster-action'));pool.append(row);}
  if(s.playersPerEntry===2){const teams=card('Teams ('+s.teamDrafts.length+')','+ Add Team',()=>openTeamPicker(null));
   s.teamDrafts.forEach((team,i)=>{const row=node('div','scs-tm-compact-team');row.append(node('strong',null,'Team '+(i+1)));team.forEach(p=>row.append(node('div',null,p)));const buttons=node('div','scs-roster-head');buttons.append(action('Edit team',()=>openTeamPicker(i),'scs-roster-action'),action('Remove team',()=>saveRoster(st=>editGroupTeam(st,i,null)),'scs-roster-action'));row.append(buttons);teams.append(row);});
  }
  id('groupRosterDone').disabled=!groupRosterComplete(s);pageStatus('groupRoster','');screen('scsGroupRoster');
 }
 function setupPicker(title,subtitle){id('groupPickerTitle').textContent=title;id('groupPickerLabel').textContent=subtitle;id('groupPickerClub').hidden=true;id('groupPickerList').replaceChildren();pageStatus('groupPicker','');id('groupPickerDone').disabled=true;screen('scsGroupPicker');return ++chooserGeneration;}
 function pickRow(name,detail,checked,change){const row=node('label','scs-gt-player scs-team-level-row scs-api-select-row'),box=node('input','scs-player-selection-check');box.type='checkbox';box.checked=checked;box.onchange=()=>change(box);const copy=node('span','scs-api-select-content');copy.append(node('strong',null,name));if(detail)copy.append(node('small',null,detail));row.append(box,copy);return row;}
 async function openPlayerPicker(){if(busy)return;
  const ctx=context(module),s=activeEvent.state,gen=setupPicker('Tournament Players Manager','Sub-event'),selected=new Map((s.selectedPlayerDetails||[]).map(p=>[playerKey(p),p])),select=id('groupPickerClub'),list=id('groupPickerList'),done=id('groupPickerDone');
  const current=()=>gen===chooserGeneration&&sameCurrent(ctx)&&!id('scsGroupPicker').hidden;
  const count=()=>{id('groupPickerCount').textContent='Selected players ('+selected.size+')';};count();select.hidden=false;select.replaceChildren(node('option',null,'Select sub-event'));select.options[0].value='';select.disabled=true;done.disabled=true;select.onchange=null;
  pageStatus('groupPicker','Loading sub-events…');
  try{const directory=await rosterRequest(ctx,'list');if(!current())return;
   const clubs=directory.clubs;for(const club of clubs){const o=node('option',null,club.name);o.value=String(club.id);select.append(o);}select.disabled=false;done.disabled=false;
   let request=0;select.onchange=async()=>{const n=++request,club=clubs.find(c=>String(c.id)===select.value);list.replaceChildren();pageStatus('groupPicker',club?'Loading players…':'');if(!club)return;
    try{const data=await rosterRequest(ctx,'players',{parentId:directory.parent.id,clubId:String(club.id)});if(!current()||n!==request)return;
     for(const p of rosterDetails(data.rows,club)){const key=playerKey(p);list.append(pickRow(p.player,[p.gender,p.level?'Level '+p.level:''].filter(Boolean).join(' · '),selected.has(key),box=>{if(box.checked)selected.set(key,p);else selected.delete(key);count();}));}
     pageStatus('groupPicker',list.children.length?'':'No registered players in this sub-event.');
    }catch(e){if(current()&&n===request)pageStatus('groupPicker',e.message);}
   };pageStatus('groupPicker',clubs.length?'':'No sub-events available.');if(clubs.length===1){select.selectedIndex=1;void select.onchange();}
   done.onclick=()=>saveRoster(st=>applyGroupRoster(st,[...selected.values()]),paintRoster,'groupPicker');
  }catch(e){if(current())pageStatus('groupPicker',e.message);}
 }
 function openTeamPicker(index){if(busy)return;
  const s=activeEvent.state;setupPicker(index===null?'Add Team':'Edit Team','Select two players');const selected=new Set(index===null?[]:s.teamDrafts[index]),list=id('groupPickerList'),done=id('groupPickerDone');
  const count=()=>{id('groupPickerCount').textContent='Selected players ('+selected.size+'/2)';done.disabled=selected.size!==2;};
  s.pool.filter(p=>!s.teamDrafts.some((t,i)=>i!==index&&t.includes(p))).forEach(p=>list.append(pickRow(p,'',selected.has(p),box=>{if(box.checked&&selected.size===2){box.checked=false;return;}if(box.checked)selected.add(p);else selected.delete(p);count();})));count();
  done.onclick=()=>saveRoster(st=>editGroupTeam(st,index,[...selected]),paintRoster,'groupPicker');
 }
 function showCreateTournament(){
  if(!canCreateTournament(context(module)))return;
  const form=id('groupCreateForm');form.reset();form.querySelector('[data-main-courts]').value='2';id('mainCreateStatus').textContent='';screen('scs-api-create-overlay');
 }
 function showCreateEvent(){
  if(!activeTournament?._scsLocalOnly)return;id('groupEventForm').reset();id('eventCreateStatus').textContent='';id('groupEventParent').textContent=activeTournament.title;screen('scsGroupAddEvent');
 }
 function route(){
  const ctx=context(module),page=startupPage(module,ctx);
  if(page==='login'){screen('authWelcome');return;}
  if(page==='home'){void home();return;}
  if(page==='clubs'){showClubs();return;}
  showClubView(module,ctx,logout,()=>{},()=>{});screen('authSignedIn');
 }
 async function logout(){if(busy)return;++homeGeneration;++entryGeneration;activeTournament=null;closeMenu();lock(true);let message='';try{await signOut(module);}catch(error){message=error.message;}finally{tournamentRows.clear();accessGrants.clear();rosterCache.clear();rosterFlights.clear();clearClubView();lock(false);screen('authWelcome');status(message);}}
 async function attempt(action,screenId){
  if(busy)return;lock(true);id('loginError').hidden=true;
  try{const ctx=await action();if(!ctx)throw Error('Sign-in could not be verified. Please retry.');route();}
  catch(error){if(screenId==='authLogin'){id('loginError').hidden=false;id('loginError').textContent=error.message;}else status(error.message,true);}
  finally{lock(false);}
 }
 async function boot(){
  try{const response=await fetch('./auth.html?v=Rev3-016');if(!response.ok)throw Error('The sign-in interface could not load.');root.innerHTML=await response.text();root.removeAttribute('aria-busy');bindTheme();
   root.querySelector('[data-scs-sport-brand]').textContent=module==='scoreboard'?'SCS Scoreboard':'SCS Tournaments';
   for(const button of root.querySelectorAll('[data-provider]'))button.onclick=()=>attempt(()=>signInProvider(module,button.dataset.provider,message=>status(message)),'authWelcome');
   id('openLogin').onclick=()=>{screen('authLogin');id('loginEmail').focus();};
   id('backLogin').onclick=()=>{screen('authWelcome');status('');};
   id('loginForm').onsubmit=e=>{e.preventDefault();const user=id('loginEmail').value,password=id('loginPassword').value;id('loginPassword').value='';void attempt(()=>signInPassword(module,user,password),'authLogin');};
   id('tournamentMenuOpen').onclick=()=>{id('scsTournamentSideMenu').classList.add('is-open');id('scsTournamentSideMenu').setAttribute('aria-hidden','false');id('tournamentMenuOpen').setAttribute('aria-expanded','true');id('tournamentMenuShade').hidden=false;};
   id('tournamentMenuClose').onclick=closeMenu;id('tournamentMenuShade').onclick=closeMenu;id('tournamentMenuHome').onclick=closeMenu;
   id('tournamentMenuClubs').onclick=()=>{closeMenu();showClubs();};id('tournamentLogout').onclick=logout;
 const entry=id('scsTournamentAccessChoice');entry.querySelector('[data-entry-cancel]').onclick=()=>void home();entry.querySelector('[data-entry-overview]').onclick=()=>openOverview();entry.querySelector('[data-entry-admin]').onclick=()=>openOverview('prepare');entry.querySelector('form').onsubmit=e=>e.preventDefault();id('overviewBack').onclick=()=>{if(activeTournament)openTournament(activeTournament);else void home();};
   id('scsHomeNewTournament').onclick=showCreateTournament;
 id('groupCreateBack').onclick=()=>void home();id('groupPrepareBack').onclick=()=>openTournament(activeTournament);id('groupAddEvent').onclick=showCreateEvent;id('groupEventBack').onclick=()=>void paintPrepare(activeTournament);
 id('groupSetupBack').onclick=()=>{if(!busy)paintAssist();};id('groupAssistBack').onclick=()=>void paintPrepare(activeTournament);id('groupRosterBack').onclick=()=>{if(!busy)paintAssist();};id('groupPickerBack').onclick=()=>{if(busy)return;++chooserGeneration;paintRoster();};id('groupRosterDone').onclick=()=>saveRoster(st=>{if(!groupRosterComplete(st))throw Error('At least two complete entries are required.');st.groupUserApprovals={...st.groupUserApprovals,1:JSON.stringify(st.teamDrafts)};},paintAssist);
 const mainForm=id('groupCreateForm'),eventForm=id('groupEventForm');
 mainForm.querySelectorAll('[data-court-step]').forEach(b=>b.onclick=()=>{const n=mainForm.querySelector('[data-main-courts]');n.value=String(Math.max(1,Number(n.value)+Number(b.dataset.courtStep)));});
 mainForm.onsubmit=async e=>{e.preventDefault();if(busy)return;const ctx=context(module),fields={name:mainForm.querySelector('[data-main-name]').value,courts:Number(mainForm.querySelector('[data-main-courts]').value),pin:mainForm.querySelector('[data-main-password]').value,confirm:mainForm.querySelector('[data-main-password-confirm]').value};lock(true);id('mainCreateStatus').textContent='Creating…';try{const row=await createGroupTournament(ctx,fields);mainForm.reset();await paintPrepare(row);}catch(error){id('mainCreateStatus').textContent=error.message;}finally{lock(false);}};
 eventForm.onsubmit=async e=>{e.preventDefault();if(busy)return;const ctx=context(module),fields={name:eventForm.querySelector('[data-event-name]').value,playersPerEntry:Number(eventForm.querySelector('[data-players-per-entry]').value),pin:eventForm.querySelector('[data-event-password]').value,confirm:eventForm.querySelector('[data-event-password-confirm]').value};lock(true);id('eventCreateStatus').textContent='Creating…';try{const parent=await createGroupEvent(ctx,activeTournament,fields);eventForm.reset();await paintPrepare(parent);}catch(error){id('eventCreateStatus').textContent=error.message;}finally{lock(false);}};
 lock(true);try{await restore(module);route();}catch(error){screen('authWelcome');status(error.message,true);}finally{lock(false);}
  }catch(error){root.textContent=error.message;root.removeAttribute('aria-busy');}
 }
 void boot();
}
if(typeof document!=='undefined'){bindTheme();registerShell();if(document.body.dataset.module)bootWorkspace();}
