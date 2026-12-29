import json,sys,tempfile,threading,unittest,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
from mcp_server import Board,BoardError
class CommentEdit(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.path=Path(self.tmp.name)/'board.json';self.store=server.Store(self.path);self.http=server.Server(0,self.store);threading.Thread(target=self.http.serve_forever,daemon=True).start();self.http.sharing.data={'enabled':True,'tokens':{}}
  for token,role in [('owner','owner'),('ed1','editor'),('ed2','editor'),('comm','commenter'),('view','viewer')]:self.http.sharing.data['tokens'][self.http.sharing.key(token)]={'role':role,'board':'default'}
  self.clients={token:Board(self.http.origin,'client_'+token,credential=token) for token in ['owner','ed1','ed2','comm','view']};self.owner=self.clients['owner'];self.owner.batch([dict(action='create',object=dict(id='C',type='shape',shape='comment',x=0,y=0,w=48,h=44,text='',thread=[],resolved=False,anchor=''))],dry_run=False)
 def tearDown(self):self.http.shutdown();self.http.server_close();self.tmp.cleanup()
 def pin(self):return self.owner.state()['objects']['C']
 def test_own_metadata_undo_reload(self):
  self.owner.comment('C',text='Original',dry_run=False);old=self.pin()['thread'][0];preview=self.owner.comment('C',action='edit',messageId=old['id'],text='Changed');self.assertTrue(preview['dry_run']);self.assertEqual(self.pin()['thread'][0],old)
  self.owner.comment('C',action='edit',messageId=old['id'],text='Changed',dry_run=False);new=self.pin()['thread'][0];self.assertEqual([new[k] for k in ['id','actor','author','time']],[old[k] for k in ['id','actor','author','time']]);self.assertGreaterEqual(new['editedAt'],old['time']);self.owner.history('undo',dry_run=False);self.assertEqual(self.pin()['thread'][0],old);self.owner.history('redo',dry_run=False);self.assertEqual(server.Store(self.path).get()['state']['objects']['C']['thread'][0],new)
 def test_spoof_foreign_viewer_and_metadata(self):
  a=self.clients['ed1'];a.comment('C',text='Editor',dry_run=False);m=self.pin()['thread'][0]
  for token in ['ed2','comm','view']:
   b=self.clients[token]
   with self.assertRaises(BoardError):b.write(dict(type='comment',id='C',version=self.pin()['version'],action='edit',messageId=m['id'],text='Spoof'))
  with self.assertRaises(BoardError):a.write(dict(type='comment',id='C',version=self.pin()['version'],action='edit',messageId=m['id'],text='Changed',author='Forged'))
  a.comment('C',action='edit',messageId=m['id'],text='Mine',dry_run=False);self.assertEqual(self.pin()['thread'][0]['text'],'Mine')
 def test_raw_batch_and_replace_bypass(self):
  self.owner.comment('C',text='Owner',dry_run=False)
  for token in ['ed1','comm']:
   b=self.clients[token];pin=self.pin()
   for cmd in [dict(type='batch',changes=[dict(action='update',id='C',version=pin['version'],patch=dict(thread=[]))]),dict(type='batch',changes=[dict(action='create',object=dict(pin,id='forged'))]),dict(type='replace',revision=b.state()['revision'],board=dict(title='No',objects={}))]:
    with self.assertRaises(BoardError):b.write(cmd)
  self.assertEqual(len(self.pin()['thread']),1)
 def test_closed_and_stale(self):
  a=self.clients['comm'];a.comment('C',text='Original',dry_run=False);m=self.pin()['thread'][0];old=self.pin()['version'];self.owner.comment('C',text='Other',dry_run=False)
  with self.assertRaises(BoardError):a.write(dict(type='comment',id='C',version=old,action='edit',messageId=m['id'],text='Stale'))
  a.comment('C',action='resolve',dry_run=False)
  with self.assertRaises(BoardError):a.comment('C',action='edit',messageId=m['id'],text='Closed',dry_run=False)
  a.comment('C',action='reopen',dry_run=False);a.comment('C',action='edit',messageId=m['id'],text='Reopened',dry_run=False)
if __name__=='__main__':unittest.main()
