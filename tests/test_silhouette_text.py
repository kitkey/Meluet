"""MCP shapes keep complete text inside a conservative silhouette rectangle."""
import unittest
import unicodedata
from mcp_templates import build
from mcp_templates.text_fit import silhouette_layout,glyph_units
import engine

class SilhouetteText(unittest.TestCase):
 def test_full_text_for_languages_wide_glyphs_and_unbroken_words(self):
  labels=['Разработка продукта '*7,'WMWM@% '*25,'ОченьДлинноеНеразрывноеНазвание'*10,'漢字テキスト'*35,'Latin words and ЩШЮЖ '*20]
  for shape in ('diamond','ellipse'):
   for text in labels:
    with self.subTest(shape=shape,text=text[:15]):
     w,h,wrapped=silhouette_layout(text,shape)
     self.assertEqual(''.join(text.split()),''.join(wrapped.split()))
     fx,fy=(.58,.34) if shape=='diamond' else (.64,.64)
     for line in wrapped.splitlines():self.assertLessEqual(sum(glyph_units(c) for c in line)*16,w*fx+1e-6)
     self.assertGreaterEqual(h*fy,len(wrapped.splitlines())*16*1.3+24)
 def test_generator_schema_references_and_determinism(self):
  spec={'nodes':[{'id':'d','label':'Разработка продукта '*7,'shape':'diamond'},{'id':'e','label':'WMWM@% '*20,'shape':'ellipse'}],'edges':[{'from':'d','to':'e','label':'Переход'}]}
  result=build('graph',spec,'silhouette');self.assertEqual(result,build('graph',spec,'silhouette'))
  engine.check_objects({o['id']:dict(o,version=1) for o in result['objects']})
  for source in spec['nodes']:
   node=next(o for o in result['objects'] if o['id']==result['references']['nodes'][source['id']])
   self.assertEqual(''.join(source['label'].split()),''.join(node['text'].split()))
 def test_rectangular_shapes_preserve_incumbent_layout(self):
  self.assertEqual(silhouette_layout('Short text','round'),(244,76,'Short text'))
  self.assertEqual(silhouette_layout('Short text','rect'),(244,76,'Short text'))
 def test_character_cap_matches_svg_safety_wrap(self):
  for shape in ('diamond','ellipse'):
   w,h,text=silhouette_layout('i'*400+'\n'+'a\u0301'*160,shape)
   cap=int((w-24)/(16*.56))
   self.assertTrue(all(len(line)<cap for line in text.splitlines()))
   self.assertTrue(all(not unicodedata.combining(line[0]) for line in text.splitlines() if line))
if __name__=='__main__':unittest.main()
