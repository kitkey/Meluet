import json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from board_schema import validate
from table_ops import table_patch
class Fields(unittest.TestCase):
 def setUp(self):self.o=dict(id='T',type='table',x=0,y=0,w=800,h=300,version=1,text=json.dumps([['Число','Дата','Отмечено','Статус'],['-12.345','2024-02-29','true','План'],['','','','']]),tableFields=[dict(type='number',precision=2),dict(type='date',format='ru'),dict(type='checkbox'),dict(type='select',options=['План','Готово'])],tableGroup=3)
 def check(self):validate({'T':self.o},lambda msg:(_ for _ in ()).throw(ValueError(msg)))
 def test_types_and_invalid_values(self):
  self.check()
  for c,v in [(0,'NaN'),(0,'١٢'),(0,'１２'),(0,'1e3'),(0,'1,2'),(1,'2026-02-30'),(2,'yes'),(3,'Unknown')]:
   old=self.o['text'];self.o.update(table_patch(self.o,'set_cell',row=1,column=c,value=v))
   with self.assertRaises(ValueError):self.check()
   self.o['text']=old
 def test_rebase_and_clear_filter(self):
  self.o['tableWhere']=dict(column=0,op='gt',value='-20');self.check();self.o.update(table_patch(self.o,'add_column',column=0));self.check();self.assertEqual(self.o['tableWhere']['column'],1);self.assertEqual(self.o['tableFields'][1]['type'],'number')
  self.o.update(table_patch(self.o,'delete_column',column=1));self.check();self.assertIsNone(self.o['tableWhere'])
 def test_blank_select_group_and_filter_operators(self):
  self.o.update(table_patch(self.o,'set_cell',row=1,column=3,value=''));self.check()
  for where in [dict(column=2,op='gt',value='true'),dict(column=0,op='checked'),dict(column=0,op='eq')]:
   self.o['tableWhere']=where
   with self.assertRaises(ValueError):self.check()
 def test_legacy_and_display_only_precision(self):
  original=self.o['text'];self.o['tableFields'][0]['precision']=0;self.check();self.assertEqual(original,self.o['text']);self.o.pop('tableFields');self.check()
