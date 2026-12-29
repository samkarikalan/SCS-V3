import {test} from 'node:test';import assert from 'node:assert/strict';
test('existing Worker login, scoped session, deduplicated restore and sign-out',async()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const calls=[],expiresAt=Date.now()+3600000,snapshot={profile:{id:'u1',nickname:'Member'},clubs:[],memberships:[],managerGrants:[],pending:[]};
 globalThis.fetch=async(url,opts)=>{calls.push({url,headers:opts.headers});return new Response(JSON.stringify(url.endsWith('/password/login')?{accountId:'u1',sessionToken:'mock',expiresAt,snapshot}:url.endsWith('/session/check')?{valid:true,expiresAt,snapshot}:{ok:true}),{status:200});};
 const auth=await import('../app.js');assert.equal(await auth.restore('tournaments'),null);assert.equal((await auth.signInPassword('tournaments','user','mock')).nickname,'Member');assert.equal(calls.length,1);assert.equal(await auth.restore('scoreboard'),null);
 const fresh=await import('../app.js?reload');const [a,b]=await Promise.all([fresh.restore('tournaments'),fresh.restore('tournaments')]);assert.equal(a.accountId,'u1');assert.equal(b.accountId,'u1');assert.equal(calls.length,2);assert.equal(calls[1].headers['X-SCS-App'],'tournaments');
 await fresh.signOut('tournaments');assert.equal(storage.has('scs-v3:extract:session:tournaments'),false);assert.equal(calls.length,3);
});

test('verified club selection uses snapshot, excludes pending and child clubs, restores selection',async()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const expiresAt=Date.now()+3600000;
 const snapshot={profile:{id:'u1',nickname:'Member'},clubs:[{id:'owned',name:'Owner',created_by:'u1'},{id:'joined',name:'Joined'},{id:'admin',name:'Admin'},{id:'organiser',name:'Organiser'},{id:'pending',name:'Pending'},{id:'unknown',name:'Unknown'},{id:'child',name:'Child',parent_club_id:'owned'}],memberships:[{club_id:'joined',nickname:'Member'},{club_id:'child'}],managerGrants:[{club_id:'admin',vault_verified:true},{club_id:'organiser',organiser_verified:true}],pending:[{club_id:'pending'}]};
 let calls=0;globalThis.fetch=async(url)=>{calls++;return new Response(JSON.stringify(url.endsWith('/password/login')?{accountId:'u1',sessionToken:'mock',expiresAt,snapshot}:{valid:true,expiresAt,snapshot}),{status:200});};
 const auth=await import('../app.js?clubs');
 await auth.signInPassword('tournaments','user','mock');
 assert.deepEqual(auth.availableClubs('tournaments').map(c=>c.id),['admin','joined','owned']);
 assert.throws(()=>auth.selectClub('tournaments','pending'));assert.throws(()=>auth.selectClub('tournaments','unknown'));
 auth.selectClub('tournaments','joined');assert.equal(auth.context('tournaments').clubId,'joined');assert.equal(calls,1);
 const fresh=await import('../app.js?clubsreload');await fresh.restore('tournaments');assert.equal(fresh.context('tournaments').clubId,'joined');assert.equal(calls,2);
 await auth.signInPassword('scoreboard','user','mock');assert.deepEqual(auth.availableClubs('scoreboard').map(c=>c.id),['admin','child','joined','organiser','owned']);auth.selectClub('scoreboard','organiser');auth.selectClub('scoreboard',null);assert.equal(auth.context('scoreboard').clubId,null);assert.equal(calls,3);
 snapshot.memberships=[];const revoked=await import('../app.js?revoked');await revoked.restore('tournaments');assert.equal(revoked.context('tournaments').clubId,null);assert.equal(calls,4);
});

