import {saveEventDraft} from './database.js?v=0.0.6';
import {defaultRules,formatLabels,stages} from './event-model.js?v=0.0.6';
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function select(name,choices,value){const e=element('select');e.name=name;e.required=true;for(const [v,t] of choices){const o=element('option',null,t);o.value=v;e.append(o);}e.value=String(value);return e;}
function label(title,input){const l=element('label',null,title);l.append(input);return l;}
function num(name,value){const e=element('input');e.type='number';e.name=name;e.min='1';e.step='1';e.required=true;e.value=String(value);return e;}
function ruleEditor(stage,rules,sport){
 const fallback=defaultRules(sport),saved=rules||fallback,pickleball=sport==='pickleball';
 const field=element('fieldset','event-rules'),legend=element('legend',null,stage==='group'?'Group scoring':'Knockout scoring');field.append(legend);
 const sets=select(stage+'-sets',[[1,'1 set'],[3,'3 sets']],saved.matchSets);field.append(label('Match sets',sets));
 const rows=[];
 for(let i=0;i<3;i++){
  const r=saved.setRules[i]||fallback.setRules[i],row=element('div','rule-row');
  const title=element('strong',null,'Set '+(i+1));const inputs=element('div','rule-points');
  const win=num(stage+'-win-'+i,r.win),max=pickleball?null:num(stage+'-max-'+i,r.max);
  inputs.append(label('Winning points',win));if(max)inputs.append(label('Maximum points',max));
  row.append(title,inputs);field.append(row);rows.push({row,win,max});
 }
 if(pickleball)field.append(element('small','local-note','Traditional scoring: win by two. The V2 scorer does not apply a maximum.'));
 function update(visible=true){
  field.hidden=!visible;field.disabled=!visible;
  for(let i=0;i<rows.length;i++){const x=rows[i],active=visible&&i<Number(sets.value);x.row.hidden=!active;x.win.disabled=!active;if(x.max)x.max.disabled=!active;}
 }
 sets.addEventListener('change',()=>update(!field.hidden));update();
 return {field,update,read:()=>({matchSets:Number(sets.value),setRules:rows.slice(0,Number(sets.value)).map(x=>({win:x.win.value,max:x.max?.value||x.win.value}))})};
}
export function renderEventForm(root,context,tournament,event,isCurrent){
 const panel=element('section','panel tournament-panel'),form=element('form','tournament-form');
 const name=element('input');name.name='title';name.required=true;name.maxLength=100;name.autocomplete='off';name.placeholder='Enter event name';name.value=event?.title||'';
 const playerType=select('playersPerEntry',[[2,'Doubles'],[1,'Singles']],event?.playersPerEntry||2);
 const format=select('format',Object.entries(formatLabels),event?.format||'group');
 form.append(label('Event name',name),label('Player type',playerType),label('Event format',format));
 const editors={};
 for(const stage of ['group','knockout']){const editor=ruleEditor(stage,event?.scoringRules?.[stage],tournament.sport);editors[stage]=editor;form.append(editor.field);}
 function refresh(){const active=stages(format.value);for(const [stage,editor] of Object.entries(editors))editor.update(active.includes(stage));}
 format.addEventListener('change',refresh);refresh();
 const submit=element('button','action primary',event?'Save settings':'Create event');submit.type='submit';form.append(submit);
 const status=element('p','local-note','Saved locally until publication is implemented.');status.setAttribute('role','status');
 panel.append(form,status);root.replaceChildren(panel);
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(submit.disabled)return;submit.disabled=true;status.textContent='Saving event…';
  try{
   const scoringRules={};for(const stage of stages(format.value))scoringRules[stage]=editors[stage].read();
   const saved=await saveEventDraft(context,tournament.id,{title:name.value,format:format.value,playersPerEntry:playerType.value,scoringRules},event?.id||null);
   if(isCurrent())location.hash='tournament/'+encodeURIComponent(tournament.id)+'/event/'+encodeURIComponent(saved.id);
  }catch(error){if(isCurrent()){status.textContent=error.message;submit.disabled=false;}}
 });
}
export function renderEventHome(root,tournament,event){
 const top=element('section','panel tournament-panel'),header=element('div','tournament-card-top');
 header.append(element('h2',null,event.title),element('span','status','Draft'));top.append(header,element('p',null,(event.playersPerEntry===1?'Singles':'Doubles')+' · '+formatLabels[event.format]),element('small','local-note','Saved on this device · Not published'));
 const settings=element('section','panel tournament-panel');settings.append(element('h2',null,'Scoring rules'));
 for(const stage of stages(event.format)){
  const r=event.scoringRules[stage],text=r.setRules.map((s,i)=>'Set '+(i+1)+': '+s.win+(tournament.sport==='pickleball'?' (win by 2)':' / max '+s.max)).join(' · ');
  settings.append(element('strong',null,stage==='group'?'Group':'Knockout'),element('p',null,r.matchSets+' set'+(r.matchSets===1?'':'s')+' · '+text));
 }
 const edit=element('a','action action-link secondary','Edit event settings');edit.href='#tournament/'+encodeURIComponent(tournament.id)+'/event/'+encodeURIComponent(event.id)+'/edit';settings.append(edit);
 const entries=element('section','panel tournament-panel');entries.append(element('h2',null,event.playersPerEntry===1?'Players':'Teams'),element('p',null,event.entries.length+' registered'));
 const register=element('a','action action-link primary','Player registration');register.href='#tournament/'+encodeURIComponent(tournament.id)+'/event/'+encodeURIComponent(event.id)+'/players';entries.append(register);
 root.replaceChildren(top,settings,entries);
}
