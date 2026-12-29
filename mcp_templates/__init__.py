"""Editable, deterministic board layouts. Pure stdlib; no network or disk writes."""
from __future__ import annotations
from collections import defaultdict, deque
from datetime import date
import math
import re
import textwrap
from language import tr

PALETTE = ['#6250cf', '#168b88', '#df9246', '#c86188', '#477fba', '#8e9b46']
INK = '#252431'
MUTED = '#676477'


def finite(value, name='number'):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f'{name}: expected finite number')
    return float(value)


def label(value, limit=500):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError('Expected non-empty text of at most %s characters' % limit)
    return value


def bounds(objects):
    nodes = [o for o in objects if o['type'] not in ('edge', 'layer')]
    if not nodes:
        return [0, 0, 0, 0]
    boxes=[]
    for o in nodes:
        angle=math.radians(o.get('rotation',0));c=abs(math.cos(angle));s=abs(math.sin(angle))
        hw=(o['w']*c+o['h']*s)/2;hh=(o['w']*s+o['h']*c)/2
        cx=o['x']+o['w']/2;cy=o['y']+o['h']/2
        boxes.append([cx-hw,cy-hh,cx+hw,cy+hh])
    return [min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes)]


class Drawing:
    def __init__(self, prefix, title):
        if not isinstance(prefix, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,60}', prefix):
            raise ValueError('prefix must be a short board identifier')
        self.prefix = prefix
        self.title = label(title, 160)
        self.objects = []
        self.notes = []
        self.references = {}

    def shape(self, shape, x, y, w, h, text='', **style):
        obj = dict(id=f'{self.prefix}_{len(self.objects)}', type='shape', shape=shape,
                   x=float(x), y=float(y), w=max(2., float(w)), h=max(2., float(h)),
                   text=text, fill='#ffffff', stroke='#ddd9e8', ink=INK,
                   fontSize=16, strokeWidth=1, group=self.prefix, locked=False,
                   z=1)
        obj.update(style)
        self.objects.append(obj)
        return obj['id']

    @staticmethod
    def text_layout(w, text, size=16):
        # Match the SVG renderer's 12px padding on each side. The conservative
        # width leaves room for wide glyphs; explicit newlines survive editing.
        columns=max(1, int((w-24) / (size * .72)))
        lines=[]
        for line in str(text).split('\n'):
            lines.extend(textwrap.wrap(line, columns, break_long_words=True) or [''])
        return '\n'.join(lines), max(24, len(lines)*size*1.45+24)

    def text(self, x, y, w, text, size=16, **style):
        wrapped, height=self.text_layout(w,text,size)
        return self.shape('label', x, y, w, height, wrapped,
                          fill='none', stroke='none', fontSize=size,
                          align='left', **style)

    def edge(self, a, b, text='', **style):
        if a == b:
            self.notes.append(f'Self-loop {a} omitted: board schema forbids it.')
            return None
        obj=dict(id=f'{self.prefix}_{len(self.objects)}',type='edge',
                 **{'from':a,'to':b}, text=text, stroke='#aaa4bb', ink=MUTED,
                 strokeWidth=2, arrow='end', route='elbow', group=self.prefix,z=0)
        obj.update(style)
        self.objects.append(obj)
        return obj['id']

    def finish(self):
        x0,y0,x1,y1=bounds(self.objects)
        routed=[x0,y0,x1,y1]
        by_id={o['id']:o for o in self.objects}
        for edge in self.objects:
            if edge['type']!='edge' or edge.get('route')!='curve' or 'curveOffset' not in edge:continue
            a=by_id[edge['from']];b=by_id[edge['to']]
            ax=a['x']+a['w']/2;ay=a['y']+a['h']/2
            bx=b['x']+b['w']/2;by=b['y']+b['h']/2
            length=math.hypot(bx-ax,by-ay) or 1
            ox=-(by-ay)/length*edge['curveOffset']
            oy=(bx-ax)/length*edge['curveOffset']
            routed=[min(routed[0],ax+ox,bx+ox),min(routed[1],ay+oy,by+oy),
                    max(routed[2],ax+ox,bx+ox),max(routed[3],ay+oy,by+oy)]
        x0,y0,x1,y1=routed
        # Header is a label, frame explicitly represents intentional containment.
        self.text(x0,y0-82,max(600,x1-x0),self.title,28,ink=INK)
        heading=self.objects[-1]
        heading['y']=min(heading['y'],y0-heading['h']-30)
        box=bounds(self.objects)
        x0,y0,x1,y1=min(box[0],routed[0]),min(box[1],routed[1]),max(box[2],routed[2]),max(box[3],routed[3])
        frame_x,frame_y,frame_w,frame_h=x0-32,y0-24,x1-x0+64,y1-y0+56
        if getattr(self,'frame_outline_fit',False):
            # The shared frame SVG draws at1%..99%. Explicit folded mode must
            # fit content inside that visible outline, not only its raw box.
            frame_w=(x1-x0+32)/.98;frame_h=(y1-y0+32)/.98
            frame_x=x0-(frame_w-(x1-x0))/2;frame_y=y0-(frame_h-(y1-y0))/2
        self.shape('frame',frame_x,frame_y,frame_w,frame_h,'',
                   fill='#faf9fd',stroke='#dedbe8',z=-10,frameFit=True)
        frame_id=self.objects[-1]['id']
        for obj in self.objects[:-1]:
            if not obj.get('frame'):obj['frame']=frame_id
        return {'objects':self.objects,'bounds':bounds(self.objects),'notes':self.notes,
                'references':self.references}