test('consolidated startup skips valid login and club; actual read is scoped and deduplicated',async()=>{
 const app=await import('../app.js?flow');
 assert.equal(app.startupPage('tournaments',null),'login');
 assert.equal(app.startupPage('tournaments',{accountId:'u'}),'clubs');
 assert.equal(app.startupPage('tournaments',{accountId:'u',clubId:'club'}),'home');
 assert.equal(app.startupPage('scoreboard',{accountId:'u'}),'scoreboard');
 let calls=0;globalThis.fetch=async(url,opts)=>{calls++;assert.ok(new URL(url).pathname==='/v2/tournament/store/get');const body=JSON.parse(opts.body);assert.equal(body.clubId,'club');assert.equal(body.table,'tournaments');assert.equal(new URLSearchParams(body.query).get('club_id'),'eq.club');return new Response(JSON.stringify([{id:'t1',club_id:'club',state:{_scsMainTournament:true},status:'draft',format:'knockout',updated_at:'2026-01-01'}]),{status:200});};
 const ctx={accountId:'u',clubId:'club',sessionToken:'mock'};
 const [a,b]=await Promise.all([app.loadClubTournaments(ctx),app.loadClubTournaments(ctx)]);assert.equal(a[0].id,'t1');assert.deepEqual(a,b);await app.loadClubTournaments(ctx);assert.equal(calls,1);
});

test('tournament opening validates admin grant and never requests a password write',async()=>{
 const app=await import('../app.js?entrytest');
 globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
 const ctx={accountId:'u',clubId:'club',sessionToken:'mock'};
 const row={id:'parent',club_id:'club',format:'knockout',state:{_scsMainTournament:true,_scsClientTournamentId:'client',events:[{id:'e1',title:'M1'},{id:'e2',title:'M2'}]},_scsLeagueRows:[{id:'child',state:{_scsClientTournamentId:'e1'},status:'live'},{id:'removed',state:{_scsClientTournamentId:'removed'},status:'live'}]};
 const calls=[];globalThis.fetch=async(url,opts)=>{const data=JSON.parse(opts.body);calls.push(data);assert.ok(new URL(url).pathname==='/v2/tournament/access');assert.equal(data.clubId,'club');assert.equal(data.eventId,'parent');assert.ok(['status','unlock'].includes(data.action));return new Response(JSON.stringify(data.action==='status'?{enabled:true,adminConfigured:true,authorized:!!data.accessToken}:data.password==='1234'?{enabled:true,admin:true,accessToken:'test-grant',ttlMs:60000}:{enabled:true,admin:false,accessToken:'wrong',ttlMs:60000}),{status:200});};
 assert.deepEqual(await app.tournamentAccess(ctx,row,'status'),{authorized:false,adminConfigured:true});
 await assert.rejects(app.tournamentAccess(ctx,row,'unlock','1111'),/not granted/);
 assert.deepEqual(await app.tournamentAccess(ctx,row,'unlock','1234'),{authorized:true,adminConfigured:true});
 assert.equal((await app.tournamentAccess(ctx,row,'status')).authorized,true);
 await assert.rejects(app.tournamentAccess(ctx,{...row,club_id:'other'},'status'),/Invalid/);
 await assert.rejects(app.tournamentAccess(ctx,row,'set','1234'),/Invalid/);
 assert.equal(calls.length,4);
 assert.deepEqual(app.tournamentEventRows(row).map(x=>[x.id,x.status,x.available]),[['e1','live',true],['e2','draft',false]]);
});

test('Group-only creation uses V2 identities and no knockout stage',async()=>{
 const app=await import('../app.js?groupfirst');
 const parent=app.groupParentState('t','Open',3);assert.equal(parent._scsMainTournament,true);assert.equal(parent._scsTournamentFormat,'group');assert.equal(parent.courtCount,3);
 const e=app.groupEventState('e',parent,'Singles',1);assert.equal(e._scsParentTournamentId,'t');assert.equal(e.playersPerEntry,1);assert.deepEqual(e.config,{groups:0,per:0,knockouts:0,top:0,bottom:0});assert.deepEqual(e.matches,[]);
 assert.throws(()=>app.groupParentState('t','Open',0));assert.throws(()=>app.groupEventState('e',parent,'Invalid',3));
});

