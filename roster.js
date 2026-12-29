import {post} from './api.js?v=0.0.6';
// Only the selected club roster is read. Cache belongs to the current login/club.
let cache;
function scoped(context){
 const key=JSON.stringify([context.accountId,context.club.id,context.sessionToken]);
 if(cache?.key!==key)cache={key,directory:null,directoryFlight:null,rows:new Map(),flights:new Map()};
 return cache;
}
function read(context,op,args={}){return post('tournaments','/v2/tournament/roster',{userAccountId:context.accountId,currentClub:context.club.id,sessionToken:context.sessionToken,op,args});}
export async function clubs(context,force=false){
 const c=scoped(context);if(c.directoryFlight)return c.directoryFlight;if(c.directory&&!force)return c.directory;
 c.directoryFlight=(async()=>{
  const data=await read(context,'list');
  if(!data?.parent?.id||!Array.isArray(data.clubs))throw Error('Could not verify the club directory.');
  const directory={parentId:String(data.parent.id),clubs:data.clubs.filter(x=>x?.id&&x?.name).map(x=>({id:String(x.id),name:String(x.name)}))};
  c.directory=directory;if(force)c.rows.clear();return directory;
 })().finally(()=>{c.directoryFlight=null;});
 return c.directoryFlight;
}
export async function players(context,clubId,force=false){
 const c=scoped(context),directory=await clubs(context),club=directory.clubs.find(x=>x.id===String(clubId));
 if(!club)throw Error('Select a verified roster club.');
 if(c.flights.has(club.id))return c.flights.get(club.id);
 if(c.rows.has(club.id)&&!force)return c.rows.get(club.id);
 const flight=(async()=>{
  const data=await read(context,'players',{parentId:directory.parentId,clubId:club.id});
  if(!Array.isArray(data.rows))throw Error('Could not verify the registered roster.');
  const rows=data.rows.filter(r=>r.player_id&&String(r.nickname||'').trim()&&String(r.club_id)===club.id).map(r=>{
   const p=r.players||{},level=Number(p.level);
   return {source:'roster',playerId:String(r.player_id),player:String(r.nickname).trim(),subClubId:club.id,subClub:club.name,gender:p.gender||null,level:Number.isInteger(level)&&level>=1&&level<=5?level:null};
  });
  const result=[...new Map(rows.map(p=>[p.playerId,p])).values()].sort((a,b)=>a.player.localeCompare(b.player));c.rows.set(club.id,result);return result;
 })().finally(()=>c.flights.delete(club.id));c.flights.set(club.id,flight);return flight;
}