def _graph(spec, d):
    nodes=spec.get('nodes',[]);edges=spec.get('edges',[])
    if not isinstance(nodes,list) or not 1<=len(nodes)<=150:
        raise ValueError('nodes must contain 1..150 entries')
    ids=[];by={}
    for row in nodes:
        if not isinstance(row,dict):raise ValueError('node must be an object')
        key=label(row.get('id'),100)
        if key in by:raise ValueError('Duplicate node id')
        label(row.get('label',key))
        ids.append(key);by[key]=row
    if not isinstance(edges,list) or len(edges)>350:raise ValueError('At most 350 edges')
    adj={key:[] for key in ids};pairs=[];edge_ports=[]
    for e in edges:
        if not isinstance(e,dict) or e.get('from') not in by or e.get('to') not in by:
            raise ValueError('Each edge needs known from/to ids')
        if 'label' in e:label(e['label'])
        from board_schema import box_port
        ports={}
        for field in ('fromPort','toPort'):
            if field in e:
                if not box_port(e[field]):raise ValueError('Invalid graph box port')
                ports[field]=dict(e[field]) if e[field] is not None else None
        edge_ports.append(ports)
        a,b=e['from'],e['to'];adj[a].append(b);pairs.append((a,b,e.get('label','')))
    layout=spec.get('layout')
    if layout not in (None,'default','folded-chain'):
        raise ValueError('Unknown graph layout')
    fold_order=None
    if layout=='folded-chain':
        incoming={key:0 for key in ids};outgoing={key:[] for key in ids}
        for a,b,_ in pairs:
            incoming[b]+=1;outgoing[a].append(b)
        starts=[key for key in ids if incoming[key]==0]
        if len(pairs)!=len(ids)-1 or len(starts)!=1 or any(incoming[key]>1 or len(outgoing[key])>1 for key in ids):
            raise ValueError('folded-chain requires one connected simple directed chain')
        fold_order=[];current=starts[0]
        while current not in fold_order:
            fold_order.append(current)
            if not outgoing[current]:break
            current=outgoing[current][0]
        if len(fold_order)!=len(ids) or outgoing[fold_order[-1]]:
            raise ValueError('folded-chain requires one connected acyclic chain')
        if 'columns' in spec and (type(spec['columns']) is not int or not 2<=spec['columns']<=24):
            raise ValueError('folded-chain columns must be an integer in 2..24')
    # Tarjan: cycles form strongly connected components; longest DAG rank follows.
    index={};low={};stack=[];active=set();components=[]
    def visit(a):
        index[a]=low[a]=len(index);stack.append(a);active.add(a)
        for b in adj[a]:
            if b not in index:visit(b);low[a]=min(low[a],low[b])
            elif b in active:low[a]=min(low[a],index[b])
        if low[a]==index[a]:
            group=[]
            while True:
                b=stack.pop();active.remove(b);group.append(b)
                if b==a:break
            components.append(sorted(group,key=ids.index))
    for a in ids:
        if a not in index:visit(a)
    component={a:i for i,g in enumerate(components) for a in g}
    dag={i:set() for i in range(len(components))};indeg={i:0 for i in dag};rank={i:0 for i in dag}
    for a,b,_ in pairs:
        i,j=component[a],component[b]
        if i!=j and j not in dag[i]:dag[i].add(j);indeg[j]+=1
    queue=deque(sorted(i for i in dag if indeg[i]==0))
    while queue:
        i=queue.popleft()
        for j in sorted(dag[i]):
            rank[j]=max(rank[j],rank[i]+1);indeg[j]-=1
            if indeg[j]==0:queue.append(j)
    layers=defaultdict(list)
    for a in ids:layers[rank[component[a]]].append(a)
    from .text_fit import silhouette_layout
    node_width=max(384 if by[a].get('shape')=='diamond' else 336 if by[a].get('shape')=='ellipse' else 244 for a in ids)
    column_step=node_width+max(176,min(520,max((len(text)*8+12 for _,_,text in pairs),default=0))+64)
    placed={}
    for col,group in sorted(layers.items()):
        y=0
        for a in group:
            row=by[a];text=row.get('label',a);shape=row.get('shape','round')
            width,h,wrapped=silhouette_layout(text,shape)
            if shape not in ('rect','round','ellipse','diamond','hexagon','document','cylinder','cloud','pill'):
                raise ValueError('Unsupported graph node shape')
            cycle=len(components[component[a]])>1
            placed[a]=d.shape(shape,col*column_step,y,width,h,wrapped,
                              fill='#f0edfc' if not cycle else '#fff1df',
                              stroke=PALETTE[col%len(PALETTE)],strokeWidth=2)
            y+=h+112
    if fold_order is not None:
        # Allocation and palette stay in historical DAG order. Fold only the
        # already allocated node coordinates, preserving every ID/reference.
        objects={o['id']:o for o in d.objects}
        widest=max(objects[placed[key]]['w'] for key in fold_order)
        max_columns=min(24,int((10000*.98-32-widest)//column_step)+1)
        columns=spec.get('columns',max_columns)
        if min(len(fold_order),columns)>max_columns:
            raise ValueError('folded-chain columns exceed the 10000px frame width budget')
        d.frame_outline_fit=True
        y=0
        for start in range(0,len(fold_order),columns):
            row=fold_order[start:start+columns]
            for col,key in enumerate(row):
                slot=columns-1-col if (start//columns)%2 else col
                objects[placed[key]].update(x=slot*column_step,y=y)
            y+=max(objects[placed[key]]['h'] for key in row)+112
    d.references['nodes']=dict(placed)
    parallel=defaultdict(list)
    for i,(a,b,text) in enumerate(pairs):
        parallel[tuple(sorted((a,b)))].append(i)
    offsets={}
    for group in parallel.values():
        if len(group)>40:raise ValueError('At most 40 parallel links per node pair')
        if len(group)>1:
            for lane,i in enumerate(group):
                a,b,_=pairs[i]
                # Canonical direction keeps reverse edges in distinct lanes too.
                offsets[i]=(lane-(len(group)-1)/2)*96*(1 if a<b else -1)
    for i,(a,b,text) in enumerate(pairs):
        cyc=component[a]==component[b]
        style={}
        if i in offsets:style['curveOffset']=offsets[i]
        style.update(edge_ports[i])
        d.edge(placed[a],placed[b],text,dash=cyc,
               route='avoid',
               stroke='#c27a2a' if cyc else '#aaa4bb',**style)
    cycles=[g for g in components if len(g)>1]
    if cycles:d.notes.append({'cycles':cycles,'handling':'SCC condensed DAG; cycle edges dashed; orthogonal obstacle routes resolve in canvas/export.'})


def _mindmap(spec,d):
    root=spec.get('root')
    if not isinstance(root,dict):raise ValueError('mindmap root must be {label,children:[]}')
    nodes=[];edges=[]
    def walk(row,parent=None,depth=0):
        if depth>20 or len(nodes)>=150:raise ValueError('Mindmap exceeds 150 nodes or depth 20')
        if not isinstance(row,dict):raise ValueError('Invalid mindmap node')
        key=str(len(nodes));nodes.append({'id':key,'label':label(row.get('label'))})
        if parent is not None:edges.append({'from':parent,'to':key})
        children=row.get('children',[])
        if not isinstance(children,list):raise ValueError('children must be a list')
        for child in children:walk(child,key,depth+1)
    walk(root);_graph({'nodes':nodes,'edges':edges},d)
    parents={o['to']:o['from'] for o in d.objects if o['type']=='edge'}
    for obj in d.objects:
        if obj['type']=='shape' and obj.get('shape')!='frame':
            obj['mindParent']=parents.get(obj['id'],'')
            obj['mindCollapsed']=False


def _roadmap(spec,d):
    tasks=spec.get('tasks',[])
    if not isinstance(tasks,list) or not 1<=len(tasks)<=70:raise ValueError('tasks must contain 1..70 items')
    rows=[];keys=set()
    for t in tasks:
        key=label(t.get('id'),100)
        if key in keys:raise ValueError('Duplicate task id')
        keys.add(key);start=date.fromisoformat(t['start']);end=date.fromisoformat(t['end'])
        if end<start:raise ValueError('Task end precedes start')
        rows.append((t,key,start,end))
    start=min(r[2] for r in rows);end=max(r[3] for r in rows);span=max(1,(end-start).days+1)
    x0=410;plot=1040;placed={};row_y={}
    row_heights=[]
    for t,key,a,b in rows:
        title=label(t.get('label',key))
        owner=label(t['owner']) if t.get('owner') else ''
        title_h=d.text_layout(310,title,17)[1]
        owner_h=d.text_layout(310,owner,12)[1] if owner else 0
        row_heights.append(max(112,title_h+owner_h+(32 if owner else 24)))
    d.references['tasks']={}
    for k in range(min(9,span+1)):
        day=round(k*span/max(1,min(9,span+1)-1))
        xx=x0+day/span*plot
        d.shape('line',xx,0,2,sum(row_heights)+32,points=[[0,0],[0,1]],stroke='#e6e2ed',z=0)
        from datetime import timedelta
        d.text(xx-48,-56,122,(start+timedelta(days=day)).isoformat(),12,ink=MUTED)
    for i,(t,key,a,b) in enumerate(rows):
        y=sum(row_heights[:i]);row_y[key]=y;title=label(t.get('label',key))
        refs={'title':d.text(0,y,310,title,17)}
        if t.get('owner'):
            refs['owner']=d.text(0,y+d.objects[-1]['h']+8,310,t['owner'],12,ink=MUTED)
        xx=x0+(a-start).days/span*plot;ww=max(12,((b-a).days+1)/span*plot)
        placed[key]=d.shape('round',xx,y+4,ww,40,'',fill=PALETTE[i%len(PALETTE)],stroke='none')
        refs['bar']=placed[key]
        refs['dates']=d.text(x0,y+54,min(plot,300),f'{a.isoformat()} → {b.isoformat()}',12,ink=MUTED)
        d.references['tasks'][key]=refs
    for t,key,a,b in rows:
        deps=t.get('depends_on',[])
        if not isinstance(deps,list):raise ValueError('depends_on must be an array')
        for dep in deps:
            if dep not in placed:raise ValueError('Unknown roadmap dependency')
            d.edge(placed[dep],placed[key],route='avoid',
                   fromPort={'side':'right','offset':.5},toPort={'side':'left','offset':.5})
    d.notes.append('Each task has a separate row; dates are ISO calendar days inclusive. Dependency arrows express links, not a rescheduled critical path.')


def _chart(spec,d):
    kind=spec.get('chart','line')
    if kind not in ('bar','stacked','line','scatter','area','pie'):raise ValueError('Unknown chart type')
    series=spec.get('series',[]);cats=spec.get('categories',[]);numeric_x=spec.get('x')
    if numeric_x is not None and not cats:
        if not isinstance(numeric_x,list):raise ValueError('x must be numeric array')
        cats=[str(v) for v in numeric_x]
    if not isinstance(series,list) or not 1<=len(series)<=6:raise ValueError('1..6 series required')
    if not isinstance(cats,list) or not 1<=len(cats)<=40:raise ValueError('1..40 categories required')
    cats=[label(c,120) for c in cats];n=len(cats)
    if numeric_x is not None:
        if kind not in ('line','scatter','area'):raise ValueError('numeric x is supported for line/scatter/area')
        if not isinstance(numeric_x,list) or len(numeric_x)!=n:raise ValueError('x length must equal categories')
        numeric_x=[finite(v,'x') for v in numeric_x]
        if kind!='scatter' and any(b<=a for a,b in zip(numeric_x,numeric_x[1:])):
            raise ValueError('Line/area numeric x must be strictly increasing')
    values=[]
    for s in series:
        label(s.get('name'),120)
        if not isinstance(s.get('values'),list) or len(s['values'])!=n:raise ValueError('Series lengths must equal categories')
        values.append([finite(v) for v in s['values']])
    if kind in ('stacked','pie') and any(v<0 for a in values for v in a):raise ValueError('stacked/pie require nonnegative data')
    if kind=='pie' and len(series)!=1:raise ValueError('Pie requires one series')
    width=max(760,n*92);height=380;left=96;top=20
    if kind=='pie':
        total=sum(values[0])
        if total<=0:raise ValueError('Pie total must be positive')
        angle=0;legend_y=0
        for i,v in enumerate(values[0]):
            nxt=angle+v/total*360
            if v:d.shape('pie',80,0,360,360,'',startAngle=angle,endAngle=nxt,fill=PALETTE[i%6],stroke='#ffffff',strokeWidth=2)
            d.shape('rect',510,legend_y+8,18,18,'',fill=PALETTE[i%6],stroke='none')
            text_id=d.text(548,legend_y,400,f'{cats[i]} · {v:g} ({v/total:.1%})',16)
            legend_y+=d.objects[-1]['h']+20
            angle=nxt
        if n>15:raise ValueError('Pie supports at most 15 categories')
        return
    vv=[v for a in values for v in a]
    if kind=='stacked':vv=[sum(values[j][i] for j in range(len(values))) for i in range(n)]
    lo=min(0,min(vv));hi=max(0,max(vv))
    if hi==lo:hi=lo+1
    pad=(hi-lo)*.08;hi+=pad
    if lo<0:lo-=pad
    def yy(v):return top+height-(v-lo)/(hi-lo)*height
    for i in range(6):
        v=lo+(hi-lo)*i/5;y=yy(v)
        d.shape('line',left,y,width,2,'',points=[[0,0],[1,0]],stroke='#e5e1ed',z=0)
        d.text(0,y-14,84,f'{v:.4g}',12,ink=MUTED)
    zero=yy(0)
    d.shape('line',left,zero,width,2,'',points=[[0,0],[1,0]],stroke='#8d879a',z=0)
    slot=width/n
    cat_bottom=top+height+14
    if numeric_x is None:
        def xx(i):return left+(i+.5)*slot
        for i,c in enumerate(cats):
            d.text(left+i*slot+4,top+height+14,slot-8,c,12,ink=MUTED)
            cat_bottom=max(cat_bottom,d.objects[-1]['y']+d.objects[-1]['h'])
    else:
        xmin=min(numeric_x);xmax=max(numeric_x)
        if xmax==xmin:xmin-=.5;xmax+=.5
        def xx(i):return left+(numeric_x[i]-xmin)/(xmax-xmin)*width
        for i in range(6):
            value=xmin+(xmax-xmin)*i/5
            d.text(left+i*width/5-32,top+height+14,96,f'{value:.4g}',12,ink=MUTED)
            cat_bottom=max(cat_bottom,d.objects[-1]['y']+d.objects[-1]['h'])
    d.references['series']=[]
    legend_cursor=cat_bottom+36
    for j,(s,vs) in enumerate(zip(series,values)):
        mark_start=len(d.objects)
        color=PALETTE[j%6]
        if kind in ('bar','stacked'):
            for i,v in enumerate(vs):
                base=sum(values[k][i] for k in range(j)) if kind=='stacked' else 0
                w=slot*.72/(1 if kind=='stacked' else len(series))
                x=left+i*slot+slot*.14+(0 if kind=='stacked' else j*w)
                d.shape('rect',x,min(yy(base),yy(base+v)),max(2,w-3),max(2,abs(yy(base+v)-yy(base))),
                        '',fill=color,stroke='none')
        else:
            points=[[xx(i),yy(v)] for i,v in enumerate(vs)]
            if kind in ('line','area') and len(points)>1:
                poly=points+([[points[-1][0],zero],[points[0][0],zero]] if kind=='area' else [])
                px=min(p[0] for p in poly);py=min(p[1] for p in poly)
                w=max(2,max(p[0] for p in poly)-px);h=max(2,max(p[1] for p in poly)-py)
                d.shape('polygon' if kind=='area' else 'polyline',px,py,w,h,'',
                        points=[[(x-px)/w,(y-py)/h] for x,y in poly],
                        fill='#eeebf9' if kind=='area' else 'none',stroke=color,strokeWidth=3,z=1)
            for x,y in points:d.shape('ellipse',x-4,y-4,8,8,'',fill=color,stroke='#ffffff',z=2)
        mark_ids=[o['id'] for o in d.objects[mark_start:]]
        legend_y=legend_cursor
        d.shape('rect',left,legend_y+6,18,18,'',fill=color,stroke='none')
        legend=d.text(left+30,legend_y,width-30,s['name'],15)
        legend_cursor=legend_y+d.objects[-1]['h']+24
        d.references['series'].append({'name':s['name'],'legend':legend,'marks':mark_ids})
    d.notes.append({'data':{'categories':cats,'series':series},'chart':kind,
                    'scale':[lo,hi],'x':numeric_x if numeric_x is not None else 'equally spaced categories; not a time scale'})


def build(kind,spec,prefix='mcp',title=None):
    if not isinstance(spec,dict):raise ValueError('spec must be an object')
    d=Drawing(prefix,title or spec.get('title') or {'graph':tr('Dependency graph', 'Сеть зависимостей'),'flowchart':tr('Flowchart', 'Схема процесса'),
              'mindmap':tr('Mind map', 'Карта идей'),'roadmap':tr('Roadmap', 'Дорожная карта'),'chart':tr('Data and decisions', 'Данные и решения'),'heatmap':tr('Heatmap', 'Тепловая карта'),'sequence':tr('Sequence diagram', 'Диаграмма последовательности')}.get(kind,'Meluet'))
    if kind in ('graph','flowchart'):_graph(spec,d)
    elif kind=='mindmap':_mindmap(spec,d)
    elif kind=='roadmap':_roadmap(spec,d)
    elif kind=='chart':_chart(spec,d)
    elif kind=='heatmap':
        from .matrix26 import render
        render(spec,d)
    elif kind=='sequence':
        from .sequence26 import render
        render(spec,d)
    else:raise ValueError('kind must be graph, flowchart, mindmap, roadmap, chart, heatmap or sequence')
    out=d.finish()
    if len(out['objects'])>1000:raise ValueError('Template exceeds atomic batch limit 1000')
    if any(o['type']!='edge' and (o['w']>10000 or o['h']>10000) for o in out['objects']):
        raise ValueError('Template exceeds 10000px frame; split into smaller templates')
    return out


def translate(objects,dx,dy):
    return [dict(o, x=o['x']+dx,y=o['y']+dy) if o['type']!='edge' else dict(o) for o in objects]
