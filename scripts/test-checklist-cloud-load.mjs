import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
import {parseChecklist,mergeChecklistAppends,appendTitle,removalTitle} from '../public/assets/checklist-model.js';
const html=fs.readFileSync(new URL('../public/notes.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('      async function loadCloud(tab) {'),html.indexOf('      async function switchCategory'));
for(const dirty of [false,true]){
 const today='2026-11-21';const events=Array.from({length:1001},(_,i)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,title:appendTitle('homework'),body:'New item '+i}));
 let snapshots=0,pages=0,saved=0;const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const base={version:1,day:today,items:[{id:'existing',text:dirty?'Unsaved local work':'Cloud work',done:true}],handledAppendIds:[]};
 function query(){const q={snapshot:false,owner:false,eq(k,v){if(k==='title'){assert.equal(v,'homework');this.snapshot=true;}if(k==='owner_id'){assert.equal(v,owner);this.owner=true;}return this;},select(){return this;},in(k,v){assert.equal(JSON.stringify(v),JSON.stringify([appendTitle('homework'),removalTitle('homework')]));return this;},order(){return this;},limit(n){assert(this.owner);assert.equal(n,1);snapshots++;return Promise.resolve({data:[{body:JSON.stringify(base)}]});},range(a,b){assert(this.owner);assert.equal(b-a,999);pages++;return Promise.resolve({data:events.slice(a,b+1)});}};return q;}
 const context={window:{CRM_OWNER_UID:owner,supabase:{from:t=>{assert.equal(t,'notes');return query();}}},loadSequence:0,isLoaded:false,isDirty:false,currentTab:'homework',currentModel:null,localStorage:{getItem:()=>dirty?'pending':null},dirtyKey:x=>x,loadCachedChecklist:()=>structuredClone(base),getCategory:()=>({name:'Homework',hint:'test'}),categoryEyebrow:{},categoryTitle:{},categoryHint:{},renderTabs(){},renderChecklist(){},setStatus(){},cacheChecklist(){},saveNotesButton:{},addChecklistForm:{querySelector:()=>({})},parseChecklist:s=>parseChecklist(s,today),appendTitle,removalTitle,mergeChecklistAppends,resetIfNewDay:()=>false,persistChecklist:async()=>{saved++;},console:{warn:(...x)=>{throw Error('Unexpected cloud-load error '+x[1]);}}};
 vm.createContext(context);await vm.runInContext(`(async()=>{${code};await loadCloud('homework');})()`,context);
 assert.equal(snapshots,dirty?0:1);assert.equal(pages,2);assert.equal(context.currentModel.items.length,1002);assert(context.currentModel.items[0].done);assert.equal(context.currentModel.items[0].text,base.items[0].text);assert.equal(saved,1);
}
console.log('Cloud loading passed: latest base only, owner scoping, pagination, and dirty local work merged with all Buddy events.');
