"""Nullable object-relative box ports through the real MCP HTTP contract."""
from copy import deepcopy
import unittest
import test_mcp
from mcp_server import BoardError
from mcp_templates import build
from board_schema import box_port

class PortSchema(unittest.TestCase):
 def test_valid_and_invalid_values(self):
  for side in ('left','right','top','bottom'):
   for offset in (0,.25,1):self.assertTrue(box_port({'side':side,'offset':offset}))
  self.assertTrue(box_port(None))
  for value in (True,False,0,[],{},'right',{'side':'right'},{'side':'RIGHT','offset':.5},{'side':'right','offset':True},{'side':'right','offset':float('nan')},{'side':'left','offset':-1},{'side':'left','offset':1.01},{'side':'left','offset':0,'extra':0}):
   with self.subTest(value=value):self.assertFalse(box_port(value))
 def test_template_preserves_port_spec_without_mutating_input(self):
  spec={'nodes':[{'id':'a'},{'id':'b'}],'edges':[{'from':'a','to':'b','fromPort':{'side':'right','offset':.25},'toPort':{'side':'left','offset':.75}}]};before=deepcopy(spec)
  out=build('graph',spec,'ports');edge=next(o for o in out['objects'] if o['type']=='edge')
  self.assertEqual(edge['fromPort'],spec['edges'][0]['fromPort']);self.assertEqual(spec,before)
  edge['fromPort']['offset']=.9;self.assertEqual(spec,before)
  bad=deepcopy(spec);bad['edges'][0]['fromPort']['offset']='.2'
  with self.assertRaises(ValueError):build('graph',bad)

class PortMCP(unittest.TestCase):
 setUp=test_mcp.Integration.setUp
 tearDown=test_mcp.Integration.tearDown
 def set_nodes(self):
  self.board.batch([{'action':'create','object':test_mcp.shape('left',2000,0)},{'action':'create','object':test_mcp.shape('right',2600,0)}],dry_run=False)
 def test_preview_commit_edit_reset_history_and_stale_guard(self):
  self.set_nodes();link={'id':'row_port','from':'left','to':'right','route':'avoid','fromPort':{'side':'right','offset':.25},'toPort':{'side':'left','offset':.75}}
  before=self.board.state();preview=self.board.connect([link]);self.assertEqual(before,self.board.state())
  self.board.connect([link],dry_run=False,expected_revision=preview['revision'])
  state=self.board.state();old=deepcopy(state['objects']['row_port'])
  self.board.edit(['row_port'],{'fromPort':{'side':'bottom','offset':1}},dry_run=False,expected_revision=state['revision'])
  with self.assertRaises(BoardError):self.board.edit(['row_port'],{'toPort':None},dry_run=False,expected_revision=state['revision'])
  self.board.history('undo',False);self.assertEqual(self.board.state()['objects']['row_port']['fromPort'],old['fromPort'])
  self.board.history('redo',False);self.assertEqual(self.board.state()['objects']['row_port']['fromPort'],{'side':'bottom','offset':1})
  self.board.edit(['row_port'],{'fromPort':None,'toPort':None},dry_run=False)
  stored=self.board.state()['objects']['row_port'];self.assertIsNone(stored['fromPort']);self.assertEqual((stored['from'],stored['to']),('left','right'))
 def test_bad_port_is_atomic(self):
  self.set_nodes();before=self.board.state()
  with self.assertRaises(BoardError):self.board.connect([{'id':'bad_port','from':'left','to':'right','fromPort':{'side':'right','offset':2}}],dry_run=False)
  self.assertEqual(before,self.board.state())
if __name__=='__main__':unittest.main()
