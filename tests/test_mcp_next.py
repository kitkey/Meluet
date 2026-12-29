"""Synthetic regression tests for MCP layout and stable repeated edits."""
from copy import deepcopy
import unittest
import test_mcp
from mcp_server import BoardError, RPC
from mcp_templates import build, Drawing
import engine

class LayoutRegression(unittest.TestCase):
    def test_padding_and_explicit_newlines_fit_svg_renderer(self):
        for width in (40,84,310,730):
            for size in (12,17,28):
                text,height=Drawing.text_layout(width,'Очень длинная строка\nSecond line '*4,size)
                capacity=max(1,int((height-24)/(size*1.3)))
                self.assertGreaterEqual(capacity,len(text.splitlines()))
                columns=max(1,int((width-24)/(size*.56)))
                self.assertTrue(all(len(line)<=columns for line in text.splitlines()))

    def test_long_roadmap_owner_stays_inside_row(self):
        owner='Руководитель исследовательского подразделения '*9
        spec={'tasks':[{'id':str(i),'label':'Исследование и выпуск продукта '*4,
                       'start':'2027-01-01','end':'2027-01-02','owner':owner} for i in range(3)]}
        out=build('roadmap',spec,'long');engine.check_objects({o['id']:dict(o,version=1) for o in out['objects']})
        by={o['id']:o for o in out['objects']}
        tasks=out['references']['tasks']
        for i in range(2):
            title=by[tasks[str(i)]['title']];own=by[tasks[str(i)]['owner']];nxt=by[tasks[str(i+1)]['title']]
            self.assertGreaterEqual(own['y'],title['y']+title['h']+8)
            self.assertGreaterEqual(nxt['y'],own['y']+own['h']+20)
            self.assertEqual(''.join(own['text'].split()),''.join(owner.split()))
        self.assertEqual(out,build('roadmap',spec,'long'))

    def test_parallel_reciprocal_and_skip_edges_keep_all_links(self):
        spec={'nodes':[{'id':x} for x in 'abc'],'edges':[
            {'from':'a','to':'b','label':'Запрос'}, {'from':'a','to':'b','label':'Повтор'},
            {'from':'b','to':'a','label':'Ответ'}, {'from':'b','to':'c'}, {'from':'a','to':'c'}]}
        out=build('graph',spec,'routes')
        edges=[o for o in out['objects'] if o['type']=='edge']
        self.assertEqual(len(edges),5)
        self.assertEqual(len({(e['curveOffset'] if e['from']<e['to'] else -e['curveOffset']) for e in edges[:3]}),3)
        engine.check_objects({o['id']:dict(o,version=1) for o in out['objects']})

    def test_curve_offset_rejects_nonfinite_or_out_of_range(self):
        objs={x:{'id':x,'type':'shape','shape':'round','x':0,'y':0,'w':220,'h':80,'text':x,'version':1} for x in 'ab'}
        for value in (float('nan'),float('inf'),2001,-2001,True,'3'):
            bad=deepcopy(objs);bad['edge']={'id':'edge','type':'edge','from':'a','to':'b','curveOffset':value,'version':1}
            with self.subTest(value=value),self.assertRaises(engine.OperationError):engine.check_objects(bad)

class RepeatedEditing(unittest.TestCase):
    setUp=test_mcp.Integration.setUp
    tearDown=test_mcp.Integration.tearDown

    def test_references_preview_commit_repeated_edit_conflict_undo(self):
        rpc=RPC(self.board)
        rpc.dispatch({'jsonrpc':'2.0','id':0,'method':'initialize','params':{}})
        spec={'tasks':[{'id':'research','label':'Исследование','owner':'Команда','start':'2027-01-01','end':'2027-01-05'}]}
        before=self.board.state()
        preview=self.board.template('roadmap',spec,prefix='repeat')
        self.assertEqual(before,self.board.state())
        result=self.board.template('roadmap',spec,prefix='repeat',dry_run=False,expected_revision=preview['revision'])
        self.assertEqual(preview['references'],result['references'])
        title=result['references']['tasks']['research']['title'];bar=result['references']['tasks']['research']['bar']
        bar_before=deepcopy(self.board.state()['objects'][bar])
        for i in range(3):
            state=self.board.inspect(ids=[title,bar])
            response=rpc.dispatch({'jsonrpc':'2.0','id':i+1,'method':'tools/call','params':{'name':'board_edit','arguments':{'ids':[title],'patch':{'text':f'Правка {i}'},'dry_run':False,'expected_revision':state['revision']}}})
            self.assertFalse(response['result']['isError'])
            self.assertEqual(self.board.state()['objects'][bar],bar_before)
        with self.assertRaises(BoardError):self.board.edit([title],{'text':'Stale'},dry_run=False,expected_revision=result['revision'])
        self.board.history('undo',False)
        self.assertEqual(self.board.state()['objects'][title]['text'],'Правка 1')
        self.board.history('redo',False)
        self.assertEqual(self.board.state()['objects'][title]['text'],'Правка 2')

if __name__=='__main__':unittest.main()
