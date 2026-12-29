import json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from board_schema import validate
from table_ops import table_patch
class Timeline(unittest.TestCase):
 def setUp(self):self.o=dict(id='T',type='table',x=0,y=0,w=800,h=300,version=1,text=json.dumps([['Задача','Начало','Конец'],['A','2026-12-26','2026-12-26']]),tableView='timeline',tableTimeline=dict(label=0,start=1,end=2))
 def check(self):validate({'T':self.o},lambda msg:(_ for _ in ()).throw(ValueError(msg)))
 def test_legacy_and_configuration(self):
  self.check();self.o['tableTimeline']['end']=1
  with self.assertRaises(ValueError):self.check()
  self.o.pop('tableTimeline');self.o.pop('tableView');self.check()
 def test_rebase_and_delete(self):
  self.o.update(table_patch(self.o,'add_column',column=0));self.check();self.assertEqual(self.o['tableTimeline']['start'],2)
  self.o.update(table_patch(self.o,'delete_column',column=2));self.check();self.assertIsNone(self.o['tableTimeline']);self.assertEqual(self.o['tableView'],'grid')
