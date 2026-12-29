import {test} from 'node:test';import assert from 'node:assert/strict';import {createDraft,belongsTo} from '../database.js';
test('tournament draft validation and ownership',()=>{
 const context={accountId:'user-a',sessionToken:'not-stored',club:{id:'club-a'}};
 const row=createDraft(context,{title:'  Club Open  ',sport:'badminton',date:'2027-01-15'},{id:'draft-1',now:'2026-12-29T00:00:00.000Z'});
 assert.equal(row.title,'Club Open');assert.equal(row.status,'draft');assert.equal(row.sport,'badminton');assert.deepEqual(row.events,[]);assert.equal(row.sessionToken,undefined);
 assert.ok(belongsTo(row,context));assert.equal(belongsTo(row,{accountId:'user-a',club:{id:'club-b'}}),false);assert.equal(belongsTo(row,{accountId:'user-b',club:{id:'club-a'}}),false);
 assert.throws(()=>createDraft(context,{title:' ',sport:'badminton'}));assert.throws(()=>createDraft(context,{title:'Open',sport:'unknown'}));assert.throws(()=>createDraft(context,{title:'Open',sport:'badminton',date:'invalid'}));assert.throws(()=>createDraft({}, {title:'Open',sport:'badminton'}));
});
