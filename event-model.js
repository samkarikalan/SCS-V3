const formats=new Set(['group','knockout','group-knockout']);
export const formatLabels=Object.freeze({group:'Group',knockout:'Knockout','group-knockout':'Group + Knockout'});
export function stages(format){if(!formats.has(format))throw Error('Select an event format.');return format==='group-knockout'?['group','knockout']:[format];}
export function defaultRules(sport){
 const pickleball=sport==='pickleball';
 return {matchSets:pickleball?1:3,setRules:pickleball?Array.from({length:3},()=>({win:11,max:11})):[{win:15,max:21},{win:15,max:21},{win:11,max:11}]};
}
function integer(value,label){if(value===''||value==null||!Number.isSafeInteger(Number(value))||Number(value)<1)throw Error(label+' must be a positive whole number.');return Number(value);}
function scoringRules(input,sport){
 const matchSets=Number(input?.matchSets);
 if(![1,3].includes(matchSets)||!Array.isArray(input?.setRules)||input.setRules.length!==matchSets)throw Error('Choose one or three sets and enter the points for each set.');
 return {matchSets,setRules:input.setRules.map((rule,i)=>{
  const win=integer(rule.win,'Set '+(i+1)+' winning points');
  // V2 pickleball uses win-by-two and ignores the legacy maximum field.
  const max=sport==='pickleball'?win:integer(rule.max,'Set '+(i+1)+' maximum points');
  if(max<win)throw Error('Maximum points cannot be below winning points.');
  return {win,max};
 })};
}
export function updateEventDraft(parent,input,{eventId=null,id=globalThis.crypto?.randomUUID?.(),now=new Date().toISOString()}={}){
 if(parent?.status!=='draft'||!Array.isArray(parent.events))throw Error('This tournament is not editable as a local draft.');
 const title=String(input.title||'').trim(),format=input.format,playersPerEntry=Number(input.playersPerEntry);
 if(!title||title.length>100)throw Error('Enter an event name (1–100 characters).');
 if(![1,2].includes(playersPerEntry))throw Error('Select singles or doubles.');
 const activeStages=stages(format);
 const old=eventId?parent.events.find(e=>e.id===eventId):null;
 if(eventId&&!old)throw Error('Event not found.');
 if(old?.status&&old.status!=='draft')throw Error('Started events cannot be edited here.');
 if(old?.entries?.length&&(old.format!==format||old.playersPerEntry!==playersPerEntry))throw Error('Remove registered entries before changing the format or player type.');
 if(parent.events.some(e=>e.id!==eventId&&e.title.trim().toLowerCase()===title.toLowerCase()))throw Error('An event with this name already exists.');
 const rules={};
 for(const stage of activeStages)rules[stage]=scoringRules(input.scoringRules?.[stage],parent.sport);
 if(!old&&!id)throw Error('A unique event ID could not be generated.');
 const event={...(old||{}),id:old?.id||id,title,format,playersPerEntry,scoringRules:rules,status:'draft',entries:old?.entries||[],createdAt:old?.createdAt||now,updatedAt:now};
 return {event,tournament:{...parent,events:old?parent.events.map(e=>e.id===event.id?event:e):[...parent.events,event],updatedAt:now}};
}
