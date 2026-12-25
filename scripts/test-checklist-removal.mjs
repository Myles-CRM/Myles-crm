import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
import {removalTitle} from '../public/assets/checklist-model.js';
const html=fs.readFileSync(new URL('../public/notes.html',import.meta.url),'utf8');const a=html.indexOf("remove.addEventListener('click', async function(event) {");const b=html.indexOf('\n          row.append',a);const handler=html.slice(a,b).replace("remove.addEventListener('click', ",'').replace(/\);\s*$/,'');
for(const scenario of ['success','failure','switch-category','replace-model']){
 const id='11111111-1111-4111-8111-111111111111';const model={items:[{id:'buddy:'+id,text:'Buddy note',done:false},{id:'old',text:'Keep',done:true}]};let resolve,inserted,saved=0;
 const pending=new Promise(r=>resolve=r);const context={isLoaded:true,isDirty:false,currentTab:'homework',currentModel:model,item:model.items[0],remove:{disabled:false},crypto:{randomUUID:()=> '22222222-2222-4222-8222-222222222222'},window:{CRM_OWNER_UID:'owner',supabase:{from:()=>({insert:r=>{inserted=r;return pending;}})}},removalTitle,setStatus(){},renderChecklist(){},persistChecklist:async()=>{saved++;},event:{preventDefault(){},stopPropagation(){}}};vm.createContext(context);const run=vm.runInContext(`(${handler})(event)`,context);
 assert(context.remove.disabled);assert.equal(inserted[0].title,'buddy-remove:homework');assert.equal(inserted[0].body,id);assert.equal(inserted[0].owner_id,'owner');
 if(scenario==='switch-category'){context.currentTab='general';context.currentModel={items:[{id:'general',text:'General content',done:true}]};}
 if(scenario==='replace-model')context.currentModel={items:[{id:'new',text:'New load',done:false}]};
 resolve(scenario==='failure'?{error:{message:'offline'}}:{error:null});await run;
 if(scenario==='success'){assert.equal(model.items.length,1);assert.equal(model.items[0].id,'old');assert(model.items[0].done);assert.equal(saved,1);}else {assert.equal(model.items.length,2);assert.equal(saved,0);}
 if(scenario==='failure')assert.equal(context.remove.disabled,false);
}
console.log('Removal passed: durable owner-scoped marker, preserved checks, failed cloud write stays visible, category/model changes cannot mutate a different checklist.');
