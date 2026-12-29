import copy
from pathlib import Path
import sys,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine

class Anchor(unittest.TestCase):
 def setUp(self):
  self.s=engine.initial_state();self.s['objects']={};self.n=0
  self.op([{'action':'create','object':dict(id='N',type='sticky',text='Идея',x=0,y=0,w=100,h=80)},
           {'action':'create','object':dict(id='C',type='shape',shape='comment',text='',x=90,y=5,w=32,h=32,thread=[],resolved=False,anchor='N')}])
 def op(self,changes=None,kind='batch',actor='a'):
  self.n+=1;cmd=dict(type=kind,actor=actor,opId=str(self.n))
  if changes is not None:cmd['changes']=changes
  self.s=engine.apply_operation(self.s,cmd)
 def patch(self,id,patch):return dict(action='update',id=id,version=self.s['objects'][id]['version'],patch=patch)
 def test_follow_and_history(self):
  self.op([self.patch('N',dict(x=200,y=-20))]);self.assertEqual((self.s['objects']['C']['x'],self.s['objects']['C']['y']),(290,-15))
  self.op(kind='undo');self.assertEqual(self.s['objects']['C']['x'],90)
  self.op(kind='redo');self.assertEqual(self.s['objects']['C']['x'],290)
 def test_delete_detaches_and_restores(self):
  self.op([dict(action='delete',id='N',version=self.s['objects']['N']['version'])]);self.assertEqual(self.s['objects']['C']['anchor'],'');self.assertEqual(self.s['objects']['C']['x'],90)
  self.op(kind='undo');self.assertEqual(self.s['objects']['C']['anchor'],'N')
 def test_direct_pin_move_and_foreign_change(self):
  self.op([self.patch('N',dict(x=200)),self.patch('C',dict(x=300))]);self.assertEqual(self.s['objects']['C']['x'],300)
  self.op([self.patch('C',dict(text='Чужая правка'))],actor='b');before=copy.deepcopy(self.s)
  with self.assertRaises(engine.OperationError):self.op(kind='undo')
  self.assertEqual(self.s,before)

if __name__=='__main__':unittest.main()
