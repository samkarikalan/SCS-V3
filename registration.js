import {clubs,players} from './roster.js?v=0.0.6';
import {parseBulk} from './registration-model.js?v=0.0.6';
import {saveRegistration} from './database.js?v=0.0.6';
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function button(text,fn,kind='secondary'){const b=el('button','action '+kind,text);b.type='button';b.addEventListener('click',fn);return b;}
function status(text=''){const p=el('p','local-note',text);p.setAttribute('role','status');return p;}
function section(title){const s=el('section','panel tournament-panel');s.append(el('h2',null,title));return s;}
const entryName=e=>e.players.map(p=>p.player).join(' / ');
export async function renderRegistration(root,context,tournament,initial,isCurrent){
 let event=initial,roster=[],known=new Map(),selected=new Map(),preview=null,busy=false,loading=false,loadSequence=0;
 const single=event.playersPerEntry===1,unit=single?'player':'team';
 const registered=section('Registered '+(single?'players':'teams')),registeredList=el('div','registration-list');
 const count=status();registered.append(count,registeredList);
 const rosterCard=section('Club players'),clubSelect=el('select'),search=el('input'),results=el('div','registration-list'),message=status('Loading club directory…');
 const clubLabel=el('label',null,'Roster club');clubLabel.append(clubSelect);const searchLabel=el('label',null,'Search players');search.type='search';search.placeholder='Player name';searchLabel.append(search);
 const selectedNote=status(),add=button(single?'Add selected players':'Add team',()=>registerSelected(),'primary');add.disabled=true;
 const refresh=button('Refresh roster',()=>loadClubs(true));rosterCard.append(clubLabel,refresh,searchLabel,message,results,selectedNote,add);
 const bulk=section(single?'Bulk players':'Bulk doubles pairs'),textarea=el('textarea'),bulkNote=status('One '+(single?'name':'pair separated by /')+' per line. Unmatched names stay pending club registration.'),previewList=el('div','registration-list');
 textarea.rows=5;textarea.placeholder=single?'Ajit\nGovind':'Ajit / Govind\nMohan / Praneeth';textarea.setAttribute('aria-label',single?'Player names':'Player pairs');
 const previewButton=button('Preview',()=>showPreview()),confirm=button(single?'Register players':'Register teams',()=>commitBulk(),'primary');confirm.disabled=true;
 bulk.append(textarea,bulkNote,previewButton,previewList,confirm);
 const feedback=status('');root.replaceChildren(registered,rosterCard,bulk,feedback);
 function updateSelected(){
  const names=[...selected.values()].map(p=>p.player);selectedNote.textContent=names.length?names.join(' / '):single?'Select one or more players.':'Select exactly two players.';
  add.disabled=busy||loading||(single?selected.size===0:selected.size!==2);
 }
 function renderRegistered(){
  count.textContent=event.entries.length+' '+unit+(event.entries.length===1?'':'s')+' registered';
  registeredList.replaceChildren();
  if(!event.entries.length)registeredList.append(el('p',null,'No registrations yet.'));
  for(const entry of event.entries){
   const row=el('div','registration-row'),copy=el('div','registration-copy');copy.append(el('strong',null,entryName(entry)));
   const pending=entry.players.filter(p=>p.source==='provisional').length;
   if(pending)copy.append(el('small','local-note',pending+' pending club registration'));
   const remove=button('Remove',()=>mutate({type:'remove',entryId:entry.id}));remove.disabled=busy;
   row.append(copy,remove);registeredList.append(row);
  }
 }
 function renderRoster(){
  results.replaceChildren();const term=search.value.trim().toLowerCase(),used=new Set(event.entries.flatMap(e=>e.players).filter(p=>p.source==='roster').map(p=>p.playerId));
  const matches=roster.filter(p=>!term||p.player.toLowerCase().includes(term));
  for(const player of matches){
   const label=el('label','player-option'),check=el('input');check.type='checkbox';check.checked=selected.has(player.playerId);check.disabled=busy||loading||used.has(player.playerId)||(!single&&!check.checked&&selected.size>=2);
   const copy=el('div','registration-copy');copy.append(el('strong',null,player.player),el('small','local-note',used.has(player.playerId)?'Already registered':player.subClub));
   check.addEventListener('change',()=>{if(check.checked)selected.set(player.playerId,player);else selected.delete(player.playerId);renderRoster();updateSelected();});
   label.append(check,copy);results.append(label);
  }
  if(!matches.length&&!loading)results.append(el('p',null,roster.length?'No matching players.':'No roster players loaded.'));
  updateSelected();
 }
 function invalidatePreview(){preview=null;previewList.replaceChildren();confirm.disabled=true;}
 function update(){renderRegistered();renderRoster();confirm.disabled=busy||loading||!preview;}
 async function mutate(action){
  if(busy||!isCurrent())return false;busy=true;update();previewButton.disabled=true;
  try{
   const saved=await saveRegistration(context,tournament.id,event.id,action);
   if(!isCurrent())return false;
   event=saved;selected.clear();invalidatePreview();feedback.textContent=action.type==='remove'?'Registration removed.':'Registration saved on this device.';return true;
  }catch(error){if(isCurrent())feedback.textContent=error.message;return false;}
  finally{busy=false;if(isCurrent()){previewButton.disabled=loading;update();}}
 }
 function registerSelected(){
  const list=[...selected.values()];if(!single&&list.length!==2)return;
  void mutate({type:'add',groups:single?list.map(p=>[p]):[list]});
 }
 function showPreview(){
  invalidatePreview();try{
   preview=parseBulk(event,textarea.value,[...known.values()]);
   for(const group of preview){const p=el('div','registration-row');p.append(el('strong',null,group.map(x=>x.player).join(' / ')),el('small','local-note',group.some(x=>x.source==='provisional')?'Pending club registration':'Existing roster'));previewList.append(p);}
   const pending=preview.flat().filter(p=>p.source==='provisional').length;bulkNote.textContent=preview.length+' '+unit+(preview.length===1?'':'s')+' ready'+(pending?' · '+pending+' unmatched names will be local pending players.':'.');confirm.disabled=busy||loading;
  }catch(error){bulkNote.textContent=error.message;}
 }
 async function commitBulk(){if(!preview)return;const groups=preview;if(await mutate({type:'add',groups})){textarea.value='';bulkNote.textContent='Registration saved.';}}
 async function loadPlayers(force=false){
  const id=clubSelect.value,seq=++loadSequence;loading=true;roster=[];selected.clear();invalidatePreview();message.textContent='Loading players…';update();previewButton.disabled=true;
  try{if(!id){message.textContent='Select a club to load its roster.';return;}
   const rows=await players(context,id,force);if(!isCurrent()||seq!==loadSequence)return;
   roster=rows;for(const [key,p] of known)if(p.subClubId===id)known.delete(key);for(const p of rows)known.set(p.playerId,p);
   message.textContent=rows.length+' roster players';
  }catch(error){if(isCurrent()&&seq===loadSequence)message.textContent=error.message+' Bulk names can still be saved as pending.';}
  finally{if(isCurrent()&&seq===loadSequence){loading=false;previewButton.disabled=busy;update();}}
 }
 async function loadClubs(force=false){
  const seq=++loadSequence;loading=true;refresh.disabled=true;clubSelect.disabled=true;previewButton.disabled=true;selected.clear();roster=[];invalidatePreview();if(force)known.clear();update();message.textContent='Loading club directory…';
  try{const directory=await clubs(context,force);if(!isCurrent()||seq!==loadSequence)return;
   const prior=clubSelect.value;clubSelect.replaceChildren();const choose=el('option',null,'Select club');choose.value='';clubSelect.append(choose);
   for(const club of directory.clubs){const option=el('option',null,club.name);option.value=club.id;clubSelect.append(option);}
   const preferred=directory.clubs.find(c=>c.id===prior)||directory.clubs.find(c=>c.id===context.club.id)||(directory.clubs.length===1?directory.clubs[0]:null);
   if(preferred){clubSelect.value=preferred.id;await loadPlayers(force);}else message.textContent=directory.clubs.length?'Select a club to load its roster.':'No roster clubs available. Use pending local registration.';
  }catch(error){if(isCurrent()&&seq===loadSequence)message.textContent=error.message+' Bulk names can still be saved as pending.';}
  finally{if(isCurrent()){refresh.disabled=false;clubSelect.disabled=false;if(seq===loadSequence){loading=false;previewButton.disabled=busy;update();}}}
 }
 search.addEventListener('input',renderRoster);clubSelect.addEventListener('change',()=>loadPlayers());textarea.addEventListener('input',invalidatePreview);
 update();void loadClubs();
}
