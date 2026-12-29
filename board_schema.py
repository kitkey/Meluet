"""Shared object schema for editable board geometry; no rendering or persistence."""
import json
import math
import re
import base64
import binascii

ID = re.compile(r'^[A-Za-z0-9_-]{1,128}$')
SHAPE = re.compile(r'^[a-z][a-z0-9_-]{0,80}$')
HEX = re.compile(r'^#[0-9a-fA-F]{6}$')
COLORS = {'yellow', 'pink', 'blue', 'green', 'lilac', 'orange'}
META = {'group', 'locked', 'z', 'layer', 'mindParent', 'mindCollapsed', 'frame'}
STYLE = {'fill', 'stroke', 'ink', 'strokeWidth', 'fontSize', 'align', 'rotation', 'dash'}
NODE = {'x', 'y', 'w', 'h', 'text', 'color'} | STYLE | META
SHAPE_FIELDS = {'frameFit', 'shape', 'points', 'startAngle', 'endAngle'}
MEDIA_FIELDS = {'src', 'pressures', 'tilts', 'pointerType', 'opacity', 'thread', 'resolved', 'anchor'}
TASK_FIELDS = {'taskDescription','taskAssignee','taskAssigneeActor','taskStatus','taskPriority','taskDue','taskTags','taskEstimate'}
EDGE = {'from', 'to', 'text', 'stroke', 'ink', 'strokeWidth', 'dash', 'arrow', 'route', 'curveOffset', 'fromPort', 'toPort'} | META

def mutable_fields(kind):
    if kind == 'layer':
        return {'name', 'visible', 'locked', 'z'}
    if kind=='task':return NODE | TASK_FIELDS
    if kind=='sticky':return NODE | TASK_FIELDS | {'type'}
    return EDGE if kind == 'edge' else NODE | (SHAPE_FIELDS | MEDIA_FIELDS if kind == 'shape' else {'tableMetric','tableView','tableFilter','tableSort','tableGroup','tableGroups','tableTimeline','tableFields','tableWhere'} if kind=='table' else set())


def validate_task(obj, fail):
    import datetime
    if not isinstance(obj.get('text'),str) or not obj['text'].strip() or len(obj['text'])>200:fail('Название задачи: 1–200 символов.')
    for key,limit in [('taskDescription',20000),('taskAssignee',160)]:
        if not isinstance(obj.get(key,''),str) or len(obj.get(key,''))>limit:fail('Текст поля задачи слишком длинный.')
    actor=obj.get('taskAssigneeActor','')
    if not isinstance(actor,str) or actor and not identifier(actor):fail('Некорректный публичный идентификатор участника.')
    if actor and not obj.get('taskAssignee','').strip():fail('Для участника нужен снимок имени.')
    if obj.get('taskStatus','todo') not in ('todo','in-progress','blocked','done'):fail('Неизвестный статус задачи.')
    if obj.get('taskPriority','normal') not in ('low','normal','high','urgent'):fail('Неизвестный приоритет задачи.')
    due=obj.get('taskDue','')
    if not isinstance(due,str):fail('Срок задачи должен быть датой.')
    if due:
        try:
            if datetime.date.fromisoformat(due).isoformat()!=due:raise ValueError()
        except ValueError:fail('Срок задачи: существующая дата YYYY-MM-DD.')
    tags=obj.get('taskTags',[])
    if not isinstance(tags,list) or len(tags)>20 or any(not isinstance(t,str) or not t.strip() or len(t)>40 for t in tags) or len(set(tags))!=len(tags):fail('Метки: до 20 уникальных непустых значений по 40 символов.')
    estimate=obj.get('taskEstimate')
    if estimate is not None and not number(estimate,0,1000000):fail('Оценка задачи: конечное число баллов от 0 до 1000000.')


