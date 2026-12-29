import copy
from pathlib import Path
import sys,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine

def shape(id,kind='round',**kw):return dict(id=id,type='shape',shape=kind,x=0,y=0,w=300 if kind=='frame' else 100,h=200 if kind=='frame' else 70,text=id,**kw)
class Frames(unittest.TestCase):
 def setUp(self):
  self.s=engine.initial_state();self.s['objects']={};self.n=0
  self.op([dict(action='create',object=o) for o in [shape('F','frame'),shape('A',frame='F'),shape('O'),shape('Nested','frame',frame='F'),shape('B',frame='Nested'),dict(id='C',type='shape',shape='comment',x=90,y=5,w=32,h=32,text='',anchor='A',thread=[],resolved=False,frame='F')]])
 def op(self,changes=None,kind='batch',actor='a'):
  self.n+=1;cmd=dict(type=kind,actor=actor,opId=str(self.n))
  if changes is not None:cmd['changes']=changes
  self.s=engine.apply_operation(self.s,cmd)
 def patch(self,id,patch):return dict(action='update',id=id,version=self.s['objects'][id]['version'],patch=patch)
 def test_nested_follow_pin_once_and_outside(self):
  self.op([self.patch('F',dict(x=200,y=80))]);self.assertEqual(self.s['objects']['A']['x'],200);self.assertEqual(self.s['objects']['B']['x'],200);self.assertEqual(self.s['objects']['C']['x'],290);self.assertEqual(self.s['objects']['O']['x'],0)
  self.op(kind='undo');self.assertEqual(self.s['objects']['C']['x'],90);self.op(kind='redo');self.assertEqual(self.s['objects']['C']['x'],290)
 def test_resize_independent_and_delete_detach(self):
  self.op([self.patch('F',dict(w=600,h=400))]);self.assertEqual(self.s['objects']['A']['w'],100)
  self.op([dict(action='delete',id='F',version=self.s['objects']['F']['version'])]);self.assertEqual(self.s['objects']['A']['frame'],'');self.assertEqual(self.s['objects']['B']['frame'],'Nested');self.op(kind='undo');self.assertEqual(self.s['objects']['A']['frame'],'F')
 def test_locked_content_rejects_whole_move(self):
  self.op([self.patch('B',dict(locked=True))]);before=copy.deepcopy(self.s)
  with self.assertRaises(engine.OperationError):self.op([self.patch('F',dict(x=50))])
  self.assertEqual(self.s,before)
 def test_cycles_and_explicit_membership(self):
  with self.assertRaises(engine.OperationError):self.op([self.patch('F',dict(frame='Nested'))])
  self.op([self.patch('A',dict(frame=''))]);self.op([self.patch('F',dict(x=30))]);self.assertEqual(self.s['objects']['A']['x'],0)
 def test_history_guards_foreign_content(self):
  self.op([self.patch('F',dict(x=20))]);self.op([self.patch('A',dict(text='Чужая правка'))],actor='b')
  with self.assertRaises(engine.OperationError):self.op(kind='undo')

if __name__=='__main__':unittest.main()
