"""Synthetic media/discussion schema, HTTP/MCP, persistence and conflicts."""
import base64
from copy import deepcopy
from pathlib import Path
import sys,tempfile,threading,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine,server
from mcp_server import Board,BoardError

PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlWQAAAAASUVORK5CYII='
def obj(key,shape,**kw):return dict(id=key,type='shape',shape=shape,x=0,y=0,w=100,h=80,text=key,**kw)
def ink():return obj('ink','ink',points=[[.1,.1],[.5,.4],[.9,.8]],pressures=[.1,.5,1.],tilts=[[0,0],[12,-20],[80,40]],pointerType='pen',stroke='#6250cf',strokeWidth=5,opacity=1)
def comment():return obj('comment','comment',thread=[],resolved=False,anchor='')
def op(state,actor='a',**kw):return engine.apply_operation(state,dict(actor=actor,opId='op'+str(state['revision']),**kw),now_ms=1000)

class Schema(unittest.TestCase):
 def test_ink_image_comment_all_validate(self):
  for o in (ink(),obj('image','image',src=PNG),comment()):engine.check_objects({o['id']:o},versions=False)
 def test_media_rejects_external_svg_fake_nonfinite_and_pressure_mismatch(self):
  bad=[obj('x','image',src='https://example.org/a.png'),obj('x','image',src='data:image/svg+xml;base64,PHN2Zy8+'),obj('x','image',src='data:image/png;base64,AAAA'),dict(ink(),pressures=[.2]),dict(ink(),pressures=[0,float('nan'),1]),dict(ink(),tilts=[[0,0],[91,0],[0,0]]),dict(comment(),resolved='yes'),obj('x','rect',src=PNG)]
  for o in bad:
   with self.subTest(o=o),self.assertRaises(ValueError):engine.check_objects({o['id']:o},versions=False)
 def test_reply_cas_undo_redo_and_reopen(self):
  s=engine.initial_state();s=op(s,type='batch',changes=[{'action':'create','object':comment()}]);version=s['objects']['comment']['version']
  s=op(s,type='comment',id='comment',version=version,action='reply',text='Первое',author='Автор')
  self.assertEqual(s['objects']['comment']['thread'][0]['time'],1000)
  before=deepcopy(s)
  with self.assertRaises(engine.OperationError):op(s,actor='b',type='comment',id='comment',version=version,action='reply',text='Lost',author='Другой')
  self.assertEqual(s,before)
  s=op(s,type='undo');self.assertEqual(s['objects']['comment']['thread'],[])
  s=op(s,type='redo');self.assertEqual(len(s['objects']['comment']['thread']),1)
  s=op(s,type='comment',id='comment',version=s['objects']['comment']['version'],action='resolve')
  with self.assertRaises(ValueError):op(s,type='comment',id='comment',version=s['objects']['comment']['version'],action='reply',text='No',author='A')
  s=op(s,type='comment',id='comment',version=s['objects']['comment']['version'],action='reopen');self.assertFalse(s['objects']['comment']['resolved'])
 def test_same_op_id_different_actors_messages_remain_distinct(self):
  s=engine.initial_state();s=op(s,type='batch',changes=[{'action':'create','object':comment()}])
  for actor in ('a','b'):s=engine.apply_operation(s,dict(actor=actor,opId='same',type='comment',id='comment',version=s['objects']['comment']['version'],action='reply',text='Hello',author=actor),now_ms=1000)
  self.assertEqual(len({m['id'] for m in s['objects']['comment']['thread']}),2)

class HTTP(unittest.TestCase):
 def test_real_http_mcp_persistence_and_concurrent_reply(self):
  with tempfile.TemporaryDirectory() as tmp:
   path=Path(tmp)/'board.json';http=server.Server(0,server.Store(path));thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
   try:
    a=Board(f'http://127.0.0.1:{http.server_port}','media_a');b=Board(a.url,'media_b')
    a.batch([{'action':'create','object':o} for o in (ink(),obj('image','image',src=PNG),comment())],dry_run=False)
    before=a.state();self.assertTrue(a.comment('comment',text='Preview')['dry_run']);self.assertEqual(before,a.state())
    a.comment('comment',text='First',author='Первый',dry_run=False);stale=before['objects']['comment']['version']
    with self.assertRaises(BoardError):b.write({'type':'comment','id':'comment','version':stale,'action':'reply','text':'Stale','author':'B'})
    b.comment('comment',text='Second',author='Второй',dry_run=False);a.comment('comment','resolve',dry_run=False)
    saved=a.state();reloaded=server.Store(path).snapshot()['state'];self.assertEqual(saved,reloaded)
    self.assertEqual(len(saved['objects']['comment']['thread']),2);self.assertEqual(saved['objects']['ink']['pressures'],[.1,.5,1.])
   finally:http.shutdown();http.server_close();thread.join(2)

if __name__=='__main__':unittest.main()
