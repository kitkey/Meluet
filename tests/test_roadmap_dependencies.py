"""Roadmap dependency changes preserve data, IDs, refs and atomic history."""
from copy import deepcopy
from datetime import date,timedelta
import json
from pathlib import Path
import unittest
import test_mcp
from mcp_server import BoardError
from mcp_templates import build
from language import language
import engine
F=Path(__file__).parent/'fixtures'
SPEC=json.loads((F/'roadmap_dependencies.spec.json').read_text(encoding='utf8'))
EXPECTED=json.loads((F/'roadmap_dependencies.expected.json').read_text(encoding='utf8'))
class RoadmapLayout(unittest.TestCase):
 def test_data_ids_refs_and_dependencies_preserved(self):
  spec=deepcopy(SPEC);before=deepcopy(spec);out=build('roadmap',spec,'roadmap')
  self.assertEqual(spec,before);self.assertEqual([o['id'] for o in out['objects']],EXPECTED['ids']);self.assertEqual(out['references'],EXPECTED['references'])
  self.assertEqual([{f:o[f] for f in ('id','from','to')} for o in out['objects'] if o['type']=='edge'],EXPECTED['bindings'])
  token=language.set('ru')
  try:
   localized=build('roadmap',spec,'roadmap')
   self.assertEqual({o['id']:o['text'] for o in localized['objects'] if o.get('text')},EXPECTED['text'])
  finally:
   language.reset(token)
  self.assertEqual({o['id']:o['text'] for o in out['objects'] if o.get('text')},dict(EXPECTED['text'],roadmap_133='Roadmap'))
  engine.check_objects({o['id']:dict(o,version=1) for o in out['objects']})
  for edge in [o for o in out['objects'] if o['type']=='edge']:
   self.assertEqual(edge['route'],'avoid');self.assertEqual(edge['fromPort'],{'side':'right','offset':.5});self.assertEqual(edge['toPort'],{'side':'left','offset':.5})
class RoadmapTools(unittest.TestCase):
 setUp=test_mcp.Integration.setUp
 tearDown=test_mcp.Integration.tearDown
 def test_atomic_explicit_retime_preview_cas_history(self):
  self.board.create_board('Synthetic roadmap tools',dry_run=False,select=True)
  preview=self.board.template('roadmap',SPEC,prefix='calendar');empty=self.board.state();self.assertFalse(empty['objects'])
  result=self.board.template('roadmap',SPEC,prefix='calendar',dry_run=False,expected_revision=preview['revision']);self.assertEqual(result['references'],preview['references'])
  state=self.board.state();refs=result['references']['tasks']['T07'];bar=state['objects'][refs['bar']];dates=state['objects'][refs['dates']]
  task=SPEC['tasks'][7];first=min(date.fromisoformat(t['start']) for t in SPEC['tasks']);last=max(date.fromisoformat(t['end']) for t in SPEC['tasks']);span=(last-first).days+1
  a=date.fromisoformat(task['start'])+timedelta(days=2);b=date.fromisoformat(task['end'])+timedelta(days=2)
  changes=[{'action':'update','id':bar['id'],'version':bar['version'],'patch':{'x':bar['x']+2*1040/span}},{'action':'update','id':dates['id'],'version':dates['version'],'patch':{'text':f'{a.isoformat()} → {b.isoformat()}'}}]
  self.board.batch(changes);self.assertEqual(self.board.state(),state)
  edited=self.board.batch(changes,dry_run=False,expected_revision=state['revision'])['state']
  self.assertNotEqual(edited['objects'][bar['id']]['x'],bar['x'])
  with self.assertRaises(BoardError):self.board.edit([bar['id']],{'x':0},dry_run=False,expected_revision=state['revision'])
  self.board.history('undo',False);undone=self.board.state();self.assertEqual(undone['objects'][bar['id']]['x'],bar['x']);self.assertEqual(undone['objects'][dates['id']]['text'],dates['text'])
  self.board.history('redo',False);redone=self.board.state();self.assertEqual(redone['objects'][bar['id']]['x'],edited['objects'][bar['id']]['x']);self.assertEqual(redone['objects'][dates['id']]['text'],edited['objects'][dates['id']]['text'])
  before_edges={o['id']:{k:o.get(k) for k in ('from','to','fromPort','toPort')} for o in state['objects'].values() if o['type']=='edge'}
  after_edges={o['id']:{k:o.get(k) for k in ('from','to','fromPort','toPort')} for o in redone['objects'].values() if o['type']=='edge'}
  self.assertEqual(before_edges,after_edges)
if __name__=='__main__':unittest.main()
