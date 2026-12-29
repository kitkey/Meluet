"""MCP graph routing is explicit, editable and accepted by the HTTP schema."""
import unittest
import test_mcp
from mcp_server import BoardError
from mcp_templates import build

class RoutingMCP(unittest.TestCase):
 setUp=test_mcp.Integration.setUp
 tearDown=test_mcp.Integration.tearDown
 def test_generated_avoid_routes_and_schema_commit(self):
  spec={'nodes':[{'id':k,'label':k} for k in 'abc'],'edges':[{'from':'a','to':'b'},{'from':'b','to':'c'},{'from':'a','to':'c'}]}
  result=self.board.template('graph',spec,prefix='router',dry_run=False)
  edges=[o for o in result['state']['objects'].values() if o['type']=='edge' and o.get('group')=='router']
  self.assertEqual(len(edges),3);self.assertTrue(all(o['route']=='avoid' for o in edges))
  before=self.board.state();self.board.edit([edges[0]['id']],{'route':'curve','curveOffset':96},dry_run=False,expected_revision=before['revision'])
  self.board.history('undo',False)
  self.assertEqual(self.board.state()['objects'][edges[0]['id']]['route'],'avoid')
 def test_generated_dependencies_use_explicit_obstacle_routes(self):
  graph=build('graph',{'nodes':[{'id':'a'},{'id':'b'}],'edges':[{'from':'a','to':'b'}]})
  self.assertEqual(next(o for o in graph['objects'] if o['type']=='edge')['route'],'avoid')
  roadmap=build('roadmap',{'tasks':[{'id':'a','start':'2027-01-01','end':'2027-01-02'},{'id':'b','start':'2027-01-03','end':'2027-01-04','depends_on':['a']}]})
  edge=next(o for o in roadmap['objects'] if o['type']=='edge')
  self.assertEqual(edge['route'],'avoid');self.assertEqual(edge['fromPort'],{'side':'right','offset':.5});self.assertEqual(edge['toPort'],{'side':'left','offset':.5})
if __name__=='__main__':unittest.main()
