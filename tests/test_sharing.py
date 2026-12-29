"""Access checks against an isolated loopback server and temporary board files."""
import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest
import uuid
from server import Server, Store
from mcp_server import Board, BoardError


class SharingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.server = Server(0, Store(Path(self.tmp.name)/'state.json'))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = self.server.origin

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join()
        self.tmp.cleanup()

    def call(self, path, body=None, token=None, extra=None):
        conn=http.client.HTTPConnection('127.0.0.1',self.server.server_port)
        headers={'Origin':self.origin}
        if token: headers['Authorization']='Bearer '+token
        if body is not None: headers['Content-Type']='application/json'
        headers.update(extra or {})
        try:
            conn.request('POST' if body is not None else 'GET',path,
                         None if body is None else json.dumps(body),headers)
            r=conn.getresponse();data=r.read()
            return r.status,json.loads(data) if data else {},dict(r.getheaders())
        finally: conn.close()

    def test_scoped_roles_revocation_and_mcp(self):
        # Legacy local mode remains usable until explicit opt-in.
        self.assertEqual(self.call('/api/state')[0],200)
        status, data, headers=self.call('/api/sharing',{'action':'enable'})
        self.assertEqual(status,200);owner=data['credential']
        self.assertIn('HttpOnly',headers['Set-Cookie'])
        self.assertEqual(self.call('/api/state')[0],403)
        self.assertNotIn('state',self.call('/api/op',{'bad':1})[1])
        created=self.call('/api/boards',{'actor':'owner','opId':uuid.uuid4().hex,'title':'Private B'},owner)[1]
        other=created['id']
        tokens={}
        for role in ['viewer','commenter','editor']:
            status,invite,_=self.call('/api/sharing',{'action':'invite','role':role},owner)
            self.assertEqual(status,200);tokens[role]=invite
            t=invite['token']
            self.assertEqual(self.call('/api/state',token=t)[0],200)
            for path in ['/api/state?board='+other,'/api/sharing?board='+other,'/api/boards']:
                self.assertEqual(self.call(path,token=t)[0],403)
            self.assertEqual(self.call('/api/presence?board='+other,{'actor':'x','name':'x','color':'#ffffff'},t)[0],403)
            self.assertEqual(self.call('/api/sharing',{'action':'invite','role':'editor'},t)[0],403)
            self.assertEqual(self.call('/?invite='+t)[0],303)
        viewer=tokens['viewer']['token'];commenter=tokens['commenter']['token'];editor=tokens['editor']['token']
        op=lambda **kw:dict(actor='owner',opId=uuid.uuid4().hex,**kw)
        revision=self.call('/api/state',token=editor)[1]['state']['revision']
        for typ in ['undo','redo','replace','rename','startVote','timer']:
            self.assertEqual(self.call('/api/op',op(type=typ,revision=revision),viewer,{'X-Actor':'owner'})[0],403)
            self.assertEqual(self.call('/api/op',op(type=typ,revision=revision),commenter)[0],403)
        change={'action':'create','object':{'id':'comment1','type':'shape','shape':'comment','x':0,'y':0,'w':48,'h':44,'text':'','thread':[],'resolved':False,'anchor':'','fill':'#fff0c8','stroke':'#9b731e'}}
        status,result,_=self.call('/api/op',op(type='batch',changes=[change]),commenter)
        self.assertEqual(status,200,result)
        obj=result['state']['objects']['comment1']
        self.assertEqual(self.call('/api/op',op(type='comment',id='comment1',version=obj['version'],action='reply',author='A',text='Hello'),commenter)[0],200)
        self.assertEqual(self.call('/api/op',op(type='batch',changes=[dict(change,action='delete',id='comment1')]),commenter)[0],403)
        self.assertEqual(self.call('/api/op',op(type='rename',revision=self.call('/api/state',token=editor)[1]['state']['revision'],title='Edited'),editor)[0],200)
        mcp=Board(self.origin,credential=viewer)
        self.assertEqual(mcp.state()['title'],'Edited')
        with self.assertRaises(BoardError) as err:mcp.write({'type':'undo'})
        self.assertEqual(err.exception.status,403)
        with self.assertRaises(BoardError):mcp.list_boards()
        with self.assertRaises(BoardError):mcp.select_board(other)
        self.assertEqual(self.call('/api/sharing',{'action':'revoke','id':tokens['viewer']['id']},owner)[0],200)
        self.assertEqual(self.call('/api/state',token=viewer)[0],403)
        self.assertEqual(self.call('/?invite='+viewer)[0],403)
        # Persistent access metadata survives recreation without touching boards.
        self.server._sharing=None
        self.assertEqual(self.call('/api/state',token=viewer)[0],403)
        self.assertEqual(self.call('/api/state',token=owner)[0],200)

    def test_presentation_presence_is_role_checked(self):
        owner=self.call('/api/sharing',{'action':'enable'})[1]['credential']
        presentation={'active':True,'frameId':'','sequence':1}
        payload={'actor':'spoof','name':'Guest','color':'#ffffff','x':None,'y':None,'presentation':presentation}
        for role in ['viewer','commenter','editor']:
            guest=self.call('/api/sharing',{'action':'invite','role':role},owner)[1]['token']
            status,result,_=self.call('/api/presence',payload,guest)
            self.assertEqual(status,200 if role=='editor' else 403)
            if role=='editor':
                self.assertEqual(result['peers'][0]['presentation'],presentation)
                self.assertNotEqual(result['peers'][0]['actor'],'spoof')


class RecoveryTests(unittest.TestCase):
    def test_offline_owner_rotation_preserves_guests(self):
        from sharing import Sharing, recover_owner, AccessError
        from server import atomic_write
        with tempfile.TemporaryDirectory() as td:
            sharing=Sharing(Path(td)/'sharing.json',atomic_write)
            result,_=sharing.manage('','default',{'action':'enable'});old=result['credential']
            guest=sharing.manage(old,'default',{'action':'invite','role':'viewer'})[0]['token']
            new=recover_owner(td)
            reopened=Sharing(Path(td)/'sharing.json',atomic_write)
            self.assertEqual(reopened.identity(new)['role'],'owner')
            self.assertEqual(reopened.identity(guest,'default')['role'],'viewer')
            with self.assertRaises(AccessError):reopened.identity(old)

if __name__=='__main__':unittest.main()
