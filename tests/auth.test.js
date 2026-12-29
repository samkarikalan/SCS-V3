import {test} from 'node:test';import assert from 'node:assert/strict';
test('existing Worker login, scoped session, deduplicated restore and sign-out',async()=>{
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const calls=[],expiresAt=Date.now()+3600000,snapshot={profile:{id:'u1',nickname:'Member'},clubs:[],memberships:[],managerGrants:[],pending:[]};
 globalThis.fetch=async(url,opts)=>{calls.push({url,headers:opts.headers});return new Response(JSON.stringify(url.endsWith('/password/login')?{accountId:'u1',sessionToken:'mock',expiresAt,snapshot}:url.endsWith('/session/check')?{valid:true,expiresAt,snapshot}:{ok:true}),{status:200});};
 const auth=await import('../auth.js');assert.equal(await auth.restore('tournaments'),null);assert.equal((await auth.signInPassword('tournaments','user','mock')).nickname,'Member');assert.equal(calls.length,1);assert.equal(await auth.restore('scoreboard'),null);
 const fresh=await import('../auth.js?reload');const [a,b]=await Promise.all([fresh.restore('tournaments'),fresh.restore('tournaments')]);assert.equal(a.accountId,'u1');assert.equal(b.accountId,'u1');assert.equal(calls.length,2);assert.equal(calls[1].headers['X-SCS-App'],'tournaments');
 await fresh.signOut('tournaments');assert.equal(storage.has('scs-v3:extract:session:tournaments'),false);assert.equal(calls.length,3);
});