def validate_media(obj, fail):
    key=obj.get('shape')
    if not isinstance(key,str):return
    from file_media import TYPES, validate_attachment
    if key in TYPES:
        if (set(obj)&MEDIA_FIELDS)-{'src'}:fail('Файл содержит неподходящее поле.')
        validate_attachment(obj, fail)
        return
    permitted={'ink':{'pressures','tilts','pointerType','opacity'},'image':{'src'},
               'comment':{'thread','resolved','anchor'}}.get(key,set())
    if (set(obj)&MEDIA_FIELDS)-permitted:fail('Поле не подходит этому виду объекта.')
    if key=='image':
        value=obj.get('src')
        if not isinstance(value,str) or len(value)>350000:fail('Изображение должно быть встроено; предел 256 КБ.')
        match=re.fullmatch(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)',value)
        if not match:fail('Разрешены только встроенные PNG, JPEG и WebP.')
        try:data=base64.b64decode(match[2],validate=True)
        except (ValueError,binascii.Error):fail('Данные изображения повреждены.');return
        if not 12<=len(data)<=262144:fail('Изображение должно быть от 12 байт до 256 КБ.')
        fmt=match[1]
        if not ((fmt=='png' and data.startswith(b'\x89PNG\r\n\x1a\n')) or
                (fmt=='jpeg' and data.startswith(b'\xff\xd8\xff')) or
                (fmt=='webp' and data.startswith(b'RIFF') and data[8:12]==b'WEBP')):
            fail('Тип изображения не совпадает с его данными.')
    elif key=='ink':
        points=obj.get('points')
        if not isinstance(points,list) or not 2<=len(points)<=1024:fail('В штрихе нужно 2–1024 точки.');return
        pressure=obj.get('pressures')
        if not isinstance(pressure,list) or len(pressure)!=len(points) or any(not number(v,0,1) for v in pressure):
            fail('Давление пера должно соответствовать точкам и быть в пределах 0–1.')
        tilts=obj.get('tilts')
        if tilts is not None and (not isinstance(tilts,list) or len(tilts)!=len(points) or any(
            not isinstance(t,list) or len(t)!=2 or not all(number(v,-90,90) for v in t) for t in tilts)):
            fail('Наклон пера должен быть в пределах ±90 градусов.')
        if obj.get('pointerType') not in ('pen','mouse','touch'):fail('Неизвестный тип указателя.')
        if not number(obj.get('opacity',1),.05,1):fail('Прозрачность штриха должна быть 0.05–1.')
    elif key=='comment':
        if type(obj.get('resolved')) is not bool:fail('Укажите состояние обсуждения.')
        if obj.get('anchor','')!='' and not identifier(obj.get('anchor')):fail('Некорректная привязка обсуждения.')
        thread=obj.get('thread')
        if not isinstance(thread,list) or len(thread)>100:fail('В обсуждении допускается до 100 сообщений.');return
        seen=set()
        for msg in thread:
            if not isinstance(msg,dict) or set(msg)-{'id','actor','author','text','time','editedAt'} or not {'id','actor','author','text','time'}<=set(msg):fail('Сообщение повреждено.');return
            if not identifier(msg['id']) or msg['id'] in seen or not identifier(msg['actor']):fail('Некорректный номер сообщения.')
            seen.add(msg['id'])
            if not isinstance(msg['author'],str) or not msg['author'].strip() or len(msg['author'])>40:fail('Имя автора: 1–40 символов.')
            if not isinstance(msg['text'],str) or not msg['text'].strip() or len(msg['text'])>2000:fail('Сообщение: 1–2000 символов.')
            if type(msg['time']) is not int or not 0<=msg['time']<=10**15:fail('Некорректное время сообщения.')
            if 'editedAt'in msg and (type(msg['editedAt']) is not int or not msg['time']<=msg['editedAt']<=10**15):fail('Некорректное время редактирования.')

def number(x, low=-1000000, high=1000000):
    return type(x) in (float, int) and low <= x <= high and math.isfinite(x)

def box_port(value):
    return value is None or (isinstance(value,dict) and set(value)=={'side','offset'} and
                            value['side'] in ('left','right','top','bottom') and number(value['offset'],0,1))


def identifier(x):
    return isinstance(x, str) and ID.fullmatch(x) is not None

