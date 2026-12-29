from copy import deepcopy
import json,random,unittest
from pathlib import Path
import test_mcp
from mcp_server import BoardError
from mcp_templates import build,Drawing,_graph
from language import language

def chain(n):return {'nodes':[{'id':str(i),'label':'Task '+str(i)} for i in range(n)],'edges':[{'from':str(i),'to':str(i+1),'label':'next'} for i in range(n-1)]}
class FoldedChain(unittest.TestCase):
 def test_default_golden_and_optin_preserve_all(self):
  default=chain(24)
  gold=json.loads((Path(__file__).parent/'fixtures/folded_chain.default24.json').read_text(encoding='utf8'))
  token=language.set('ru')
  try:
   self.assertEqual(build('graph',default,'fold'),gold)
  finally:
   language.reset(token)
  label=next(o for o in gold['objects'] if o['id']=='fold_47')
  self.assertEqual(label['text'],'Сеть зависимостей')
  label['text']='Dependency graph'
  self.assertEqual(build('graph',default,'fold'),gold)
  for n in (1,24,25,150):
   spec=chain(n);random.Random(42).shuffle(spec['nodes']);spec['edges'].reverse();
   if spec['edges']:spec['edges'][0].update(fromPort={'side':'right','offset':.25},toPort={'side':'left','offset':.75})
   before=deepcopy(spec);d=Drawing('fold','Synthetic chain');_graph(spec,d);raw=d.finish();out=build('graph',dict(spec,layout='folded-chain'),'fold',title='Synthetic chain')
   self.assertEqual(spec,before);self.assertEqual(out['references'],raw['references']);self.assertEqual([o['id'] for o in out['objects']],[o['id'] for o in raw['objects']]);self.assertEqual([{k:v for k,v in o.items() if k not in ('x','y','w','h')} for o in out['objects']],[{k:v for k,v in o.items() if k not in ('x','y','w','h')} for o in raw['objects']]);self.assertTrue(all(o.get('w',0)<=10000 and o.get('h',0)<=10000 for o in out['objects']))
 def test_narrow_contract(self):
  bad=[{'nodes':[{'id':'a'},{'id':'b'},{'id':'c'}],'edges':[{'from':'a','to':'b'},{'from':'a','to':'c'}]}, {'nodes':[{'id':'a'},{'id':'b'}],'edges':[{'from':'a','to':'b'},{'from':'a','to':'b'}]}, {'nodes':[{'id':'a'},{'id':'b'}],'edges':[{'from':'a','to':'b'},{'from':'b','to':'a'}]}, {'nodes':[{'id':'a'},{'id':'b'}],'edges':[]}, {'nodes':[{'id':'a'}],'edges':[{'from':'a','to':'a'}]}]
  for spec in bad:
   with self.assertRaises(ValueError):build('graph',dict(spec,layout='folded-chain'))
  for columns in (True,1,25,'4',None):
   with self.assertRaises(ValueError):build('graph',dict(chain(25),layout='folded-chain',columns=columns))
  with self.assertRaises(ValueError):build('graph',dict(chain(2),layout='unknown'))
 def test_caps_not_raised(self):
  for n in (25,150):
   with self.assertRaisesRegex(ValueError,'10000'):build('graph',chain(n))
  with self.assertRaisesRegex(ValueError,'10000'):build('graph',dict(chain(150),layout='folded-chain',columns=2))
  with self.assertRaisesRegex(ValueError,'10000'):build('graph',dict(chain(24),layout='folded-chain',columns=24))
  long=chain(150)
  for node in long['nodes']:node.update(shape='diamond',label='Long label '*40)
  with self.assertRaisesRegex(ValueError,'10000'):build('graph',dict(long,layout='folded-chain'))
class FoldedTools(unittest.TestCase):
 setUp=test_mcp.Integration.setUp
 tearDown=test_mcp.Integration.tearDown
 def test_atomic_preview_cas_history(self):
  self.board.create_board('Synthetic folded chain',dry_run=False,select=True);empty=self.board.state();spec=dict(chain(150),layout='folded-chain');before=deepcopy(spec);preview=self.board.template('graph',spec,prefix='fold');self.assertEqual(self.board.state(),empty);self.assertEqual(spec,before);result=self.board.template('graph',spec,prefix='fold',dry_run=False,expected_revision=preview['revision']);state=self.board.state();self.assertEqual(len(state['objects']),301);self.assertEqual(result['references'],preview['references']);self.assertEqual(state['revision'],empty['revision']+1)
  with self.assertRaises(BoardError):self.board.template('graph',spec,prefix='another',dry_run=False,expected_revision=empty['revision'])
  self.board.history('undo',False);self.assertFalse(self.board.state()['objects']);self.board.history('redo',False);redo=self.board.state();self.assertEqual(set(redo['objects']),set(state['objects']));self.assertEqual({key:{k:v for k,v in o.items() if k!='version'} for key,o in redo['objects'].items()},{key:{k:v for k,v in o.items() if k!='version'} for key,o in state['objects'].items()})
 def test_invalid_commit_leaves_empty(self):
  self.board.create_board('Synthetic rejected chain',dry_run=False,select=True);empty=self.board.state()
  for spec in (chain(25),chain(150),dict(chain(150),layout='folded-chain',columns=2),dict(chain(3),layout='unknown')):
   before=deepcopy(spec)
   with self.assertRaises((BoardError,ValueError)):self.board.template('graph',spec,prefix='bad',dry_run=False,expected_revision=empty['revision'])
   self.assertEqual(self.board.state(),empty);self.assertEqual(spec,before)
if __name__=='__main__':unittest.main()
