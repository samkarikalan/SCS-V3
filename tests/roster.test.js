import {test} from 'node:test';import assert from 'node:assert/strict';
test('existing roster endpoint, scope and cache',async()=>{
 const calls=[];globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);calls.push({url,body,headers:options.headers});return new Response(JSON.stringify(body.op==='list'?{parent:{id:'parent'},clubs:[{id:'c1',name:'Club 1'}]}:{rows:[{player_id:'p1',nickname:'Ajit',club_id:'c1',players:{level:2}},{player_id:'p2',nickname:'Other',club_id:'wrong'}]}),{status:200});};
 const roster=await import('../roster.js');const context={accountId:'u',sessionToken:'mock',club:{id:'c1'}};
 await roster.clubs(context);const [a,b]=await Promise.all([roster.players(context,'c1'),roster.players(context,'c1')]);assert.equal(a[0].playerId,'p1');assert.equal(a.length,1);assert.deepEqual(a,b);assert.equal(calls.length,2);assert.equal(calls[1].headers['X-SCS-App'],'tournaments');assert.equal(calls[1].body.args.parentId,'parent');await assert.rejects(()=>roster.players(context,'wrong'));
});
