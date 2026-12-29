import * as auth from './auth.js?v=Rev3-009';
const id=x=>document.getElementById(x);
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const sportKey='scs-v3:extract:scoreboard-sport';
function selectedSport(){try{return localStorage.getItem(sportKey)==='pickleball'?'pickleball':'badminton';}catch{return 'badminton';}}
function sport(s){document.documentElement.dataset.scsSport=s==='pickleball'?'pickleball':'badminton';}
export function clearClubView(){delete document.documentElement.dataset.scsSport;}
export function showClubView(module,context,logout){
 const tour=module==='tournaments';
 id('joinClubPage').hidden=!tour;id('scsScoreboardAppHome').hidden=tour;
 if(tour){
  id('clubsAccountName').textContent=context.nickname;
  id('clubsAccountAvatar').textContent=context.nickname.trim().slice(0,2).toUpperCase()||'U';
  id('clubsAccountAction').onclick=logout;
  function tab(name){for(const n of ['Owned','Joined']){const active=n===name;id('clubs'+n+'Tab').classList.toggle('active',active);id('clubs'+n+'Tab').setAttribute('aria-selected',String(active));id('clubs'+n+'Panel').hidden=!active;}}
  id('clubsOwnedTab').onclick=()=>tab('Owned');id('clubsJoinedTab').onclick=()=>tab('Joined');
  function render(){
   const selected=auth.context(module)?.clubId,clubs=auth.availableClubs(module);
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
     row.onclick=()=>{try{auth.selectClub(module,club.id);render();}catch(error){id('clubSelectionStatus').textContent=error.message;}};
     host.append(row);
    }
   }
   id('clubSelectionStatus').textContent=selected?'Club selected. Tournament workspace extraction pending.':'Select a club to continue.';
  }
  const current=auth.availableClubs(module).find(c=>c.id===context.clubId);tab(current?.role==='member'||(!current&&!auth.availableClubs(module).some(c=>c.role!=='member'))?'Joined':'Owned');render();
 }else{
  const home=id('scsScoreboardAppHome'),select=id('scsScoreboardClub'),status=home.querySelector('[role="status"]');
  home.querySelector('[data-score-logout]').onclick=logout;
  function render(){sport(selectedSport());for(const b of home.querySelectorAll('[data-score-sport]'))b.setAttribute('aria-pressed',String(b.dataset.scoreSport===selectedSport()));
   select.replaceChildren(new Option('No club — enter player names',''));for(const c of auth.availableClubs(module))select.append(new Option(c.name,c.id));select.value=auth.context(module)?.clubId||'';
  }
  select.onchange=()=>{try{auth.selectClub(module,select.value||null);}catch(error){status.textContent=error.message;render();}};
  for(const b of home.querySelectorAll('[data-score-sport]'))b.onclick=()=>{if(selectedSport()===b.dataset.scoreSport)return;try{auth.selectClub(module,null);localStorage.setItem(sportKey,b.dataset.scoreSport);render();}catch(error){status.textContent=error.message;}};
  render();
 }
}
