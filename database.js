import {updateRegistration} from './registration-model.js?v=0.0.6';
import {updateEventDraft} from './event-model.js?v=0.0.6';
// Local tournament drafts only. This database is separate from V2 browser storage.
const NAME='scs-v3-local',VERSION=1,STORE='tournaments';
const sports=new Set(['badminton','pickleball']);
let opening;
function scope(context){
  const accountId=context?.accountId,clubId=context?.club?.id;
  if(typeof accountId!=='string'||!accountId||typeof clubId!=='string'||!clubId)throw Error('Select a verified club before accessing tournaments.');
  return {accountId,clubId};
}
export function createDraft(context,input,{id=crypto.randomUUID(),now=new Date().toISOString()}={}){
  const owner=scope(context),title=String(input.title||'').trim(),sport=String(input.sport||'').toLowerCase();
  if(!title||title.length>100)throw Error('Enter a tournament name (1–100 characters).');
  if(!sports.has(sport))throw Error('Select a sport.');
  if(input.date&&!/^\d{4}-\d{2}-\d{2}$/.test(input.date))throw Error('Enter a valid date.');
  return {id,...owner,title,sport,date:input.date||null,status:'draft',events:[],createdAt:now,updatedAt:now};
}
export function belongsTo(record,context){const s=scope(context);return !!record&&record.accountId===s.accountId&&record.clubId===s.clubId;}
function open(){
  if(opening)return opening;
  opening=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(Error('Local storage is unavailable on this device.'));return;}
    const req=indexedDB.open(NAME,VERSION);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE)){const store=db.createObjectStore(STORE,{keyPath:'id'});store.createIndex('owner',['accountId','clubId']);}};
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
    req.onerror=()=>reject(Error('Unable to open local tournament storage.'));
    req.onblocked=()=>reject(Error('Close other V3 tabs, then retry.'));
  }).catch(error=>{opening=null;throw error;});
  return opening;
}
async function transaction(mode,operation){
  const db=await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,mode);let request;
    tx.oncomplete=()=>resolve(request?.result);
    tx.onabort=()=>reject(Error('Local tournament storage could not complete the operation.'));
    tx.onerror=()=>reject(Error('Local tournament storage failed.'));
    try{request=operation(tx.objectStore(STORE));}catch(error){try{tx.abort();}catch{}reject(error);}
  });
}
export async function listTournaments(context){
  const s=scope(context),rows=await transaction('readonly',store=>store.index('owner').getAll([s.accountId,s.clubId]));
  return (rows||[]).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
export async function getTournament(context,id){
  scope(context);const record=await transaction('readonly',store=>store.get(id));
  return belongsTo(record,context)?record:null;
}
export async function saveNewTournament(context,input){
  const record=createDraft(context,input);
  await transaction('readwrite',store=>store.add(record));
  return record;
}

async function changeTournament(context,tournamentId,mutator){
 scope(context);const db=await open();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);let result,problem;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(problem||Error('Event storage could not complete the operation.'));
  tx.onerror=()=>reject(problem||Error('Event storage failed.'));
  const get=store.get(tournamentId);
  get.onsuccess=()=>{
   try{
    const parent=get.result;
    if(!belongsTo(parent,context))throw Error('Tournament is not available for the selected club.');
    const updated=mutator(parent);result=updated.event;
    store.put(updated.tournament);
   }catch(error){problem=error;tx.abort();}
  };
 });
}

export function saveEventDraft(context,tournamentId,input,eventId=null){return changeTournament(context,tournamentId,parent=>updateEventDraft(parent,input,{eventId}));}
export function saveRegistration(context,tournamentId,eventId,action){return changeTournament(context,tournamentId,parent=>updateRegistration(parent,eventId,action));}
