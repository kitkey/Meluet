"""Real MCP JSON-lines subprocess + real temporary HTTP server, plus layout geometry.

Run from project: python -m unittest discover -s tests -p test_mcp.py -v
Only stdlib, synthetic examples, temporary storage; never touches running board.
"""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from mcp_server import Board,BoardError,RPC,TOOLS
from mcp_templates import build,bounds
import engine
import server


def shape(key,x=0,y=0):
    return {'id':key,'type':'shape','shape':'round','x':x,'y':y,'w':220,'h':80,'text':key}


def verify(objects):
    engine.check_objects({o['id']:dict(o,version=1) for o in objects})


class Layouts(unittest.TestCase):
    def test_bounds_include_rotated_rectangle(self):
        obj=dict(shape('rotated'),w=100,h=20,rotation=90)
        box=bounds([obj])
        for a,b in zip(box,[40,-40,60,60]):self.assertAlmostEqual(a,b)

    def test_graph_cycle_condensation_keeps_all_edges_and_nodes(self):
        spec={'nodes':[{'id':k,'label':('Длинная подпись '*6)+k} for k in 'abcdef'],
              'edges':[{'from':a,'to':b} for a,b in [('a','b'),('b','c'),('c','b'),('a','d'),('d','e'),('c','f')]]}
        out=build('graph',spec,'test');verify(out['objects'])
        nodes=[o for o in out['objects'] if o['type']=='shape' and o['shape']=='round']
        self.assertEqual(len(nodes),6)
        for i,a in enumerate(nodes):
            for b in nodes[i+1:]:
                self.assertFalse(a['x']<b['x']+b['w'] and a['x']+a['w']>b['x'] and a['y']<b['y']+b['h'] and a['y']+a['h']>b['y'])
        self.assertEqual(sum(o['type']=='edge' for o in out['objects']),6)
        self.assertIn('cycles',out['notes'][0])
        self.assertEqual(out,build('graph',spec,'test'))

    def test_graph_unknown_duplicate_self_loop(self):
        with self.assertRaises(ValueError):build('graph',{'nodes':[{'id':'a'},{'id':'a'}]})
        with self.assertRaises(ValueError):build('graph',{'nodes':[{'id':'a'}],'edges':[{'from':'a','to':'b'}]})
        out=build('graph',{'nodes':[{'id':'a'}],'edges':[{'from':'a','to':'a'}]})
        self.assertIn('Self-loop',out['notes'][0]);verify(out['objects'])

    def test_mindmap_is_editable_and_nonempty(self):
        out=build('mindmap',{'root':{'label':'Цель','children':[{'label':'Ветка','children':[{'label':'Шаг'}]},{'label':'Другая ветка'}]}})
        verify(out['objects']);self.assertEqual(sum(o['type']=='edge' for o in out['objects']),3)

    def test_all_chart_types_signed_zero_and_points(self):
        for kind in ('bar','stacked','line','scatter','area','pie'):
            with self.subTest(kind=kind):
                out=build('chart',{'chart':kind,'categories':['А','Б','В'],'series':[{'name':'Ряд','values':[1,4,2]}]})
                verify(out['objects'])
                self.assertTrue(all(0<=v<=1 for o in out['objects'] for point in o.get('points',[]) for v in point))
        for vals in ([0,0],[-8,-2],[-2,5]):
            verify(build('chart',{'chart':'line','categories':['А','Б'],'series':[{'name':'Тест','values':vals}]})['objects'])

    def test_chart_rejects_bad_data(self):
        for spec in ({'categories':['А'],'series':[{'name':'A','values':[]}]},
                     {'chart':'pie','categories':['А'],'series':[{'name':'A','values':[0]}]},
                     {'chart':'stacked','categories':['А'],'series':[{'name':'A','values':[-1]}]},
                     {'categories':['А'],'series':[{'name':'A','values':[float('nan')]}]}):
            with self.subTest(spec=spec),self.assertRaises(ValueError):build('chart',spec)

    def test_numeric_scatter_uses_real_x_distance(self):
        out=build('chart',{'chart':'scatter','x':[0,1,10],'series':[{'name':'Опыт','values':[1,2,3]}]})
        verify(out['objects'])
        dots=[o for o in out['objects'] if o.get('shape')=='ellipse']
        self.assertAlmostEqual((dots[1]['x']-dots[0]['x'])/(dots[2]['x']-dots[0]['x']),.1)
        with self.assertRaises(ValueError):build('chart',{'chart':'line','x':[2,1],'series':[{'name':'Ряд','values':[1,2]}]})

    def test_roadmap_iso_dates_dependencies_and_bad_order(self):
        rows=[{'id':'a','label':'Исследования','start':'2027-01-01','end':'2027-01-10'},
              {'id':'b','label':'Запуск','start':'2027-01-11','end':'2027-01-12','depends_on':['a']}]
        out=build('roadmap',{'tasks':rows});verify(out['objects'])
        self.assertEqual(sum(o['type']=='edge' for o in out['objects']),1)
        bad=deepcopy(rows);bad[0]['end']='2026-01-01'
        with self.assertRaises(ValueError):build('roadmap',{'tasks':bad})

    def test_long_chart_labels_do_not_cover_legend(self):
        out=build('chart',{'categories':['Очень длинное название '*5,'Коротко'],'series':[{'name':'Серия','values':[1,3]}]})
        labels=[o for o in out['objects'] if o.get('shape')=='label']
        cat=next(o for o in labels if 'Очень' in o['text'])
        legend=next(o for o in labels if o['text']=='Серия')
        self.assertGreater(legend['y'],cat['y']+cat['h'])


