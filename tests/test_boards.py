"""Independent real HTTP multi-board isolation, persistence and MCP contract."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json,sys,tempfile,threading,unittest,uuid
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
from mcp_server import Board,BoardError,RPC

def note(key,text='Data'):return {'id':key,'type':'sticky','x':0,'y':0,'w':182,'h':118,'text':text}

class Boards(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.path=Path(self.tmp.name)/'state.json'
  self.http=server.Server(0,server.Store(self.path));self.thread=threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()
  self.a=Board(f'http://127.0.0.1:{self.http.server_port}','actor_a');self.b=Board(self.a.url,'actor_b')
 def tearDown(self):self.http.shutdown();self.http.server_close();self.thread.join(2);self.tmp.cleanup()
 def new(self,title='New',**kw):return self.a.create_board(title,dry_run=False,**kw)['id']
 def test_clean_create_default_untouched_and_duplicate_independent_history(self):
  self.a.batch([{'action':'create','object':note('default_note')}],dry_run=False)
  original=self.a.state();disk=self.path.read_bytes();key=self.new('Copy',source_id='default')
  self.assertEqual(self.a.state(),original);self.assertEqual(self.path.read_bytes(),disk)
  self.a.select_board(key);self.assertIn('default_note',self.a.state()['objects'])
  with self.assertRaises(BoardError):self.a.history('undo',False)
  self.a.edit(['default_note'],{'text':'Changed only copy'},dry_run=False)
  self.a.history('undo',False);self.assertEqual(self.a.state()['objects']['default_note']['text'],'Data')
  self.a.select_board('default');self.assertEqual(self.a.state(),original)
  clean=self.new('Clean');self.a.select_board(clean);self.assertEqual(self.a.state()['objects'],{})
 def test_parallel_create_receipt_is_idempotent_and_changed_receipt_conflicts(self):
  payload={'actor':'a','opId':'creation','title':'Example'}
  with ThreadPoolExecutor(max_workers=4) as pool:out=list(pool.map(lambda _:self.a.request('POST','/api/boards',payload),range(4)))
  self.assertEqual(len({x['id'] for x in out}),1);self.assertEqual(len(self.a.list_boards()['boards']),2)
  with self.assertRaises(BoardError) as cm:self.a.request('POST','/api/boards',dict(payload,title='Different'))
  self.assertEqual(cm.exception.status,409)
 def test_histories_presence_and_identical_object_ids_are_scoped(self):
  one=self.new('One');two=self.new('Two');self.a.select_board(one);self.b.select_board(two)
  for c in (self.a,self.b):c.batch([{'action':'create','object':note('same')}],dry_run=False,op_id='same_op')
  self.a.history('undo',False);self.assertNotIn('same',self.a.state()['objects']);self.assertIn('same',self.b.state()['objects'])
  self.a.request('POST','/api/presence',{'actor':'present_a','name':'A','color':'#6250cf','x':1,'y':2})
  peers=self.b.request('POST','/api/presence',{'actor':'present_b','name':'B','color':'#6250cf','x':3,'y':4})['peers']
  self.assertNotIn('present_a',[p['actor'] for p in peers])
 def test_raw_demo_create_and_restart_recovery(self):
  key=self.new('Separate demo',board={'title':'ignored','objects':{'raw':note('raw')}})
  self.a.select_board(key);self.a.edit(['raw'],{'text':'Saved'},dry_run=False)
  catalog=server.BoardCatalog(server.Store(self.path));state=catalog.get(key).get()['state'];self.assertEqual(state,self.a.state())
  (Path(self.tmp.name)/'boards'/f'{key}.json').write_text('{corrupt',encoding='utf8')
  repaired=server.BoardCatalog(server.Store(self.path));self.assertEqual(repaired.get(key).get()['state'],state)
 def test_invalid_missing_path_escape_no_implicit_creation(self):
  for key in ('../state','bad','a'*32):
   with self.subTest(key=key),self.assertRaises(BoardError):self.a.select_board(key)
   self.assertEqual(self.a.board,'default')
  self.assertEqual(len(self.a.list_boards()['boards']),1)
 def test_corrupt_extra_board_does_not_hide_default(self):
  key=self.new('Corrupt');self.http.catalog.loaded.pop(key)
  path=Path(self.tmp.name)/'boards'/f'{key}.json';path.write_text('{bad',encoding='utf8');path.with_suffix('.backup.json').write_text('{bad',encoding='utf8')
  rows=self.a.list_boards()['boards'];self.assertIn('default',[b['id'] for b in rows]);self.assertTrue(next(b for b in rows if b['id']==key).get('error'))
 def test_mcp_rpc_list_create_select_and_atomic_template_on_selected(self):
  rpc=RPC(self.a);rpc.dispatch({'jsonrpc':'2.0','id':1,'method':'initialize'})
  def call(name,args):
   r=rpc.dispatch({'jsonrpc':'2.0','id':2,'method':'tools/call','params':{'name':name,'arguments':args}})['result'];self.assertFalse(r['isError'],r);return json.loads(r['content'][0]['text'])
  self.assertEqual(len(call('board_list',{})['boards']),1)
  original=self.b.state()['objects']
  preview=call('board_create',{'title':'New'});self.assertTrue(preview['dry_run']);self.assertEqual(len(call('board_list',{})['boards']),1)
  created=call('board_create',{'title':'New','dry_run':False});call('board_select',{'id':created['id']})
  call('board_template',{'kind':'flowchart','spec':{'nodes':[{'id':'one','label':'Start'}]},'dry_run':False})
  self.assertGreater(len(self.a.state()['objects']),0);self.assertEqual(self.b.state()['objects'],original)

if __name__=='__main__':unittest.main()
