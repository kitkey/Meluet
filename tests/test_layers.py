"""Layer ownership, history and atomic guard tests on real transactional engine."""
import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine

class Layers(unittest.TestCase):
 def setUp(self):
  self.state=engine.initial_state();self.state['objects']={}
  self.opid=0
 def op(self,changes=None,kind='batch',actor='a'):
  self.opid+=1
  op={'actor':actor,'opId':str(self.opid),'type':kind}
  if changes is not None:op['changes']=changes
  self.state=engine.apply_operation(self.state,op)
  return self.state
 def create(self):
  self.op([{'action':'create','object':{'id':'L','type':'layer','name':'План','visible':True,'locked':False}},
           {'action':'create','object':{'id':'N','type':'sticky','layer':'L','x':0,'y':0,'w':100,'h':80,'text':'Идея'}}])
 def patch(self,id,patch):return {'action':'update','id':id,'version':self.state['objects'][id]['version'],'patch':patch}
 def test_locked_layer_and_separate_unlock(self):
  self.create();self.op([self.patch('L',{'locked':True})]);before=self.state
  with self.assertRaises(engine.OperationError):self.op([self.patch('N',{'x':10})])
  self.assertEqual(self.state,before)
  with self.assertRaises(engine.OperationError):self.op([self.patch('L',{'locked':False}),self.patch('N',{'x':10})])
  self.op([self.patch('L',{'locked':False})]);self.op([self.patch('N',{'x':10})]);self.assertEqual(self.state['objects']['N']['x'],10)
 def test_delete_undo_redo_and_references(self):
  self.create();self.op([{'action':'delete','id':'L','version':self.state['objects']['L']['version']}]);self.assertEqual(self.state['objects']['N']['layer'],'')
  self.op(kind='undo');self.assertEqual(self.state['objects']['N']['layer'],'L');self.op(kind='redo');self.assertNotIn('L',self.state['objects'])
 def test_invalid_layer_and_guarded_layer_undo(self):
  self.create()
  with self.assertRaises(engine.OperationError):self.op([self.patch('N',{'layer':'missing'})])
  self.op([{'action':'create','object':{'id':'B','type':'text','x':0,'y':0,'w':80,'h':30,'text':'Чужой','layer':'L'}}],actor='b')
  with self.assertRaises(engine.OperationError):self.op(kind='undo')

if __name__=='__main__':unittest.main()
