import * as auth from './auth.js?v=0.0.5';
const notices=new Map();
const labels={tournament:'tournaments',scoreboard:'scoreboard'};
function panel(root,title){
  const box=document.createElement('section');box.className='panel access-panel';
  const heading=document.createElement('h2');heading.textContent=title;box.append(heading);root.replaceChildren(box);return box;
}
function button(text,action,kind='primary'){
  const b=document.createElement('button');b.type='button';b.className='action '+kind;b.textContent=text;b.addEventListener('click',action);return b;
}
function status(box,text=''){
  const p=document.createElement('p');p.className='access-status';p.setAttribute('role','status');p.textContent=text;box.append(p);return p;
}
function login(root,module,rerender){
  const box=panel(root,'Sign in');const notice=status(box,notices.get(module)||'Use your existing SCS account.');notices.delete(module);
  let busy=false;
  async function run(action){
    if(busy)return;busy=true;box.querySelectorAll('button,input').forEach(e=>e.disabled=true);
    try{const result=await action();if(!result)throw Error('Sign-in could not be verified. Please retry.');rerender();}
    catch(error){notice.textContent=error.message||'Sign-in failed.';}
    finally{busy=false;box.querySelectorAll('button,input').forEach(e=>e.disabled=false);}
  }
  const choices=document.createElement('div');choices.className='access-actions';
  for(const [provider,title] of [['google','Continue with Google'],['line','Continue with LINE']]){
    choices.append(button(title,()=>run(()=>auth.signInProvider(module,provider,message=>notice.textContent=message)),'secondary'));
  }
  box.append(choices);
  const details=document.createElement('details');details.className='password-details';
  const summary=document.createElement('summary');summary.textContent='Sign in with password';details.append(summary);
  const form=document.createElement('form');form.className='access-actions';
  form.innerHTML='<label>Email or user name<input name="id" autocomplete="username" required></label><label>Password<input type="password" name="password" autocomplete="current-password" required></label><button class="action primary" type="submit">Sign in</button>';
  form.addEventListener('submit',event=>{event.preventDefault();const id=form.elements.id.value,password=form.elements.password.value;form.elements.password.value='';run(()=>auth.signInPassword(module,id,password));});
  details.append(form);box.append(details);
}
function choose(root,module,context,rerender){
  const box=panel(root,'Select club');const line=status(box,'Signed in as '+context.nickname);
  const clubs=auth.availableClubs(module);
  const list=document.createElement('div');list.className='access-actions';
  for(const club of clubs)list.append(button(club.name+(club.sport?' · '+club.sport:''),()=>{try{auth.selectClub(module,club.id);rerender();}catch(error){line.textContent=error.message;}},'secondary'));
  if(!clubs.length)line.textContent='No clubs are available for this account. Club membership changes must be managed in SCS-V2.';
  box.append(list,button('Sign out',async()=>{try{await auth.signOut(module);}catch(error){notices.set(module,error.message);}rerender();},'secondary'));
}
export async function requireAccess(root,workspace,rerender,isCurrent){
  const module=labels[workspace];let context;
  try{context=await auth.restore(module);}
  catch(error){if(!isCurrent())return null;const box=panel(root,'Connection unavailable');status(box,error.message);box.append(button('Retry',rerender));return null;}
  if(!isCurrent())return null;
  if(!context){login(root,module,rerender);return null;}
  if(!context.club){choose(root,module,context,rerender);return null;}
  return context;
}
export function accountBar(root,workspace,context,rerender){
  const module=labels[workspace],bar=document.createElement('section');bar.className='account-bar';
  const copy=document.createElement('div');copy.className='account-copy';
  const club=document.createElement('strong');club.textContent=context.club.name;
  const user=document.createElement('small');user.textContent=context.nickname;copy.append(club,user);
  const controls=document.createElement('div');controls.className='account-actions';
  if(auth.availableClubs(module).length>1)controls.append(button('Change club',()=>{auth.changeClub(module);rerender();},'secondary'));
  controls.append(button('Sign out',async event=>{event.currentTarget.disabled=true;try{await auth.signOut(module);}catch(error){notices.set(module,error.message);}rerender();},'secondary'));
  bar.append(copy,controls);root.prepend(bar);
}
