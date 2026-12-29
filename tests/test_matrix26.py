from pathlib import Path
import sys,unittest,copy
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine
from mcp_templates import build
from language import language

class MatrixTest(unittest.TestCase):
    def setUp(self):
        # These fixtures document the existing Russian number format.
        self.addCleanup(language.reset, language.set('ru'))

    def test_english_matrix(self):
        self.addCleanup(language.reset, language.set('en'))
        labels = {o['text'] for o in self.make()}
        self.assertTrue({'Metric', '0.0', '20.0', '—', 'Раз'}.issubset(labels))

    def make(self,**params):
        s=dict(title='Нагрузка по дням',columns=['Пн','Вт','Ср'],rows=[{'label':'Раз','values':[0,None,20]}])
        s.update(params)
        before=copy.deepcopy(s)
        a=build('heatmap',s)
        assert before==s
        engine.check_objects({o['id']:dict(o,version=1) for o in a['objects']})
        return a['objects']
    def test_confirm(self):
        a=self.make()
        self.assertEqual(self.make(),a)
        by={o['text']:o for o in a}
        self.assertIn('0,0',by);self.assertIn('—',by)
        self.assertNotEqual(by['0,0']['fill'],by['—']['fill'])
        self.assertNotEqual(by['0,0']['fill'],by['20,0']['fill'])
    def test_constant(self):
        a=self.make(rows=[dict(label='a',values=[1,1,1])])
        self.assertEqual(sum(o['text']=='1,0' for o in a),3)
    def test_invalid(self):
        for v in (float('nan'),float('inf'),True,'a',10**500):
            with self.assertRaises(ValueError):self.make(rows=[dict(label='test',values=[3,v,-1])])
        for arg in (dict(columns=[]),dict(rows=[]),dict(digits=7),dict(min=2),dict(max=19),dict(columns=['a','a','c']),dict(rows=[dict(label='b',values=[None]*3)])):
            with self.assertRaises(ValueError):self.make(**arg)
    def test_signed(self):
        a=self.make(rows=[dict(label='Время',values=[-3.1,-.00001,2])],digits=2)
        self.assertEqual(sum(o['text']=='−3,10' for o in a),1)
        self.assertEqual(sum(o['text']=='0,00' for o in a),1)
    def test_long_heading(self):
        a=self.make(title='Проверка ' * 16)
        self.assertLess(a[-2]['y']+a[-2]['h'],0)
    def test_cardinality(self):
        self.make(columns=[str(i) for i in range(24)],rows=[dict(label=str(i),values=list(range(24))) for i in range(34)])
        with self.assertRaises(ValueError):
            self.make(columns=[str(i) for i in range(24)],rows=[dict(label=str(i),values=list(range(24))) for i in range(35)])

    def test_api_roundtrip(self):
        import threading,tempfile,server
        from mcp_server import Board,TOOLS
        enum=next(t['inputSchema']['properties']['kind']['enum'] for t in TOOLS if t['name']=='board_template')
        with tempfile.TemporaryDirectory() as td:
            http=server.Server(0,server.Store(Path(td)/'test.json'))
            t=threading.Thread(target=http.serve_forever,daemon=True);t.start()
            try:
                b=Board(f'http://127.0.0.1:{http.server_port}','heatmap_user')
                specs=[('heatmap',{'columns':['A','B'],'rows':[{'label':'x','values':[4,None]}]}),
                       ('sequence',{'participants':[{'id':'p','label':'P'},{'id':'q','label':'Q'}],
                        'messages':[{'from':'q','to':'p','label':'OK','reply':True}]})]
                for kind,spec in specs:
                    self.assertIn(kind,enum)
                    prior=b.state()
                    plan=b.template(kind,spec)
                    self.assertEqual(prior,b.state())
                    b.template(kind,spec,prefix=plan['prefix'],dry_run=False,expected_revision=plan['revision'])
                    saved=b.state()
                    self.assertTrue(all(i in saved['objects'] for i in plan['ids']))
                    self.assertTrue(all(saved['objects'][k]==v for k,v in prior['objects'].items()))
            finally:
                http.shutdown();http.server_close();t.join(3)
