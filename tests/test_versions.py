import json,sys,tempfile,threading,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
from versions import Versions
from mcp_server import Board,BoardError

class VersionTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.store=server.Store(Path(self.tmp.name)/'board.json');self.http=server.Server(0,self.store);threading.Thread(target=self.http.serve_forever,daemon=True).start();self.b=Board(f'http://127.0.0.1:{self.http.server_port}','version_test')
 def tearDown(self):self.http.shutdown();self.http.server_close();self.tmp.cleanup()
 def test_save_restore_separate_and_private_metadata(self):
  old=self.b.state();preview=self.b.versions('save',name='План');self.assertTrue(preview['dry_run']);self.assertEqual(self.b.versions()['versions'],[])
  saved=self.b.versions('save',name='План',dry_run=False);listing=self.b.versions()['versions'];self.assertEqual(set(listing[0]),{'id','name','createdAt','revision'})
  restored=self.b.versions('restore',id=saved['id'],title='Восстановлено',dry_run=False);self.assertNotEqual(restored['id'],'default');self.assertEqual(self.b.state(),old)
  source=Versions(self.http.catalog,server.atomic_write).read('default',saved['id']);self.assertEqual(set(source['board']),{'title','objects','voting'});self.assertEqual(restored['state']['objects'].keys(),old['objects'].keys())
 def test_stale_and_retry_and_corruption(self):
  v=Versions(self.http.catalog,server.atomic_write);cmd=dict(action='save',actor='a',opId='x',name='Версия',revision=self.store.state['revision']);a=v.execute('default',cmd);self.assertEqual(v.execute('default',cmd),a)
  with self.assertRaises(ValueError):v.execute('default',dict(cmd,opId='stale',revision=0))
  path=v.directory('default')/(a['id']+'.json');raw=json.loads(path.read_text('utf8'));raw['name']='Changed';path.write_text(json.dumps(raw),'utf8')
  with self.assertRaises(ValueError):v.read('default',a['id'])
 def test_roles_cannot_list_or_write(self):
  self.http.sharing.data={'enabled':True,'tokens':{self.http.sharing.key('owner'):{'role':'owner'}}}
  for role in ['viewer','commenter','editor']:
   token='token_'+role;self.http.sharing.data['tokens'][self.http.sharing.key(token)]={'role':role,'board':'default'}
   import http.client
   for method,body in [('GET',None),('POST',json.dumps(dict(action='save',actor='guest',opId='x',name='No',revision=1)))]:
    c=http.client.HTTPConnection('127.0.0.1',self.http.server_port);c.request(method,'/api/versions',body,{'Authorization':'Bearer '+token,'Origin':self.b.url,'Content-Type':'application/json'});r=c.getresponse();data=r.read();self.assertEqual(r.status,403,data);self.assertNotIn(b'objects',data);c.close()
 def test_damaged_json_shapes_do_not_block_good_versions(self):
  v=Versions(self.http.catalog,server.atomic_write);good=v.execute('default',dict(action='save',actor='a',opId='good',name='Good',revision=self.store.state['revision']))
  for index,raw in enumerate([[],None,'text',{},dict(sha256=3)]):
   path=v.directory('default')/(f'{index:032x}'+'.json');path.write_text(json.dumps(raw),'utf8')
  items=v.listing('default')['versions'];self.assertEqual(len(items),6);self.assertEqual(sum(bool(x.get('damaged')) for x in items),5)
  result=v.execute('default',dict(action='restore',id=good['id'],actor='a',opId='restore'));self.assertNotEqual(result['id'],'default')

if __name__=='__main__':unittest.main()