test('Group draft creation is local, PIN requests scoped, duplicate names rejected',async()=>{
 const app=await import('../app.js?draftflow');
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 // Minimal transaction double. Real browser IndexedDB verification remains separate.
 const data=new Map(),db={transaction:()=>{const tx={objectStore:()=>({get:k=>{const r={};queueMicrotask(()=>{r.result=structuredClone(data.get(k));r.onsuccess?.();queueMicrotask(()=>{if(!tx.aborted)tx.oncomplete?.()})});return r},put:v=>data.set(v.key,structuredClone(v))}),abort:()=>{tx.aborted=true;tx.onabort?.()}};return tx}};
 globalThis.indexedDB={open:()=>{const req={result:db};queueMicrotask(()=>req.onsuccess());return req}};
 const pins=new Map(),calls=[],expiresAt=Date.now()+3600000,snapshot={profile:{id:'u',nickname:'Manager'},clubs:[{id:'c',name:'Club',created_by:'u'}],memberships:[],managerGrants:[],pending:[]};
 globalThis.fetch=async(url,opts)=>{const d=JSON.parse(opts.body);calls.push([url,d.action]);let result;
 if(url.endsWith('/password/login'))result={accountId:'u',sessionToken:'mock',expiresAt,snapshot};
 else if(new URL(url).pathname==='/v2/tournament/store/get')result=[];
 else if(new URL(url).pathname==='/v2/tournament/access'){
  assert.equal(d.clubId,'c');const cfg=pins.has(d.eventId);
  if(d.action==='status')result={enabled:true,configured:cfg,adminConfigured:cfg,authorized:!!d.accessToken};
  if(d.action==='set'){assert.ok(!cfg);if(!d.state._scsMainTournament)assert.ok(d.accessToken);pins.set(d.eventId,d.password);result={enabled:true};}
  if(d.action==='unlock'){assert.equal(pins.get(d.eventId),d.password);result={enabled:true,admin:d.state._scsMainTournament,accessToken:'grant-'+d.eventId,ttlMs:60000};}
 }else if(new URL(url).pathname==='/v2/tournament/roster'){assert.equal(d.currentClub,'c');assert.equal(d.userAccountId,'u');assert.equal(d.sessionToken,'mock');result=d.op==='list'?{parent:{id:'c'},clubs:[{id:'sub',name:'Sub-event'}]}:d.op==='players'?{rows:[{club_id:'sub',player_id:'p1',nickname:'A'}]}:null;}else throw Error('Unexpected request');
 return new Response(JSON.stringify(result),{status:200});};
 await app.signInPassword('tournaments','user','mock');app.selectClub('tournaments','c');const ctx=app.context('tournaments');
 const parent=await app.createGroupTournament(ctx,{name:'Group Test',courts:2,pin:'1234',confirm:'1234'});assert.equal(parent._scsLocalOnly,true);
 const result=await app.createGroupEvent(ctx,parent,{name:'M1',playersPerEntry:1,pin:'5678',confirm:'5678'});
 assert.equal(result.state.events.length,1);const rows=await app.readLocalDrafts(ctx);assert.equal(rows.length,2);assert.equal(rows[1].state.config.knockouts,0);
 assert.equal(rows[1].state.playersPerEntry,1);assert.ok(!JSON.stringify(rows).includes('5678'));assert.equal((await app.readLocalDrafts({...ctx,clubId:'other'})).length,0);
 await assert.rejects(app.createGroupTournament(ctx,{name:' group test ',courts:2,pin:'1234',confirm:'1234'}),/already used/);
 const directories=await Promise.all([app.rosterRequest(ctx,'list'),app.rosterRequest(ctx,'list')]);assert.equal(directories[0].clubs[0].id,'sub');assert.deepEqual(directories[0],directories[1]);assert.equal((await app.rosterRequest(ctx,'players',{parentId:'c',clubId:'sub'})).rows[0].nickname,'A');assert.equal(calls.filter(([url])=>url.endsWith('/v2/tournament/roster')).length,2);
 const child=rows[1];const details=[{playerId:'p1',player:'A',subClubId:'sub'},{playerId:'p2',player:'B',subClubId:'sub'}];
 const saved=await app.updateGroupDraft(ctx,parent,child.id,st=>app.applyGroupRoster(st,details));assert.deepEqual(saved.state.teamDrafts,[['A'],['B']]);assert.equal(app.groupRosterComplete(saved.state),true);
 const recovered=await app.readLocalDrafts(ctx);assert.equal(recovered[0].state.events[0].teams,2);assert.deepEqual(recovered[1].state.pool,['A','B']);
 await assert.rejects(app.updateGroupDraft(ctx,parent,'unknown',()=>{}),/unstarted local/);
 await assert.rejects(app.updateGroupDraft({...ctx,clubId:'other'},parent,child.id,()=>{}),/changed/);
 await app.updateGroupDraft(ctx,parent,child.id,st=>{st.groupUserApprovals={1:JSON.stringify(st.teamDrafts)};app.confirmGroupSetup(st,1);});
 const groupSaved=await app.readLocalDrafts(ctx);assert.deepEqual(groupSaved[1].state.assignments,{'0:0':['A'],'0:1':['B']});
 await app.updateGroupDraft(ctx,parent,child.id,st=>app.confirmGroupSetup(st,1));
 assert.equal(calls.filter(x=>x[1]==='set').length,2);assert.ok(calls.every(([url])=>!url.includes('/store/post')));
});

