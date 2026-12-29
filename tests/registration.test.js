import {test} from 'node:test';import assert from 'node:assert/strict';import {parseBulk,checkAdd,updateRegistration} from '../registration-model.js';
const a={source:'roster',playerId:'p1',player:'Ajit',subClubId:'c1'},b={source:'roster',playerId:'p2',player:'Govind',subClubId:'c1'};
test('doubles registration and bulk matching with no duplicate player in one event',()=>{
 const event={id:'e',status:'draft',playersPerEntry:2,entries:[]},parent={status:'draft',events:[event]};
 const groups=parseBulk(event,'Ajit / Govind\nMohan / Praneeth',[a,b]);assert.equal(groups[0][0].playerId,'p1');assert.equal(groups[1][0].source,'provisional');
 let n=0;const updated=updateRegistration(parent,'e',{type:'add',groups},{makeId:()=>String(++n)});
 assert.equal(updated.event.entries.length,2);assert.equal(parent.events[0].entries.length,0);
 assert.throws(()=>checkAdd(updated.event,[[a,{source:'provisional',player:'Other'}]]));
 assert.throws(()=>parseBulk(event,'Ajit / ajit',[a]));
 assert.throws(()=>parseBulk(event,'Ajit',[a]));
 assert.throws(()=>parseBulk(event,'Ajit / Govind',[a,{...a,playerId:'p9'},b]));
 const removed=updateRegistration(updated.tournament,'e',{type:'remove',entryId:'1'});assert.equal(removed.event.entries.length,1);
});
test('singles creates one-player entries and allows the same player in another event',()=>{
 const e={id:'s',status:'draft',playersPerEntry:1,entries:[]};const groups=parseBulk(e,'Ajit\nGovind',[a,b]);
 assert.equal(groups.length,2);assert.equal(groups[0].length,1);
 assert.throws(()=>parseBulk(e,'Ajit / Govind',[a,b]));
 assert.throws(()=>checkAdd(e,[[a,b]]));
 const other={...e,id:'other'};const p={status:'draft',events:[e,other]};
 const first=updateRegistration(p,'s',{type:'add',groups:[[a]]},{makeId:()=> 'x'});
 const second=updateRegistration(first.tournament,'other',{type:'add',groups:[[a]]},{makeId:()=> 'y'});assert.equal(second.event.entries.length,1);
});
