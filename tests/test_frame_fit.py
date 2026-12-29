import unittest
from copy import deepcopy
import test_mcp
import engine
from mcp_server import BoardError
from mcp_templates import build
class FrameFit(unittest.TestCase):
 def test_generated_and_legacy_schema(self):
  out=build('graph',{'nodes':[{'id':'a'},{'id':'b'}],'edges':[{'from':'a','to':'b'}]},'fit');objects={o['id']:dict(o,version=1) for o in out['objects']};frame=next(o for o in objects.values() if o.get('shape')=='frame');self.assertIs(frame['frameFit'],True);engine.check_objects(objects)
  for value in (False,None):
   old=deepcopy(objects)
   if value is None:del old[frame['id']]['frameFit']
   else:old[frame['id']]['frameFit']=value
   engine.check_objects(old)
  for patch in ({'frameFit':1},{'frameFit':None},{'frameFit':True,'shape':'round'}):
   bad=deepcopy(objects);bad[frame['id']].update(patch)
   with self.assertRaises(Exception):engine.check_objects(bad)
class FrameFitTools(unittest.TestCase):
 setUp=test_mcp.Integration.setUp
 tearDown=test_mcp.Integration.tearDown
 def test_preview_toggle_cas_history(self):
  self.board.create_board('Synthetic frame fitting',dry_run=False,select=True);preview=self.board.template('graph',{'nodes':[{'id':'a'}]},prefix='fit');self.assertFalse(self.board.state()['objects']);self.board.template('graph',{'nodes':[{'id':'a'}]},prefix='fit',dry_run=False,expected_revision=preview['revision']);state=self.board.state();frame=next(o for o in state['objects'].values() if o.get('shape')=='frame');self.board.edit([frame['id']],{'frameFit':False});self.assertEqual(state,self.board.state());self.board.edit([frame['id']],{'frameFit':False},dry_run=False,expected_revision=state['revision']);self.assertIs(self.board.state()['objects'][frame['id']]['frameFit'],False)
  with self.assertRaises(BoardError):self.board.edit([frame['id']],{'frameFit':True},dry_run=False,expected_revision=state['revision'])
  self.board.history('undo',False);self.assertIs(self.board.state()['objects'][frame['id']]['frameFit'],True);self.board.history('redo',False);self.assertIs(self.board.state()['objects'][frame['id']]['frameFit'],False)
 def test_budget_rejection_does_not_write(self):
  self.board.create_board('Synthetic layout budget',dry_run=False,select=True);state=self.board.state()
  for count in (25,150):
   spec={'nodes':[{'id':str(i),'text':'Task '+str(i)} for i in range(count)],'edges':[{'from':str(i),'to':str(i+1)} for i in range(count-1)]};before=deepcopy(spec)
   with self.assertRaises((BoardError,ValueError)):self.board.template('graph',spec,prefix='budget',dry_run=False,expected_revision=state['revision'])
   self.assertEqual(self.board.state(),state);self.assertEqual(spec,before)
if __name__=='__main__':unittest.main()
