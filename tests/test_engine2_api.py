"""HTTP acceptance on ephemeral localhost and fresh temporary persistence only."""
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import Request, build_opener, ProxyHandler
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine
import server

def shape(key):
    return dict(id=key,type='shape',shape='round',x=1.5,y=-3.25,w=120,h=60,text='План',fill='#e7eaff',stroke='#5144cd',ink='#191927',strokeWidth=2,fontSize=16,align='center',rotation=0,dash=False,group='lane_1',locked=False,z=1)

class Engine2HTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'state.json'
        state=dict(revision=1,title='Тест',objects={},voting=dict(phase='idle',limit=3,round=0,votes={}),timer=engine.fresh_timer(),_history={},_seen={})
        self.path.write_bytes(server.pack(state))
        self.http=server.Server(0,server.Store(self.path))
        self.worker=threading.Thread(target=self.http.serve_forever,kwargs={'poll_interval':.02},daemon=True);self.worker.start()
        self.opener=build_opener(ProxyHandler({}));self.counter=0
    def tearDown(self):
        self.http.shutdown();self.http.server_close();self.worker.join(2)
    def post(self,value):
        body=value if isinstance(value,bytes) else server.encode(value)
        request=Request(self.http.origin+'/api/op',data=body,headers={'Origin':self.http.origin,'Content-Type':'application/json'})
        try:
            with self.opener.open(request,timeout=10) as response:return response.status,json.load(response)
        except HTTPError as error:return error.code,json.load(error)
    def op(self,**payload):
        self.counter+=1
        return self.post(dict(actor='test',opId=str(self.counter),**payload))

    def test_600_editable_objects_undo_redo_and_reopen(self):
        changes=[dict(action='create',object=shape(str(i))) for i in range(600)]
        begin=time.perf_counter();status,result=self.op(type='batch',changes=changes);elapsed=time.perf_counter()-begin
        self.assertEqual(status,200);self.assertEqual(len(result['state']['objects']),600)
        self.assertNotIn('_redo',result['state'])
        status,result=self.op(type='undo');self.assertEqual(status,200);self.assertEqual(result['state']['objects'],{})
        status,result=self.op(type='redo');self.assertEqual(status,200);self.assertEqual(len(result['state']['objects']),600)
        reopened=server.Store(self.path)
        self.assertEqual(reopened.state['objects']['0']['group'],'lane_1')
        print(f'600_object_http_batch_seconds={elapsed:.4f}')

    def test_snapshot_with_shape_and_styled_edge_remains_editable(self):
        objects={'a':shape('a'),'b':shape('b'),'e':dict(id='e',type='edge',text='Дальше',route='elbow',arrow='end',stroke='#111111',strokeWidth=3,**{'from':'a','to':'b'})}
        status,result=self.op(type='replace',revision=1,board=dict(title='Импорт',objects=objects))
        self.assertEqual(status,200)
        status,result=self.op(type='batch',changes=[dict(action='update',id='a',version=result['state']['objects']['a']['version'],patch={'x':300.25})])
        self.assertEqual(status,200);self.assertEqual(result['state']['objects']['a']['x'],300.25)

    def test_duplicate_json_and_invalid_shape_are_400_without_mutation(self):
        status,_=self.post(b'{"actor":"test","opId":"dup","type":"undo","type":"redo"}')
        self.assertEqual(status,400)
        for field,value in (('shape','<svg>'),('locked',1),('group',[]),('stroke','javascript:alert(1)')):
            obj=shape('bad');obj[field]=value
            status,_=self.op(type='batch',changes=[dict(action='create',object=obj)])
            self.assertEqual(status,400)
        self.assertEqual(self.http.store.state['revision'],1)

    def test_static_whitelist_covers_coordinated_modules(self):
        for path in ('/shapes.js','/shapes.css','/tabler.json','/presets.json','/studio.js','/studio.css','/Tabler.LICENSE.txt'):
            self.assertIn(path,server.STATIC)
        self.assertNotIn('/engine.py',server.STATIC)

if __name__=='__main__':unittest.main()