test('Shared roster preserves V2 player details, Singles entries and unique Doubles teams',async()=>{
 const app=await import('../app.js?roster');
 const club={id:'sub',name:'Sub-event'};
 const roster=app.rosterDetails([{club_id:'sub',player_id:'1',nickname:'A',players:{gender:'f',level:3}},{club_id:'sub',player_id:'1',nickname:'A'},{club_id:'other',nickname:'X'},{club_id:'sub',player_id:'2',nickname:'B'},{club_id:'sub',player_id:'3',nickname:'C'},{club_id:'sub',player_id:'4',nickname:'D'}],club);
 assert.equal(roster.length,4);assert.equal(roster[0].gender,'Female');assert.equal(roster[0].level,3);
 const st=app.groupEventState('e',app.groupParentState('t','Event',2),'Doubles',2);
 app.applyGroupRoster(st,roster);assert.equal(app.groupRosterComplete(st),false);
 app.editGroupTeam(st,null,['A','B']);assert.throws(()=>app.editGroupTeam(st,null,['A','C']),/available/);
 app.editGroupTeam(st,null,['C','D']);assert.equal(app.groupRosterComplete(st),true);
 assert.throws(()=>app.applyGroupRoster(st,roster.slice(1)),/Remove the affected team/);
 assert.throws(()=>app.applyGroupRoster(st,[...roster,{...roster[0],playerId:'5'}]),/same nickname/);
 app.editGroupTeam(st,0,null);assert.equal(app.groupRosterComplete(st),false);
 app.applyGroupRoster(st,roster.slice(1));assert.deepEqual(st.pool,['B','C','D']);
});

test('Home preserves editable local draft on duplicate server identity but never overrides online progress',async()=>{
 const app=await import('../app.js?draftmerge');
 const parent={id:'p',club_id:'c',format:'group',status:'draft',_scsLocalOnly:true,state:app.groupParentState('p','Demo2',2)};
 const child={id:'e',club_id:'c',format:'group',status:'draft',_scsLocalOnly:true,state:app.groupEventState('e',parent.state,'M1',2)};
 parent.state.events=[{id:'e',title:'M1'}];
 const remote={...parent,_scsLocalOnly:undefined,state:{...parent.state,events:[]}};
 const remoteChild={...child,_scsLocalOnly:undefined};
 assert.deepEqual(app.mergeTournamentDrafts([remote,remoteChild],[parent,child]),[parent,child]);
 assert.deepEqual(app.mergeTournamentDrafts([{...remote,status:'live'}],[parent,child]),[{...remote,status:'live'}]);
 assert.deepEqual(app.mergeTournamentDrafts([remote,{...remoteChild,status:'live'}],[parent,child]),[remote,{...remoteChild,status:'live'}]);
 assert.deepEqual(app.mergeTournamentDrafts([remote],[]),[remote]);
 assert.deepEqual(app.mergeTournamentDrafts([],[parent,child]),[parent,child]);
});

test('V2 Group setup preserves distribution, slots and approval on local draft',async()=>{
 const app=await import('../app.js?groupsetup');
 const st=app.groupEventState('e',app.groupParentState('p','Event',2),'Singles',1);
 app.applyGroupRoster(st,Array.from({length:5},(_,i)=>({playerId:'p'+i,player:'Player '+i,subClubId:'sub'})));
 st.groupUserApprovals={1:JSON.stringify(st.teamDrafts)};
 assert.throws(()=>app.confirmGroupSetup(st,3),/at least 2 actual teams/);
 app.confirmGroupSetup(st,2);
 assert.deepEqual(st.config.groupSizes,[3,2]);assert.equal(st.config.per,3);assert.equal(Object.keys(st.assignments).length,5);
 const [x,y]=[st.assignments['0:0'],st.assignments['1:0']];st.assignments['0:0']=y;st.assignments['1:0']=x;
 app.confirmGroupSetup(st,2);assert.deepEqual(st.assignments['0:0'],y);
 app.applyGroupRoster(st,st.selectedPlayerDetails.slice(1));assert.deepEqual(st.assignments,{});assert.equal(st.assistPatternReady,false);
 assert.throws(()=>app.confirmGroupSetup(st,2),/Confirm Players/);
});
