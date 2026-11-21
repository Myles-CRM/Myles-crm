import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';
for(const file of ['test-checklist-append.mjs','test-checklist-cloud-load.mjs','test-checklist-removal.mjs','test-assistant-crm-behavior.mjs']){
 const run=spawnSync(process.execPath,[new URL(file,import.meta.url).pathname],{stdio:'inherit'});if(run.status!==0)process.exit(run.status||1);
}
for(const [payload,expected] of [[{action:'list_notes',limit:1},0],[{action:'add_note',data:{category:'homework',content:'new'}},0],[{action:'add_event',data:{title:'test',date:'2026-02-31'}},2],[{action:'add_contact',data:{first_name:'x',owner_id:'other'}},2],[{action:'raw_sql'},2],[{action:'list_notes',url:'https://other.example'},2]]){
 const run=spawnSync('python3',[new URL('buddy-crm.py',import.meta.url).pathname,'--check-request'],{input:JSON.stringify(payload),encoding:'utf8'});assert.equal(run.status,expected,run.stdout);
}
console.log('Bounded bridge helper validation passed.');
