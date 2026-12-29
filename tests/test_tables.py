import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from table_ops import table_patch
from board_schema import validate

class Tables(unittest.TestCase):
 def setUp(self):self.o=dict(id='T',type='table',x=0,y=0,w=500,h=300,version=1,text=json.dumps([['Тема','Статус','Приоритет'],['A','План','10'],['B','Готово','2']]),tableSort={'column':2,'direction':'desc'},tableGroup=1)
 def apply(self,action,**kw):self.o.update(table_patch(self.o,action,**kw));validate({'T':self.o},lambda msg:(_ for _ in ()).throw(ValueError(msg)))
 def test_structure_preserves_view_columns(self):
  self.apply('add_column',column=0);self.assertEqual(self.o['tableSort']['column'],3);self.assertEqual(self.o['tableGroup'],2)
  self.apply('delete_column',column=2);self.assertEqual(self.o['tableGroup'],0);self.assertEqual(self.o['tableSort']['column'],2)
  self.apply('delete_column',column=2);self.assertEqual(self.o['tableSort']['column'],-1)
 def test_cell_and_row(self):
  self.apply('set_cell',row=2,column=0,value='<script>中文🙂</script>');self.apply('add_row',values=['C','План','1']);self.assertEqual(len(json.loads(self.o['text'])),4)
  self.apply('delete_row',row=1);self.assertEqual(json.loads(self.o['text'])[1][0],'<script>中文🙂</script>')
 def test_bounds_and_last_column(self):
  for args in [dict(action='set_cell',row=3,column=0,value='x'),dict(action='delete_column',column=-1),dict(action='add_row',values=['few'])]:
   with self.assertRaises(ValueError):table_patch(self.o,**args)
  self.apply('delete_column',column=2);self.apply('delete_column',column=1)
  with self.assertRaises(ValueError):self.apply('delete_column',column=0)
 def test_deleted_group_forgets_lanes(self):
  self.o['tableGroups']=['Свободно']
  self.apply('delete_column',column=0)
  self.assertEqual(self.o['tableGroups'],['Свободно'])
  self.apply('delete_column',column=0)
  self.assertEqual(self.o['tableGroups'],[])
 def test_view_schema(self):
  self.o.update(tableView='kanban',tableFilter='План');validate({'T':self.o},lambda msg:(_ for _ in ()).throw(ValueError(msg)))
  for field,value in [('tableView','unknown'),('tableSort',{'column':30,'direction':'asc'}),('tableGroup',True)]:
   old=self.o.get(field);self.o[field]=value
   with self.assertRaises(ValueError):validate({'T':self.o},lambda msg:(_ for _ in ()).throw(ValueError(msg)))
   if old is None:self.o.pop(field)
   else:self.o[field]=old

if __name__=='__main__':unittest.main()
