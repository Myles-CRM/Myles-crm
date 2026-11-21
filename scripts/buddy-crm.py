#!/usr/bin/env python3
"""Bounded Myles CRM Preview bridge. Run via OpenClaw gateway_exec; no raw credentials."""
import datetime,json,os,sys,urllib.request,urllib.error,uuid
ENDPOINT='https://myles-crm-git-feature-secure-crm-access-ms-projects-54ab0459.vercel.app/api/assistant-crm'
CATEGORIES={'homework','guitar','trumpet','bass','double-bass','drums','piano','general'}
FIELDS={'add_contact':{'first_name':120,'last_name':120,'phone':500,'email':500,'address':1000,'profession':300,'notes':2000},'add_event':{'title':200,'date':20,'time':30,'location':500},'add_note':{'category':80,'content':50000,'request_id':36}}
def validate(p):
 if not isinstance(p,dict) or set(p)-{'action','limit','category','data'}:raise ValueError('Only action, limit, category and data are accepted')
 action=p.get('action');allowed=set(FIELDS)|{'list_contacts','list_events','list_notes'}
 if action not in allowed:raise ValueError('Unsupported action')
 if action.startswith('list_'):
  if 'data' in p:raise ValueError('Reads do not accept data')
  n=p.get('limit',50)
  if type(n) is not int or not 1<=n<=100:raise ValueError('limit must be 1–100')
  if 'category' in p and (action!='list_notes' or p['category'] not in CATEGORIES):raise ValueError('Invalid note category')
 else:
  if 'limit' in p or 'category' in p:raise ValueError('Write fields belong inside data')
  d=p.get('data')
  if not isinstance(d,dict) or set(d)-set(FIELDS[action]):raise ValueError('Unexpected or missing data fields')
  for k,v in d.items():
   if not isinstance(v,str) or len(v.strip())>FIELDS[action][k]:raise ValueError('Invalid '+k)
  required={'add_contact':['first_name'],'add_event':['title','date'],'add_note':['category','content']}[action]
  if any(not d.get(k,'').strip() for k in required):raise ValueError('Required data field is empty')
  if action=='add_event':datetime.date.fromisoformat(d['date'])
  if action=='add_note':
   if d['category'] not in CATEGORIES:raise ValueError('Invalid note category')
   if 'request_id' not in d:d['request_id']=str(uuid.uuid4())
   else:
    parsed=uuid.UUID(d['request_id'])
    if parsed.version not in {1,2,3,4,5}:raise ValueError('request_id must be a supported UUID')
 return p
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None

def main():
 try:p=validate(json.load(sys.stdin))
 except Exception as e:print(json.dumps({'ok':False,'error':'Invalid bounded request: '+str(e)}));return 2
 request_id=p.get('data',{}).get('request_id')
 if '--check-request' in sys.argv:print(json.dumps({'ok':True,'action':p['action'],'request_id':request_id}));return 0
 names=['CRM_ASSISTANT_TOKEN','VERCEL_AUTOMATION_BYPASS_SECRET']
 if not os.environ.get('HTTPS_PROXY') or not all(os.environ.get(n,'').startswith('oc-sent-v2') for n in names):
  print(json.dumps({'ok':False,'error':'Use a fresh Gateway-hosted gateway_exec run with protected egress; native shell is not a substitute.'}));return 2
 headers={'Content-Type':'application/json','Authorization':'Bearer '+os.environ[names[0]],'x-vercel-protection-bypass':os.environ[names[1]]}
 req=urllib.request.Request(ENDPOINT,data=json.dumps(p).encode(),headers=headers,method='POST')
 try:
  with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as r:status=r.status;raw=r.read(2*1024*1024+1)
 except urllib.error.HTTPError as e:status=e.code;raw=e.read(65536)
 except Exception:
  print(json.dumps({'ok':False,'error':'Transport failed; write outcome may be unknown. Do not automatically retry.','request_id':request_id}));return 1
 try:result=json.loads(raw)
 except Exception:result={'ok':False,'error':'Non-JSON upstream response; do not automatically retry writes.'}
 if not isinstance(result,dict):result={'ok':False,'error':'Invalid upstream response'}
 print(json.dumps({'http_status':status,'request_id':request_id,'result':result},ensure_ascii=False));return 0 if 200<=status<300 and result.get('ok') is True else 1
if __name__=='__main__':sys.exit(main())
