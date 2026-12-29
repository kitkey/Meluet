"""Atomic structural table patches; original row order survives view sorting/filtering."""
import json

def table_patch(obj,action,row=None,column=None,value=None,values=None):
    rows=json.loads(obj['text']);cols=max(map(len,rows));rows=[r+['']*(cols-len(r)) for r in rows]
    def index(v,limit,insert=False):
        if type(v) is not int or not 0<=v<limit+int(insert):raise ValueError('Table index is outside the data')
        return v
    patch={}
    if action=='set_cell':
        r=index(row,len(rows));c=index(column,cols)
        if not isinstance(value,str) or len(value)>500:raise ValueError('Cell must contain at most 500 characters')
        rows[r][c]=value
        if c==obj.get('tableGroup',0):patch['tableGroups']=list(dict.fromkeys(obj.get('tableGroups',[])+[row[c] for row in json.loads(obj['text'])[1:]]+[value]))
    elif action=='add_row':
        r=len(rows) if row is None else index(row,len(rows),True)
        if len(rows)>=300:raise ValueError('Table limit is 300 rows including header')
        data=['']*cols if values is None else values
        if not isinstance(data,list) or len(data)!=cols or any(not isinstance(v,str) or len(v)>500 for v in data):raise ValueError('Row needs one string per column')
        rows.insert(r,data)
    elif action=='delete_row':
        if len(rows)<=1:raise ValueError('Keep at least one table row')
        rows.pop(index(row,len(rows)))
    elif action=='add_column':
        c=cols if column is None else index(column,cols,True)
        if cols>=20:raise ValueError('Table limit is 20 columns')
        data=['']*len(rows) if values is None else values
        if not isinstance(data,list) or len(data)!=len(rows) or any(not isinstance(v,str) or len(v)>500 for v in data):raise ValueError('Column needs one string per row')
        for r,v in zip(rows,data):r.insert(c,v)
        sort=obj.get('tableSort')
        if sort and sort['column']>=c:patch['tableSort']={**sort,'column':sort['column']+1}
        if obj.get('tableGroup',0)>=c:patch['tableGroup']=obj.get('tableGroup',0)+1
    elif action=='delete_column':
        if cols<=1:raise ValueError('Keep at least one table column')
        c=index(column,cols)
        for r in rows:r.pop(c)
        sort=obj.get('tableSort')
        if sort:patch['tableSort']={**sort,'column':-1 if sort['column']==c else sort['column']-int(sort['column']>c)}
        group=obj.get('tableGroup',0);patch['tableGroup']=0 if group==c else group-int(group>c)
        if group==c:patch['tableGroups']=[]
    else:raise ValueError('Unknown table action')
    config=obj.get('tableTimeline')
    if config and action in ('add_column','delete_column'):
        if action=='delete_column' and c in config.values():patch.update(tableTimeline=None,tableView='grid')
        else:patch['tableTimeline']={k:v+(1 if action=='add_column' else -1) if v>=c else v for k,v in config.items()}
    if obj.get('tableFields') is not None and action in ('add_column','delete_column'):
        fields=[dict(f) for f in obj['tableFields']]
        if action=='add_column':fields.insert(c,{'type':'text'})
        else:fields.pop(c)
        patch['tableFields']=fields
    where=obj.get('tableWhere')
    if where and action in ('add_column','delete_column'):
        patch['tableWhere']=None if action=='delete_column' and where['column']==c else dict(where,column=where['column']+(1 if action=='add_column' else -1) if where['column']>=c else where['column'])
    patch['text']=json.dumps(rows,ensure_ascii=False,separators=(',',':'))
    return patch
