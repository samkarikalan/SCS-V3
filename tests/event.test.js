import {test} from 'node:test';import assert from 'node:assert/strict';import {updateEventDraft,defaultRules,stages} from '../event-model.js';
const parent={id:'t',sport:'badminton',status:'draft',events:[]};
const rule={matchSets:1,setRules:[{win:15,max:21}]};
const input={title:'Men A',playersPerEntry:2,format:'group-knockout',scoringRules:{group:rule,knockout:{matchSets:3,setRules:defaultRules('badminton').setRules}}};
test('draft event supports independent stages, editing and validation',()=>{
 const {tournament,event}=updateEventDraft(parent,input,{id:'e1',now:'2026-12-29'});
 assert.equal(event.id,'e1');assert.equal(event.playersPerEntry,2);assert.equal(event.scoringRules.group.matchSets,1);assert.equal(event.scoringRules.knockout.matchSets,3);
 assert.equal(parent.events.length,0);assert.equal(tournament.events.length,1);
 assert.throws(()=>updateEventDraft(tournament,{...input,title:'men a'},{id:'e2'}));
 const edited=updateEventDraft(tournament,{...input,title:'Singles A',playersPerEntry:1,format:'group'},{eventId:'e1'});
 assert.equal(edited.event.id,'e1');assert.equal(edited.event.playersPerEntry,1);assert.deepEqual(Object.keys(edited.event.scoringRules),['group']);assert.equal(edited.tournament.events.length,1);
 assert.throws(()=>updateEventDraft(parent,{...input,scoringRules:{group:{matchSets:1,setRules:[{win:21,max:15}]},knockout:rule}},{id:'bad'}));
 assert.throws(()=>updateEventDraft(parent,{...input,format:'other'},{id:'bad'}));
 assert.deepEqual(stages('knockout'),['knockout']);
 const pickle=updateEventDraft({...parent,sport:'pickleball'},{...input,format:'knockout',scoringRules:{knockout:{matchSets:1,setRules:[{win:11}]}}},{id:'pickle'});assert.equal(pickle.event.scoringRules.knockout.setRules[0].max,11);
});
