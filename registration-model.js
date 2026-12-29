const nameKey=name=>String(name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function playerName(p){return p.player||p.name||'';}
function cleanPlayer(p){
 const player=String(playerName(p)).trim().replace(/\s+/g,' ');
 if(!player||player.length>100)throw Error('Player names must contain 1–100 characters.');
 if(p.source==='roster'){
  if(!p.playerId||!p.subClubId)throw Error('A registered player must have a verified roster identity.');
  return {source:'roster',playerId:String(p.playerId),player,subClubId:String(p.subClubId),subClub:String(p.subClub||''),gender:p.gender||null,level:p.level??null};
 }
 if(p.source!=='provisional')throw Error('Unknown player source.');
 return {source:'provisional',playerId:null,player,subClubId:null,subClub:'',gender:null,level:null};
}
function samePlayer(a,b){
 if(a.source==='roster'&&b.source==='roster')return String(a.playerId)===String(b.playerId);
 return nameKey(a.player)===nameKey(b.player);
}
export function checkAdd(event,groups){
 if(event.status!=='draft')throw Error('Registration is available only for draft events.');
 if(![1,2].includes(event.playersPerEntry))throw Error('Invalid player type.');
 if(!Array.isArray(groups)||!groups.length)throw Error('Select players to register.');
 const seen=(event.entries||[]).flatMap(e=>e.players||[]).map(cleanPlayer);
 return groups.map((group,index)=>{
  if(!Array.isArray(group)||group.length!==event.playersPerEntry)throw Error('Entry '+(index+1)+' must contain exactly '+event.playersPerEntry+' player'+(event.playersPerEntry===2?'s':'')+'.');
  return group.map(p=>{
   const player=cleanPlayer(p);if(seen.some(x=>samePlayer(x,player)))throw Error(player.player+' is already registered in this event or repeated in this import.');
   seen.push(player);return player;
  });
 });
}
export function parseBulk(event,text,roster=[]){
 const list=String(text||'').split(/\r?\n/).map((line,index)=>({line:line.trim(),number:index+1})).filter(x=>x.line);
 if(!list.length)throw Error('Enter at least one '+(event.playersPerEntry===1?'player':'pair')+'.');
 const groups=list.map(({line,number})=>{
  const names=event.playersPerEntry===1?[line]:line.split('/').map(x=>x.trim());
  if(names.length!==event.playersPerEntry||names.some(n=>!n.trim())||(event.playersPerEntry===1&&line.includes('/')))throw Error('Line '+number+': '+(event.playersPerEntry===1?'enter one player name.':'enter two names separated by /.'));
  return names.map(name=>{
   const matches=roster.filter(p=>nameKey(p.player)===nameKey(name));
   const unique=[...new Map(matches.map(p=>[p.playerId,p])).values()];
   if(unique.length>1)throw Error('Line '+number+': multiple registered players named '+name+'. Select the correct player from the roster.');
   return unique[0]||{source:'provisional',player:name};
  });
 });
 return checkAdd(event,groups);
}
export function updateRegistration(tournament,eventId,action,{now=new Date().toISOString(),makeId=()=>crypto.randomUUID()}={}){
 if(tournament.status!=='draft')throw Error('This tournament is not editable as a local draft.');
 const event=tournament.events.find(e=>e.id===eventId);if(!event||event.status!=='draft')throw Error('Draft event not found.');
 let entries=event.entries||[];
 if(action.type==='add'){
  const groups=checkAdd(event,action.groups);entries=[...entries,...groups.map(players=>({id:makeId(),players,createdAt:now}))];
 }else if(action.type==='remove'){
  if(!entries.some(e=>e.id===action.entryId))throw Error('Registration not found.');
  entries=entries.filter(e=>e.id!==action.entryId);
 }else throw Error('Unsupported registration action.');
 const next={...event,entries,updatedAt:now};
 return {event:next,tournament:{...tournament,events:tournament.events.map(e=>e.id===eventId?next:e),updatedAt:now}};
}
