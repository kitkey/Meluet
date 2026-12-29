import copy
import json
import math
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from mcp_templates import Drawing
from mcp_templates.sequence26 import render


class Sequence26Tests(unittest.TestCase):
    def spec(self):
        return {'participants': [{'id': 'user', 'label': 'Покупатель'},
                                 {'id': 'shop', 'label': 'Магазин'},
                                 {'id': 'bank', 'label': 'Банк'}],
                'messages': [{'from': 'user', 'to': 'shop', 'label': 'Заказ'},
                             {'from': 'shop', 'to': 'bank', 'label': 'Оплата'},
                             {'from': 'bank', 'to': 'shop', 'label': 'Да', 'reply': True}]}

    def drawing(self, spec=None):
        d = Drawing('seq', 'Покупка без лишних шагов')
        render(self.spec() if spec is None else spec, d)
        return d

    def test_deterministic_input_unchanged_and_repeated_call(self):
        spec = self.spec(); original = copy.deepcopy(spec)
        a = self.drawing(spec); before = copy.deepcopy(a.objects)
        render(spec, a)
        self.assertEqual(before, a.objects)
        self.assertEqual(a.objects, self.drawing(spec).objects)
        self.assertEqual(original, spec)
        self.assertEqual(len(set(o['id'] for o in a.objects)), len(a.objects))

    def test_finish_is_callers_responsibility(self):
        d = self.drawing()
        self.assertFalse(any(o.get('shape') == 'frame' for o in d.objects))
        self.assertEqual(sum(o.get('shape') == 'frame' for o in d.finish()['objects']), 1)

    def test_arrows_and_reply_direction_and_attachment(self):
        d = self.drawing(); objects = {o['id']: o for o in d.objects}
        edges = [o for o in d.objects if o['type'] == 'edge' and o['arrow'] == 'end']
        self.assertEqual(len(edges), 3)
        self.assertEqual([o['dash'] for o in edges], [False, False, True])
        for i, edge in enumerate(edges):
            start, end = objects[edge['from']], objects[edge['to']]
            self.assertEqual(start['y'], end['y'])
            self.assertEqual(start['x'] < end['x'], i != 2)
            self.assertEqual(edge['route'], 'straight')

    def test_labels_have_padding_and_never_cover_arrows(self):
        d = self.drawing(); arrows = [o for o in d.objects if o['type'] == 'edge' and o['arrow'] == 'end']
        objects = {o['id']: o for o in d.objects}
        labels = [o for o in d.objects if o.get('shape') == 'rect' and o.get('fontSize') == 15]
        for label, arrow in zip(labels, arrows):
            self.assertGreaterEqual(label['w'], 32 + max(map(len, label['text'].splitlines())) * 15 * .72 - 1)
            self.assertLess(label['y'] + label['h'], objects[arrow['from']]['y'])
        self.assertGreaterEqual(labels[-1]['w'], 76)

    def test_long_headers_and_messages_get_space(self):
        spec = self.spec();spec['participants'][1]['label'] = 'Очень длинное название организации ' * 4
        spec['messages'][0]['label'] = 'Подробное описание запроса для проверки переноса слов ' * 5
        d = self.drawing(spec)
        headers = [o for o in d.objects if o.get('shape') == 'round']
        for a,b in zip(headers, headers[1:]):self.assertLess(a['x']+a['w'], b['x'])
        labels = [o for o in d.objects if o.get('shape') == 'rect' and o.get('fontSize') == 15]
        for a,b in zip(labels,labels[1:]):self.assertLess(a['y']+a['h'], b['y'])
        self.assertGreater(headers[1]['h'], 64)
        self.assertIn('\n',labels[0]['text'])

    def test_self_message_has_actual_directed_loop(self):
        spec = {'participants':[{'id':'one','label':'Сервис'}],
                'messages':[{'from':'one','to':'one','label':'Проверка','reply':True}]}
        d = self.drawing(spec);edges = [o for o in d.objects if o['type']=='edge']
        self.assertEqual(len(edges),4)
        self.assertTrue(all(o['from']!=o['to'] for o in edges))
        self.assertEqual(sum(o['arrow']=='end'for o in edges),1)
        self.assertTrue(all(o['dash']for o in edges))

    def test_empty_messages_and_json_geometry(self):
        spec = self.spec();spec['messages']=[];d=self.drawing(spec)
        json.dumps(d.finish(),allow_nan=False)
        for o in d.objects:
            if o['type']=='shape':
                self.assertTrue(all(math.isfinite(o[k])for k in ('x','y','w','h')))
                self.assertTrue(2<=o['w']<=10000 and 2<=o['h']<=10000)

    def test_invalid_is_transactional(self):
        bad = [None,{}, {'participants':[],'messages':[]}]
        for change in ('unknown','duplicate','reply','blank','unhashable','oversize'):
            spec=self.spec()
            if change=='unknown':spec['messages'][0]['from']='nobody'
            if change=='duplicate':spec['participants'][1]['id']='user'
            if change=='reply':spec['messages'][0]['reply']=1
            if change=='blank':spec['messages'][0]['label']='   '
            if change=='unhashable':spec['messages'][0]['to']=[]
            if change=='oversize':spec['messages']*=34
            bad.append(spec)
        for spec in bad:
            with self.subTest(spec=str(spec)[:80]):
                d=Drawing('bad','Тест')
                with self.assertRaises(ValueError):render(spec,d)
                self.assertEqual(d.objects,[])

    def test_batch_budget_and_large_vertical_layout_rejection(self):
        spec={'participants':[{'id':str(i),'label':'Участник'}for i in range(12)],
              'messages':[{'from':'0','to':'1','label':'ОК'}for _ in range(100)]}
        d=self.drawing(spec);self.assertLessEqual(len(d.finish()['objects']),1000)
        spec['messages']=[{'from':'0','to':'0','label':'Описание ' * 30}for _ in range(100)]
        d=Drawing('large','Тест')
        with self.assertRaises(ValueError):render(spec,d)
        self.assertEqual(d.objects,[])

    def test_different_input_requires_new_drawing(self):
        d=self.drawing();spec=self.spec();spec['messages']=[]
        with self.assertRaises(ValueError):render(spec,d)


if __name__ == '__main__':unittest.main()
