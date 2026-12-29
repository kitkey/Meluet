from pathlib import Path
import sys,unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine
from mcp_templates import build

def node(id,parent='',**props):return dict(id=id,type='shape',shape='round',x=0,y=0,w=200,h=70,text=id,mindParent=parent,mindCollapsed=False,**props)
class MindTree(unittest.TestCase):
 def setUp(self):self.s=engine.initial_state();self.s['objects']={};self.n=0;self.op([dict(action='create',object=node('R')),dict(action='create',object=node('A','R')),dict(action='create',object=node('B','A'))])
 def op(self,changes=None,kind='batch',actor='a'):
  self.n+=1;cmd=dict(type=kind,actor=actor,opId=str(self.n))
  if changes is not None:cmd['changes']=changes
  self.s=engine.apply_operation(self.s,cmd)
 def patch(self,id,patch):return dict(action='update',id=id,version=self.s['objects'][id]['version'],patch=patch)
 def test_cycle_missing_parent(self):
  for parent in ['B','missing']:
   with self.assertRaises(engine.OperationError):self.op([self.patch('R',dict(mindParent=parent))])
 def test_locked_parent_rejects_children(self):
  self.op([self.patch('R',dict(locked=True))])
  with self.assertRaises(engine.OperationError):self.op([dict(action='create',object=node('C','R'))])
  with self.assertRaises(engine.OperationError):self.op([self.patch('R',dict(locked=False)),dict(action='create',object=node('C','R'))])
 def test_collapse_is_one_history_action(self):
  self.op([self.patch('A',dict(mindCollapsed=True))]);self.assertTrue(self.s['objects']['A']['mindCollapsed']);self.op(kind='undo');self.assertFalse(self.s['objects']['A']['mindCollapsed']);self.op(kind='redo');self.assertTrue(self.s['objects']['A']['mindCollapsed'])
 def test_delete_reparents_and_undo(self):
  self.op([dict(action='delete',id='A',version=self.s['objects']['A']['version'])]);self.assertEqual(self.s['objects']['B']['mindParent'],'R');self.op(kind='undo');self.assertEqual(self.s['objects']['B']['mindParent'],'A')
 def test_undo_parent_creation_with_foreign_child(self):
  self.op([dict(action='create',object=node('C','R'))]);self.op([dict(action='create',object=node('D','C'))],actor='b')
  with self.assertRaises(engine.OperationError):self.op(kind='undo')
 def test_mcp_template_has_tree_metadata(self):
  out=build('mindmap',{'root':{'label':'Цель','children':[{'label':'Шаг','children':[{'label':'Дело'}]}]}},'map')
  nodes=[o for o in out['objects'] if 'mindParent'in o];self.assertEqual(len(nodes),3);engine.check_objects({o['id']:dict(o,version=1) for o in out['objects']})

if __name__=='__main__':unittest.main()
