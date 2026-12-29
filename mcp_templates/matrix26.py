"""Editable value matrix with an explicit scale and distinct missing cells."""
from math import isfinite
from textwrap import wrap
from language import tr

def _words(v,limit):
    if not isinstance(v,str) or not v.strip() or len(v)>limit:
        raise ValueError(tr(f'Use a label up to {limit} characters long', f'Ожидается подпись до {limit} знаков'))
    return ' '.join(v.split())

def _number(v):
    if type(v) not in (int,float) or not -1e15<=v<=1e15 or not isfinite(v):
        raise ValueError(tr('Each cell must contain a number between -10^15 and 10^15 or null', 'В ячейке допускается число от −10¹⁵ до 10¹⁵ или null'))
    return v

def render(spec,d):
    columns=spec.get('columns');rows=spec.get('rows')
    if not isinstance(columns,list) or not 1<=len(columns)<=24:
        raise ValueError(tr('Provide between 1 and 24 columns', 'Нужно от 1 до 24 столбцов'))
    if not isinstance(rows,list) or not 1<=len(rows)<=60 or len(rows)*(len(columns)+1)>870:
        raise ValueError(tr('Provide 1 to 60 rows and at most 870 cells including row labels', 'Нужно 1–60 строк и до 870 ячеек вместе с заголовками строк'))
    labels=[_words(x,28) for x in columns]
    if len(set(labels))!=len(labels):raise ValueError(tr('Column names must be unique', 'Заголовки столбцов повторяются'))
    names=set();series=[];vals=[]
    for r in rows:
        if not isinstance(r,dict):raise ValueError(tr('Each row needs a label and values', 'Ожидается строка с label и values'))
        name=_words(r.get('label'),46)
        if name in names:raise ValueError(tr('Row labels must be unique', 'Заголовки строк повторяются'))
        names.add(name)
        line=r.get('values')
        if not isinstance(line,list) or len(line)!=len(columns):
            raise ValueError(tr('Each row must have one value per column', 'Длина строки должна совпадать с числом столбцов'))
        vals.extend(_number(v) for v in line if v is not None)
        series.append((name,line))
    if not vals:raise ValueError(tr('Provide at least one number for the scale', 'Для шкалы нужно хотя бы одно число'))
    lo=_number(spec.get('min',min(vals)));hi=_number(spec.get('max',max(vals)))
    if lo>min(vals) or hi<max(vals):
        raise ValueError(tr('Values fall outside the specified scale', 'Значения выходят за пределы указанной шкалы'))
    dp=spec.get('digits',1)
    if type(dp)!=int or not 0<=dp<=5:raise ValueError(tr('Choose between 0 and 5 decimal places', 'Укажите 0–5 знаков после запятой'))
    axis=_words(spec.get('axis',tr('Metric', 'Показатель')),36)
    unit=_words(spec['unit'],30) if 'unit' in spec else ''
    def fmt(x):
        if x is None:return '—'
        y=f'{x:.{dp}f}'
        if float(y)==0 and y.startswith('-'):y=y[1:]
        if len(y)>12:y=f'{x:.3e}'
        return y.replace('.',tr('.', ',')).replace('-','−')
    def split(t,w):return '\n'.join(wrap(t,w,break_long_words=True))
    inks=['#183435','#163d40','#103b3b','#0e3738','#0c3639','#ffffff','#ffffff','#ffffff','#ffffff']
    fills=['#edf5ef','#d4eade','#b6ddce','#8ac9b8','#5bb09e','#257a70','#11665f','#0a534e','#083d3a']
    cw=max(146,min(242,820//len(columns)));left=300
    ch=112 if max(map(len,labels))>14 else 78
    total=left+cw*len(columns)
    def cell(x,y,w,h,t,fg,bg,size):
        return d.shape('rect',x,y,w,h,t,fill=bg,stroke='none',strokeWidth=0,
            fontSize=size,ink=fg,align='center')
    cell(0,0,left-4,ch-4,split(axis,21),'#f3f5ef','#142f31',17)
    for i,c in enumerate(labels):
        cell(left+i*cw,0,cw-4,ch-4,split(c,max(10,cw//13)),'#f3f5ef','#254347',17)
    y=ch
    for name,line in series:
        title=split(name,21)
        rh=max(74,(1+title.count('\n'))*25+27)
        cell(0,y,left-4,rh-4,title,'#223b42','#e6eeef',17)
        for i,v in enumerate(line):
            if v is None:fg,bg='#5d6070','#f0eff3'
            else:
                r=4 if hi==lo else round((v-lo)/(hi-lo)*8)
                fg,bg=inks[r],fills[r]
            n=fmt(v);fs=min(22,max(12,int((cw-17)/(.7*len(n)))))
            cell(left+i*cw,y,cw-4,rh-4,n,fg,bg,fs)
        y+=rh
    key=(tr('Scale', 'Шкала')+(' • '+unit if unit else '')+'   '+fmt(lo))
    if lo!=hi:key+='  …  '+fmt(hi)
    if len(vals)<len(columns)*len(rows):key+=tr('     /     A dash means no data', '     /     Прочерк означает отсутствие данных')
    if lo!=hi and fmt(lo)==fmt(hi):
        raise ValueError(tr('Increase digits to distinguish the ends of the scale', 'Увеличьте digits, чтобы различались края шкалы'))
    d.text(0,y+14,max(total,600),key,16,ink='#3d5a5d')
