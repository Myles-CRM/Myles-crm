import assert from 'node:assert/strict';
import {parseChecklist, mergeChecklistAppends, appendTitle, removalTitle} from '../public/assets/checklist-model.js';
const today='2026-11-21', id1='11111111-1111-4111-8111-111111111111', id2='22222222-2222-4222-8222-222222222222';
const event=(id,body,title=appendTitle('homework'))=>({id,title,body});
const base=parseChecklist(JSON.stringify({version:1,day:today,items:[{id:'old',text:'Existing homework',done:true}]}),today);
const original=JSON.stringify(base);
let result=mergeChecklistAppends(base,[event(id1,'New homework')],'homework');
assert.equal(JSON.stringify(base),original);assert.equal(result.added,1);assert.deepEqual(result.model.items[0],base.items[0]);assert.equal(result.model.items[1].done,false);
assert.equal(mergeChecklistAppends(result.model,[event(id1,'New homework')],'homework').model.items.length,2);
// A browser snapshot saved after the append, but based on an older load, still merges the durable event.
assert.equal(mergeChecklistAppends(base,[event(id1,'New homework')],'homework').model.items.length,2);
const removed=result.model;removed.items=removed.items.filter(x=>x.id!=='buddy:'+id1);
assert.equal(mergeChecklistAppends(parseChecklist(JSON.stringify(removed),today),[event(id1,'New homework')],'homework').model.items.length,1);
// Durable tombstones prevent resurrection even after an older browser drops the handled-ID metadata.
const tombstone=event(id2,id1,removalTitle('homework'));
assert.equal(mergeChecklistAppends(base,[event(id1,'New homework'),tombstone],'homework').model.items.length,1);
assert.equal(mergeChecklistAppends(result.model,[event(id1,'New homework'),tombstone],'homework').model.items.length,1);
const legacy=parseChecklist('- First\n• Second',today,()=>id2);assert.equal(legacy.items.length,2);
assert.equal(mergeChecklistAppends(legacy,[event(id1,'One request\nwith two lines')],'homework').model.items.at(-1).text,'One request\nwith two lines');
assert.equal(mergeChecklistAppends(base,[event(id1,'Different category',appendTitle('general'))],'homework').model.items.length,1);
assert.equal(mergeChecklistAppends(base,[event('not-a-uuid','Invalid')],'homework').added,0);
const many=Array.from({length:1005},(_,i)=>event(`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,'item '+i));assert.equal(mergeChecklistAppends(base,many,'homework').model.items.length,1006);
console.log('Checklist preservation, stale saves, idempotent merges, durable removal, legacy notes, multiline content and large event sets passed.');