class Integration(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix='meluet-mcp-')
        self.http=server.Server(0,server.Store(Path(self.tmp.name)/'board.json'))
        self.thread=threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()
        self.url=f'http://127.0.0.1:{self.http.server_port}'
        self.board=Board(self.url,'mcp_test')

    def tearDown(self):
        self.http.shutdown();self.http.server_close();self.thread.join(3);self.tmp.cleanup()

    def create(self,key='new',**kwargs):
        return self.board.batch([{'action':'create','object':shape(key,5000,5000)}],**kwargs)

    def test_dry_run_is_read_only_and_create_preserves_original(self):
        before=self.board.state();result=self.create()
        self.assertTrue(result['dry_run']);self.assertEqual(self.board.state(),before)
        after=self.create(dry_run=False)['state']
        for key,obj in before['objects'].items():self.assertEqual(obj,after['objects'][key])
        self.assertIn('new',after['objects'])

    def test_actual_stdio_initialize_list_call_errors_notifications(self):
        reqs=[{'jsonrpc':'2.0','id':1,'method':'initialize','params':{'protocolVersion':'2025-11-25','capabilities':{},'clientInfo':{'name':'test','version':'1'}}},
              {'jsonrpc':'2.0','method':'notifications/initialized'},
              {'jsonrpc':'2.0','id':2,'method':'tools/list'},
              {'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'board_inspect','arguments':{}}},
              {'jsonrpc':'2.0','id':4,'method':'tools/call','params':{'name':'board_batch','arguments':{'changes':[{'action':'create','object':shape('stdio')}],'dry_run':False}}},
              {'jsonrpc':'2.0','id':5,'method':'tools/call','params':{'name':'board_inspect','arguments':{'ids':['stdio']}}},
              {'jsonrpc':'2.0','id':6,'method':'tools/call','params':{'name':'missing','arguments':{}}}]
        payload='\n'.join(json.dumps(r,ensure_ascii=False) for r in reqs)+'\n{bad json\n'
        p=subprocess.run([sys.executable,'-B',str(ROOT/'mcp_server.py'),'--url',self.url,'--actor','stdio_test'],input=payload.encode('utf8'),stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=12)
        self.assertEqual(p.returncode,0,p.stderr.decode())
        out=[json.loads(line) for line in p.stdout.splitlines()]
        self.assertEqual(len(out),7);self.assertEqual(out[0]['result']['protocolVersion'],'2025-11-25')
        self.assertEqual(len(out[1]['result']['tools']),len(TOOLS))
        self.assertFalse(out[3]['result']['isError'])
        self.assertEqual(json.loads(out[4]['result']['content'][0]['text'])['count'],1)
        self.assertEqual(out[-2]['error']['code'],-32602);self.assertEqual(out[-1]['error']['code'],-32700)
        self.assertIn('stdio',self.board.state()['objects'])

    def test_atomic_conflict_and_no_partial_changes(self):
        created=self.create(dry_run=False)['state'];version=created['objects']['new']['version']
        self.board.edit(['new'],{'text':'Changed'},dry_run=False)
        with self.assertRaises(BoardError) as cm:
            self.board.batch([{'action':'create','object':shape('should_not_exist')},
                              {'action':'update','id':'new','version':version,'patch':{'text':'Stale'}}],dry_run=False)
        self.assertEqual(cm.exception.status,409)
        self.assertNotIn('should_not_exist',self.board.state()['objects'])

    def test_revision_guard_is_enforced_by_http_not_only_preview(self):
        before=self.board.state();self.create('unrelated',dry_run=False)
        with self.assertRaises(BoardError) as cm:
            self.board.write({'type':'batch','revision':before['revision'],'changes':[{'action':'create','object':shape('stale_layout')}]})
        self.assertEqual(cm.exception.status,409);self.assertNotIn('stale_layout',self.board.state()['objects'])

    def test_template_placement_versions_and_repeat_prefix(self):
        spec={'nodes':[{'id':'a','label':'Начало'},{'id':'b','label':'Готово'}],'edges':[{'from':'a','to':'b'}]}
        before=self.board.state();preview=self.board.template('flowchart',spec,prefix='test_flow')
        self.assertEqual(self.board.state(),before)
        old_box=bounds(list(before['objects'].values()))
        self.assertGreater(preview['template_bounds'][0],old_box[2]+100)
        self.board.template('flowchart',spec,prefix=preview['prefix'],dry_run=False,expected_revision=preview['revision'])
        for key,obj in before['objects'].items():self.assertEqual(obj,self.board.state()['objects'][key])
        with self.assertRaises(BoardError):self.board.template('flowchart',spec,prefix='test_flow',dry_run=False)
        with self.assertRaises(BoardError):self.board.template('flowchart',spec,origin=[old_box[0],old_box[1]])

    def test_undo_redo_and_stable_actor(self):
        self.create('undo_me',dry_run=False)
        self.assertTrue(self.board.history()['dry_run'])
        self.board.history('undo',False);self.assertNotIn('undo_me',self.board.state()['objects'])
        again=Board(self.url,'mcp_test');again.history('redo',False)
        self.assertIn('undo_me',again.state()['objects'])

    def test_lock_requires_separate_unlock(self):
        self.create('locked',dry_run=False)
        self.board.edit(['locked'],{'locked':True},dry_run=False)
        with self.assertRaises(BoardError):self.board.edit(['locked'],{'text':'No'},dry_run=False)
        self.board.edit(['locked'],{'locked':False},dry_run=False)
        self.board.edit(['locked'],{'text':'Yes'},dry_run=False)
        self.assertEqual(self.board.state()['objects']['locked']['text'],'Yes')

    def test_connect_search_neighbors_and_alignment(self):
        self.create('left',dry_run=False);self.create('right',dry_run=False)
        self.board.connect([{'from':'left','to':'right','text':'Передать','route':'elbow'}],dry_run=False)
        result=self.board.inspect(ids=['left'],include_neighbors=True)
        self.assertEqual(result['count'],3)
        self.board.align(['left','right'],'horizontal',gap=72,dry_run=False)
        state=self.board.state()['objects'];self.assertEqual(state['right']['x']-state['left']['x'],292)
        self.assertEqual(self.board.inspect(query='передать')['count'],1)

    def test_invalid_urls_dont_connect(self):
        for url in ('https://127.0.0.1:8765','http://example.org','http://localhost:8765','http://127.0.0.1.evil','http://user:pass@127.0.0.1','http://127.0.0.1/api'):
            with self.subTest(url=url),self.assertRaises(ValueError):Board(url)

    def test_unknown_api_arguments_return_json_error(self):
        rpc=RPC(self.board)
        self.assertEqual(rpc.dispatch({'jsonrpc':'2.0','id':1,'method':'tools/list'})['error']['code'],-32002)
        rpc.dispatch({'jsonrpc':'2.0','id':2,'method':'initialize','params':{}})
        self.assertEqual(rpc.dispatch({'jsonrpc':'2.0','id':3,'method':'tools/call','params':{'name':'board_inspect','arguments':{'oops':1}}})['error']['code'],-32602)

    def test_demo_presets_validate_and_import_without_replacing(self):
        presets=json.loads((ROOT/'web/presets.json').read_text(encoding='utf8'))
        self.assertGreaterEqual(len(presets),10)
        for preset in presets:verify(preset['objects'])
        old=self.board.state()['objects']
        showcase=json.loads((ROOT/'examples/mcp/showcase.json').read_text(encoding='utf8'))
        changes=[{'action':'create','object':o} for o in showcase['objects'].values()]
        after=self.board.batch(changes,dry_run=False)['state']['objects']
        self.assertTrue(set(old)<=set(after));self.assertEqual(len(after),len(old)+len(changes))


if __name__=='__main__':unittest.main()
