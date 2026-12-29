"""Editable geometry, guarded redo and durable history on disposable boards."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine as e
import server

def empty():
    return dict(revision=1,title='Тест',objects={},voting=dict(phase='idle',limit=3,round=0,votes={}),timer=e.fresh_timer(),_history={},_seen={})

def shape(key='a',kind='rect',**fields):
    obj=dict(id=key,type='shape',shape=kind,x=0.,y=-2.5,w=150.5,h=60.,text='План')
    if kind in ('polygon','polyline','line','arrow'):obj['points']=[[0,0],[1,.5],[.5,1]]
    if kind=='pie':obj.update(startAngle=0,endAngle=270)
    obj.update(fields)
    return obj

class Engine2Tests(unittest.TestCase):
    def setUp(self):self.state=empty();self.sequence=0
    def op(self,actor='a',**kwargs):
        self.sequence+=1
        self.state=e.apply_operation(self.state,dict(actor=actor,opId=str(self.sequence),**kwargs))
        return self.state
    def batch(self,*changes,actor='a'):return self.op(actor,type='batch',changes=list(changes))
    def create(self,obj,actor='a'):return self.batch(dict(action='create',object=obj),actor=actor)
    def update(self,key,patch,actor='a'):return self.batch(dict(action='update',id=key,version=self.state['objects'][key]['version'],patch=patch),actor=actor)
    def delete(self,key,actor='a'):return self.batch(dict(action='delete',id=key,version=self.state['objects'][key]['version']),actor=actor)
    def reject(self,callback):
        old=copy.deepcopy(self.state)
        with self.assertRaises(e.OperationError):callback()
        self.assertEqual(self.state,old)

    def test_editable_shape_dictionary_and_styles(self):
        names='rect round ellipse diamond triangle hexagon parallelogram document cylinder cloud star heart pill frame label line arrow polygon polyline pie icon-arrow-right custom_new-shape'.split()
        for i,name in enumerate(names):
            self.create(shape(str(i),name,fill='none',stroke='#5144cd',ink='#191927',strokeWidth=0,fontSize=16.5,align='center',rotation=-360,dash=True,group='lane_1',z=-100000))
        self.assertEqual(len(self.state['objects']),len(names))
        e.validate_state(self.state)

    def test_malformed_shape_is_atomic_and_never_raises_typeerror(self):
        bad=[{'shape':'<path d="x">'},{'shape':'icon-X'},{'shape':'a'*82},{'shape':[]},{'color':[]},{'fill':[]},{'stroke':'url(x)'},{'ink':'none'},{'strokeWidth':True},{'strokeWidth':21},{'fontSize':7},{'align':[]},{'rotation':361},{'z':True},{'z':100001},{'group':{}},{'locked':1},{'dash':0},{'x':float('nan')},{'w':1.99},{'h':10001},{'startAngle':float('inf')}]
        for patch in bad:
            with self.subTest(patch=patch):self.reject(lambda:self.create(shape(**patch)))
        for field in ('shape','text','w','x'):
            obj=shape();del obj[field]
            self.reject(lambda:self.create(obj))

    def test_points_limits_and_pie_angles(self):
        self.create(shape('max','polygon',points=[[0,1]]*1024))
        for points in ([],[[0,0]],[[0,0]]*1025,[[0,0],[1,1,1]],[[0,0],[True,1]],[[0,0],[1.01,0]],[[0,0],['0',1]]):
            self.reject(lambda:self.create(shape('bad','line',points=points)))
        obj=shape('bad','arrow');del obj['points'];self.reject(lambda:self.create(obj))
        obj=shape('bad','pie');del obj['endAngle'];self.reject(lambda:self.create(obj))
        self.create(shape('pie','pie',startAngle=-90,endAngle=360))

    def test_edge_styles_survive_update_undo_redo_and_history_validation(self):
        self.batch(*[dict(action='create',object=shape(k)) for k in ('a','b','c')])
        edge=dict(id='link',type='edge',**{'from':'a','to':'b'},text='Этап',stroke='#123456',ink='#abcdef',strokeWidth=2,dash=True,arrow='both',route='elbow',group='lane',z=5)
        self.create(edge)
        self.update('link',{'to':'c','route':'curve','text':'Следом'})
        self.op(type='undo');self.assertEqual(self.state['objects']['link']['to'],'b')
        self.op(type='redo');self.assertEqual(self.state['objects']['link']['to'],'c')
        self.assertEqual(self.state['objects']['link']['arrow'],'both')
        self.assertNotIn('_redo',e.public_state(self.state));e.validate_state(self.state)

    def test_locked_creation_undo_redo_and_explicit_unlock(self):
        self.create(shape(locked=True))
        self.op(type='undo');self.assertNotIn('a',self.state['objects'])
        self.op(type='redo');self.assertTrue(self.state['objects']['a']['locked'])
        self.reject(lambda:self.update('a',{'x':1}))
        self.reject(lambda:self.update('a',{'locked':False,'x':1}))
        self.reject(lambda:self.delete('a'))
        self.update('a',{'locked':False});self.update('a',{'x':3})
        self.assertEqual(self.state['objects']['a']['x'],3)

    def test_locked_cascade_requires_explicit_unlock(self):
        self.batch(dict(action='create',object=shape('a')),dict(action='create',object=shape('b')),dict(action='create',object=dict(id='e',type='edge',locked=True,**{'from':'a','to':'b'})))
        self.reject(lambda:self.delete('a'))
        self.update('e',{'locked':False});self.delete('a')
        self.assertNotIn('e',self.state['objects'])
        self.op(type='undo');self.assertIn('e',self.state['objects'])
        self.op(type='redo');self.assertNotIn('e',self.state['objects'])

    def test_duplicate_group_is_one_editable_transaction(self):
        self.batch(dict(action='create',object=shape('a',group='g')),dict(action='create',object=shape('b',group='g')),dict(action='create',object=dict(id='e',type='edge',group='g',**{'from':'a','to':'b'})))
        clones=[]
        for obj in list(self.state['objects'].values()):
            obj=copy.deepcopy(obj);obj.pop('version');obj['id']+='2';obj['group']='g2'
            if obj['type']=='edge':obj['from']+='2';obj['to']+='2'
            else:obj['x']+=200;obj['z']=7
            clones.append(dict(action='create',object=obj))
        self.batch(*clones);self.op(type='undo');self.assertEqual(len(self.state['objects']),3)
        self.op(type='redo');self.assertEqual(len(self.state['objects']),6)
        self.assertEqual(self.state['objects']['e2']['from'],'a2')

    def test_sequential_undo_redo_many_objects_preserves_guards(self):
        self.create(shape('a'),'seed');self.create(shape('b'),'seed')
        for key,x in (('a',10),('b',20),('a',30),('b',40)):self.update(key,{'x':x})
        for _ in range(4):self.op(type='undo')
        self.assertEqual([self.state['objects'][k]['x'] for k in ('a','b')],[0,0])
        for _ in range(4):self.op(type='redo')
        self.assertEqual([self.state['objects'][k]['x'] for k in ('a','b')],[30,40])
        for _ in range(4):self.op(type='undo')

    def test_foreign_change_blocks_redo_but_unrelated_change_does_not(self):
        self.create(shape('a'),'seed');self.create(shape('b'),'seed')
        self.update('a',{'x':10});self.op(type='undo');self.update('b',{'x':20},'b');self.op(type='redo')
        self.op(type='undo');self.update('a',{'x':99},'b');self.reject(lambda:self.op(type='redo'))

    def test_new_own_batch_discards_only_own_redo(self):
        self.create(shape('a'),'seed');self.create(shape('b'),'seed')
        self.update('a',{'x':10});self.op(type='undo')
        self.update('b',{'x':20},'b');self.op('b',type='undo')
        self.create(shape('c'));self.reject(lambda:self.op(type='redo'))
        self.op('b',type='redo');self.assertEqual(self.state['objects']['b']['x'],20)

    def test_redo_op_id_is_idempotent_and_endpoint_aba_is_blocked(self):
        self.create(shape('a'),'seed');self.create(shape('b'),'seed')
        self.create(dict(id='e',type='edge',**{'from':'a','to':'b'}));self.op(type='undo')
        command=dict(actor='a',opId='same-redo',type='redo')
        self.state=e.apply_operation(self.state,command)
        self.assertEqual(e.apply_operation(self.state,command),self.state)
        self.op(type='undo');self.delete('b','b');self.create(shape('b'),'b')
        self.reject(lambda:self.op(type='redo'))

    def test_closed_votes_delete_undo_redo_roundtrip(self):
        obj=shape();obj.update(type='sticky',color='yellow');obj.pop('shape')
        self.create(obj);self.op(type='startVote',round=0,limit=3);self.op('b',type='vote',round=1,id='a');self.op(type='endVote',round=1)
        self.delete('a');self.op(type='undo');self.assertEqual(self.state['voting']['votes']['b'],['a'])
        self.op(type='redo');self.assertNotIn('a',self.state['objects']);self.op(type='undo')
        self.assertEqual(self.state['voting']['votes']['b'],['a'])

    def test_large_batch_and_atomic_object_limit(self):
        self.batch(*[dict(action='create',object=shape(str(i))) for i in range(1000)])
        self.assertEqual(len(self.state['objects']),1000)
        self.op(type='undo');self.op(type='redo')
        self.reject(lambda:self.batch(*[dict(action='create',object=shape('extra'+str(i))) for i in range(1001)]))

    def test_corrupt_redo_snapshot_rejected_before_operation(self):
        self.create(shape());self.op(type='undo')
        broken=copy.deepcopy(self.state);broken['_redo']['a'][0]['before']['a']['strokeWidth']=float('nan')
        with self.assertRaises(e.OperationError):e.validate_state(broken)

    def test_store_restart_preserves_redo_without_touching_live_data(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'state.json';path.write_bytes(server.pack(empty()))
            store=server.Store(path)
            store.apply(dict(actor='a',opId='one',type='batch',changes=[dict(action='create',object=shape(locked=True))]))
            store.apply(dict(actor='a',opId='two',type='undo'))
            reopened=server.Store(path);self.assertEqual(reopened.state['_redo']['a'][-1]['before']['a']['shape'],'rect')
            reopened.apply(dict(actor='a',opId='three',type='redo'))
            self.assertTrue(server.Store(path).state['objects']['a']['locked'])

if __name__=='__main__':unittest.main()
