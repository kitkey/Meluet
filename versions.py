"""Owner-only named checkpoints, never restored over an existing board."""
import copy,hashlib,json,re,threading,time

class Versions:
 def __init__(self,catalog,write):
  self.catalog=catalog;self.write=write;self.root=catalog.default.path.parent/'versions';self.lock=catalog.lock
 def directory(self,board):
  self.catalog.get(board)
  return self.root/board
 def read(self,board,id):
  if not isinstance(id,str) or not re.fullmatch('[a-f0-9]{32}',id):raise ValueError('Некорректный номер снимка.')
  value=json.loads((self.directory(board)/(id+'.json')).read_text('utf8'))
  if not isinstance(value,dict) or not isinstance(value.get('sha256'),str) or not re.fullmatch('[a-f0-9]{64}',value['sha256']):raise ValueError('Некорректный формат снимка.')
  if value.get('id')!=id or not isinstance(value.get('name'),str) or not value['name'].strip() or len(value['name'])>160 or type(value.get('createdAt')) is not int or value['createdAt']<0 or type(value.get('revision')) is not int or value['revision']<0 or not isinstance(value.get('board'),dict):raise ValueError('Повреждены поля снимка.')
  digest=value.pop('sha256')
  if hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()!=digest:raise ValueError('Снимок повреждён.')
  return value
 def listing(self,board):
  with self.lock:
   path=self.directory(board);items=[]
   if path.exists():
    for p in path.glob('*.json'):
     try:
      v=self.read(board,p.stem);items.append({k:v[k] for k in ('id','name','createdAt','revision')})
     except (ValueError,KeyError,OSError):items.append({'id':p.stem,'name':'Damaged snapshot','createdAt':0,'revision':0,'damaged':True})
   return {'versions':sorted(items,key=lambda v:(v['createdAt'],v['id']),reverse=True)}
 def execute(self,board,payload):
  import engine
  if set(payload)-{'action','name','revision','actor','opId','id','title'}:raise ValueError('Неизвестное поле снимка.')
  action=payload.get('action')
  if action not in ('save','restore'):raise ValueError('Выберите save или restore.')
  if not engine.identifier(payload.get('actor')) or not engine.identifier(payload.get('opId')):raise ValueError('Нужны actor и opId.')
  with self.lock:
   if action=='restore':
    value=self.read(board,payload.get('id'));title=payload.get('title',value['name'])
    return self.catalog.create({'actor':payload['actor'],'opId':payload['opId'],'title':title,'board':copy.deepcopy(value['board'])})
   name=payload.get('name')
   if not engine.title_valid(name):raise ValueError('Название снимка: 1–160 символов.')
   id=hashlib.sha256((payload['actor']+':'+payload['opId']).encode()).hexdigest()[:32];path=self.directory(board)/(id+'.json')
   if path.exists():
    old=self.read(board,id)
    if old['name']!=name or old['revision']!=payload.get('revision'):raise ValueError('opId уже использован для другого снимка.')
    return {k:old[k] for k in ('id','name','createdAt','revision')}
   state=self.catalog.get(board).get()['state'];engine.cas(state['revision'],payload.get('revision'),'Доска изменилась. Обновите версию перед сохранением.')
   if len(self.listing(board)['versions'])>=100:raise ValueError('На доске допускается до 100 именованных снимков.')
   # Whitelist only editable board data. No histories, receipts, tokens or presence.
   value={'id':id,'name':name,'revision':state['revision'],'createdAt':int(time.time()*1000),'board':{k:copy.deepcopy(state[k]) for k in ('title','objects','voting')}}
   value['sha256']=hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest();self.write(path,json.dumps(value,ensure_ascii=False).encode())
   return {k:value[k] for k in ('id','name','createdAt','revision')}