def validate(objects, fail, versions=True, endpoints=True):
    if not isinstance(objects, dict) or len(objects)>3000:
        fail('На доске допускается до 3000 объектов.')
    for key, obj in objects.items():
        if not identifier(key) or not isinstance(obj, dict) or obj.get('id')!=key:
            fail('Некорректный идентификатор объекта.')
        kind=obj.get('type')
        allowed={'id','type','version'} | mutable_fields(kind)
        if kind!='edge':allowed.add('meetingSource')
        if set(obj)-allowed:
            fail('Неизвестное поле объекта.')
        if kind!='task' and set(obj)&TASK_FIELDS:fail('Поля задачи доступны только карточке задачи.')
        if versions and (type(obj.get('version')) is not int or not 1<=obj['version']<=10**15):
            fail('Некорректная версия объекта.')
        if kind == 'layer':
            if not isinstance(obj.get('name'),str) or not obj['name'].strip() or len(obj['name'])>160:
                fail('Название слоя: от 1 до 160 символов.')
            if type(obj.get('visible')) is not bool or type(obj.get('locked')) is not bool:
                fail('У слоя нужны флаги видимости и блокировки.')
            if type(obj.get('z',0)) is not int or not -100000<=obj.get('z',0)<=100000:
                fail('Некорректный порядок слоя.')
            continue
        if 'layer' in obj and obj['layer'] != '':
            if not identifier(obj['layer']) or (endpoints and objects.get(obj['layer'],{}).get('type') != 'layer'):
                fail('Объект ссылается на отсутствующий слой.')
        if 'frame'in obj and obj['frame']!='':
            if not identifier(obj['frame']):fail('Некорректный кадр объекта.')
            if endpoints:
                seen={key};current=obj['frame']
                while current:
                    ancestor=objects.get(current,{})
                    if current in seen or ancestor.get('type')!='shape' or ancestor.get('shape')!='frame':
                        fail('Кадр отсутствует или содержит цикл вложенности.')
                    seen.add(current);current=ancestor.get('frame','')
        if 'frameFit' in obj and (kind!='shape' or obj.get('shape')!='frame' or type(obj['frameFit']) is not bool):
            fail('Режим охвата доступен только кадру и должен быть логическим.')
        for field in ('locked','dash','mindCollapsed'):
            if field in obj and type(obj[field]) is not bool:
                fail('Некорректный флаг объекта.')
        if 'mindParent' in obj:
            parent=obj['mindParent']
            if kind=='edge' or (parent!='' and not identifier(parent)):
                fail('Некорректный родитель узла карты.')
            if endpoints and parent:
                seen={key};current=parent
                while current:
                    ancestor=objects.get(current,{})
                    if current in seen or 'mindParent' not in ancestor or ancestor.get('type') in ('edge','layer'):
                        fail('Карта мыслей содержит цикл или отсутствующего родителя.')
                    seen.add(current);current=ancestor['mindParent']
        if 'group' in obj and obj['group']!='' and not identifier(obj['group']):
            fail('Некорректная группа объекта.')
        if 'z' in obj and (type(obj['z']) is not int or not -100000<=obj['z']<=100000):
            fail('Некорректный порядок объекта.')
        for field in ('fill','stroke','ink'):
            if field in obj and not (isinstance(obj[field],str) and (HEX.fullmatch(obj[field]) or (field!='ink' and obj[field]=='none'))):
                fail('Цвет должен быть #rrggbb; заливка и контур допускают none.')
        for field,lo,hi in (('strokeWidth',0,20),('fontSize',8,160),('rotation',-360,360)):
            if field in obj and not number(obj[field],lo,hi):
                fail('Некорректный размер стиля объекта.')
        if 'align' in obj and obj['align'] not in ('left','center','right'):
            fail('Некорректное выравнивание текста.')
        if kind=='edge':
            for field in ('fromPort','toPort'):
                if field in obj and not box_port(obj[field]):
                    fail('Порт задаётся стороной и конечным числом от 0 до 1.')
            if 'curveOffset' in obj and not number(obj['curveOffset'],-2000,2000):
                fail('Некорректное смещение кривой связи.')
            a,b=obj.get('from'),obj.get('to')
            if not identifier(a) or not identifier(b) or a==b:
                fail('Связь должна соединять два существующих объекта.')
            if endpoints and (a not in objects or b not in objects):
                fail('Связь должна соединять два существующих объекта.')
            if endpoints and (objects[a].get('type') in ('edge','layer') or objects[b].get('type') in ('edge','layer')):
                fail('Нельзя соединять связи.')
            if 'text' in obj and (not isinstance(obj['text'],str) or len(obj['text'])>20000):
                fail('Текст связи слишком длинный или некорректный.')
            if 'arrow' in obj and obj['arrow'] not in ('end','start','both','none'):
                fail('Некорректное направление стрелки.')
            if 'route' in obj and obj['route'] not in ('straight','elbow','curve','avoid'):
                fail('Некорректный маршрут связи.')
        elif kind in ('sticky','text','matrix','table','shape','task'):
            if not all(number(obj.get(k)) for k in ('x','y')):
                fail('Некорректные координаты объекта.')
            lo,hi=(2,10000) if kind=='shape' else (20,20000)
            if not all(number(obj.get(k),lo,hi) for k in ('w','h')):
                fail(f'Размер объекта должен быть от {lo} до {hi}.')
            if not isinstance(obj.get('text'),str) or len(obj['text'])>(100000 if kind=='table' else 20000):
                fail('Текст объекта слишком длинный или некорректный.')
            if not isinstance(obj.get('color','yellow'),str) or obj.get('color','yellow') not in COLORS:
                fail('Неизвестный цвет объекта.')
            if 'meetingSource' in obj and (kind!='sticky' or not isinstance(obj['meetingSource'],str) or len(obj['meetingSource'])>4000):
                fail('Некорректная запись источника задачи.')
            if kind=='table':
                try:rows=json.loads(obj['text'])
                except (ValueError,TypeError,RecursionError):fail('Таблица должна содержать JSON-массив строк.')
                if not isinstance(rows,list) or not 1<=len(rows)<=300:
                    fail('В таблице должно быть от 1 до 300 строк.')
                if any(not isinstance(row,list) or not 1<=len(row)<=20 or any(not isinstance(cell,str) or len(cell)>500 for cell in row) for row in rows):
                    fail('В строке таблицы допускается до 20 ячеек по 500 символов.')
                cols=max(len(row) for row in rows)
                from table_types import validate_types
                from project_metrics import check_calculation
                try:
                    validate_types(obj,rows)
                    check_calculation(obj,rows)
                except ValueError as exc:fail(str(exc))
                config=obj.get('tableTimeline')
                if config is not None and (not isinstance(config,dict) or set(config)!={'label','start','end'} or any(type(v) is not int or not 0<=v<cols for v in config.values()) or config['start']==config['end']):
                    fail('Timeline requires label/start/end column indices and distinct date columns.')
                groups=obj.get('tableGroups',[])
                if not isinstance(groups,list) or len(groups)>300 or any(not isinstance(v,str) or len(v)>500 for v in groups) or len(set(groups))!=len(groups):
                    fail('Группы таблицы должны быть списком уникальных названий.')
                if obj.get('tableView','grid') not in ('grid','kanban','timeline','matrix'):
                    fail('Неизвестный вид таблицы.')
                if not isinstance(obj.get('tableFilter',''),str) or len(obj.get('tableFilter',''))>500:
                    fail('Фильтр таблицы: до 500 символов.')
                if type(obj.get('tableGroup',0)) is not int or not 0<=obj.get('tableGroup',0)<cols:
                    fail('Столбец группировки вне таблицы.')
                sort=obj.get('tableSort',{'column':-1,'direction':'asc'})
                if not isinstance(sort,dict) or set(sort)!={'column','direction'} or type(sort['column']) is not int or not -1<=sort['column']<cols or sort['direction'] not in ('asc','desc'):
                    fail('Некорректная сортировка таблицы.')
            if kind=='task':validate_task(obj,fail)
            if kind=='shape':
                validate_media(obj,fail)
                if obj.get('shape')=='comment' and obj.get('anchor') and endpoints:
                    anchor=objects.get(obj['anchor'],{})
                    if not anchor or anchor.get('type') in ('edge','layer') or anchor.get('shape')=='comment':
                        fail('Обсуждение должно быть привязано к существующему объекту холста.')
                shape=obj.get('shape')
                if not isinstance(shape,str) or not SHAPE.fullmatch(shape):
                    fail('Некорректный ключ фигуры.')
                if shape in ('polygon','polyline','line','arrow') and 'points' not in obj:
                    fail('Для линии или многоугольника нужны точки.')
                if 'points' in obj:
                    points=obj['points']
                    if not isinstance(points,list) or not 2<=len(points)<=1024 or any(not isinstance(p,list) or len(p)!=2 or not all(number(v,0,1) for v in p) for p in points):
                        fail('Точки должны содержать от 2 до 1024 пар координат от 0 до 1.')
                if shape=='pie' and not {'startAngle','endAngle'}<=obj.keys():
                    fail('Для сектора нужны начальный и конечный углы.')
                for field in ('startAngle','endAngle'):
                    if field in obj and not number(obj[field]):fail('Некорректный угол сектора.')
        else:
            fail('Неизвестный тип объекта.')
    if sum(len(o.get('src','')) for o in objects.values())>2800000:
        fail('На доске уже много изображений. Уменьшите их или удалите ненужные (общий предел 2 МБ).')
