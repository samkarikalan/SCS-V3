import assert from 'node:assert/strict';
import {test} from 'node:test';

test('existing account, club selection, scoped session, reload and logout',async()=>{
  const storage=new Map();
  globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const calls=[],expiresAt=Date.now()+3600000;
  const snapshot={profile:{id:'account-1',nickname:'Test'},clubs:[{id:'club-a',name:'Alpha'},{id:'club-b',name:'Beta'}],memberships:[],managerGrants:[],pending:[]};
  globalThis.fetch=async(url,opts)=>{
    calls.push({url,headers:opts.headers,body:JSON.parse(opts.body)});
    const data=url.endsWith('/password/login')?{accountId:'account-1',sessionToken:'test-token',expiresAt,snapshot}:url.endsWith('/session/check')?{valid:true,expiresAt,snapshot}:{ok:true};
    return new Response(JSON.stringify(data),{status:200});
  };
  const auth=await import('../auth.js');
  assert.equal(await auth.restore('tournaments'),null);
  const logged=await auth.signInPassword('tournaments','test','mock-password');
  assert.equal(logged.nickname,'Test');assert.equal(logged.club,null);assert.equal(calls.length,1);
  assert.equal(auth.availableClubs('tournaments').length,2);
  assert.throws(()=>auth.selectClub('tournaments','wrong'));
  auth.selectClub('tournaments','club-b');
  assert.equal((await auth.restore('tournaments')).club.id,'club-b');assert.equal(calls.length,1);
  assert.equal(await auth.restore('scoreboard'),null);
  const reopened=await import('../auth.js?reload');
  const results=await Promise.all([reopened.restore('tournaments'),reopened.restore('tournaments')]);
  assert.equal(results[0].club.id,'club-b');assert.equal(results[1].club.id,'club-b');assert.equal(calls.length,2);
  assert.equal(calls[1].headers['X-SCS-App'],'tournaments');
  await reopened.signOut('tournaments');
  assert.equal(storage.has('scs-v3-session:tournaments'),false);assert.equal(calls.length,3);
  assert.equal(await reopened.restore('tournaments'),null);
});
