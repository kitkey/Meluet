"""Create a SEPARATE local board from editable JSON; never replace the default.

python -X utf8 create_board.py demo.json --title "Демонстрация"
Requires a running HTTP server. Prints id and a direct browser link only.
"""
import argparse,json,uuid
from pathlib import Path
from mcp_server import Board

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('file',nargs='?',type=Path);p.add_argument('--url',default='http://127.0.0.1:18776');p.add_argument('--title',required=True);p.add_argument('--source');p.add_argument('--op-id');args=p.parse_args()
 if args.file and args.source:p.error('Use a JSON file or --source, not both')
 payload={'actor':'local_create_board','opId':args.op_id or uuid.uuid4().hex,'title':args.title}
 if args.file:
  data=json.loads(args.file.read_text(encoding='utf-8-sig'));payload['board']=data['board'] if data.get('format')=='sbor-board' else data
 if args.source:payload['sourceId']=args.source
 client=Board(args.url);result=client.request('POST','/api/boards',payload)
 print(json.dumps({'id':result['id'],'url':args.url.rstrip('/')+'/?board='+result['id'],'title':result['state']['title'],'objects':len(result['state']['objects'])},ensure_ascii=False))

if __name__=='__main__':main()
