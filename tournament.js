import {listTournaments,getTournament,saveNewTournament} from './database.js?v=0.0.6';
import {formatLabels} from './event-model.js?v=0.0.6';
function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;}
function section(){return node('section','panel tournament-panel');}
function link(label,href,kind='primary'){const a=node('a','action action-link '+kind,label);a.href=href;return a;}
function badge(text){return node('span','status',text);}
function dateText(value){if(!value)return '';const date=new Date(value+'T00:00:00');return Number.isNaN(date.getTime())?value:date.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});}
function labelSport(value){return value==='pickleball'?'Pickleball':'Badminton';}
function errorPanel(root,message){const p=section();p.append(node('h2',null,'Unable to open tournament'),node('p',null,message),link('Back to tournaments','#tournament','secondary'));root.replaceChildren(p);}
async function home(root,context,isCurrent){
  root.textContent='Loading tournaments…';
  const rows=await listTournaments(context);if(!isCurrent())return;
  const top=node('div','tournament-head');top.append(node('h2',null,'My tournaments'),link('+ Create tournament','#tournament/new'));
  const list=node('div','tournament-list');
  if(!rows.length){const p=section();p.append(node('h2',null,'No local tournaments'),node('p',null,'Create your first tournament to begin.'));list.append(p);}
  for(const row of rows){
    const card=node('a','panel tournament-card');card.href='#tournament/'+encodeURIComponent(row.id);
    const heading=node('div','tournament-card-top');heading.append(node('strong',null,row.title),badge('Draft'));
    const meta=[labelSport(row.sport),dateText(row.date),row.events.length+' events'].filter(Boolean).join(' · ');
    card.append(heading,node('p',null,meta),node('small','local-note','Saved on this device'));list.append(card);
  }
  root.replaceChildren(top,list);
}
function create(root,context,isCurrent){
  const p=section(),form=node('form','tournament-form');
  form.innerHTML='<label>Tournament name<input name="title" required maxlength="100" autocomplete="off" placeholder="Enter tournament name"></label><label>Sport<select name="sport" required><option value="badminton">Badminton</option><option value="pickleball">Pickleball</option></select></label><label>Tournament date (optional)<input type="date" name="date"></label><button type="submit" class="action primary">Create tournament</button>';
  if(['badminton','pickleball'].includes(context.club.sport))form.elements.sport.value=context.club.sport;
  const status=node('p','local-note','Drafts are saved on this device.');status.setAttribute('role','status');
  p.append(form,status);root.replaceChildren(p);
  form.addEventListener('submit',async event=>{
    event.preventDefault();const submit=form.querySelector('button[type=submit]');if(submit.disabled)return;
    submit.disabled=true;status.textContent='Saving tournament…';
    try{
      const row=await saveNewTournament(context,{title:form.elements.title.value,sport:form.elements.sport.value,date:form.elements.date.value});
      if(isCurrent())location.hash='tournament/'+encodeURIComponent(row.id);
    }catch(error){if(isCurrent()){status.textContent=error.message;submit.disabled=false;}}
  });
}
async function detail(root,context,id,sub,isCurrent){
  root.textContent='Opening tournament…';const record=await getTournament(context,id);if(!isCurrent())return;
  if(!record){errorPanel(root,'This local draft is not available for the selected club.');return;}
  if(sub.length){
    const eventView=await import('./event-setup.js?v=0.0.6');if(!isCurrent())return;
    if(sub[0]==='new-event'&&sub.length===1){eventView.renderEventForm(root,context,record,null,isCurrent);return;}
    if(sub[0]==='event'&&sub[1]){
      const event=record.events.find(e=>e.id===sub[1]);
      if(!event){errorPanel(root,'Event not found.');return;}
      if(sub[2]==='edit')eventView.renderEventForm(root,context,record,event,isCurrent);
      else if(sub[2]==='players'){
        const registration=await import('./registration.js?v=0.0.6');if(!isCurrent())return;
        await registration.renderRegistration(root,context,record,event,isCurrent);
      }else eventView.renderEventHome(root,record,event);
      return;
    }
    errorPanel(root,'Page not found.');return;
  }
  const info=section(),top=node('div','tournament-card-top');top.append(node('h2',null,record.title),badge('Draft'));
  info.append(top,node('p',null,[labelSport(record.sport),dateText(record.date)].filter(Boolean).join(' · ')),node('small','local-note','Saved on this device · Not published'));
  const events=section();events.append(node('h2',null,'Events'),link('+ Create event','#tournament/'+encodeURIComponent(record.id)+'/new-event'));
  if(!record.events.length)events.append(node('p',null,'No events yet.'));
  for(const event of record.events){
    const card=node('a','event-card');card.href='#tournament/'+encodeURIComponent(record.id)+'/event/'+encodeURIComponent(event.id);
    const heading=node('div','tournament-card-top');heading.append(node('strong',null,event.title),badge('Draft'));
    card.append(heading,node('small','local-note',(event.playersPerEntry===1?'Singles':'Doubles')+' · '+formatLabels[event.format]));events.append(card);
  }
  root.replaceChildren(info,events);
}
export async function render(root,context,{view='',isCurrent=()=>true}={}){
  try{
    if(view==='new')create(root,context,isCurrent);
    else if(view){const [id,...sub]=view.split('/').map(decodeURIComponent);await detail(root,context,id,sub,isCurrent);}
    else await home(root,context,isCurrent);
  }catch(error){if(isCurrent())errorPanel(root,error.message||'Could not load local tournaments.');}
}
