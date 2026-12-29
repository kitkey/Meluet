"""Frame membership is explicit. Moving a frame translates its owned content only."""
from language import tr


def follow_frames(objects,before,touched,revision,fail):
    deltas={};visiting=set();moved=set()
    def delta(key):
        if key in deltas:return deltas[key]
        if key in visiting:
            fail(tr('A frame cannot be nested inside itself.', 'Кадры содержат цикл вложенности.'))
        visiting.add(key);old=before.get(key,{});new=objects.get(key,{})
        dx=new.get('x',0)-old.get('x',0);dy=new.get('y',0)-old.get('y',0)
        parent=old.get('frame')
        if key not in touched and old and parent and parent==new.get('frame') and parent in before and parent in objects:
            px,py=delta(parent);dx+=px;dy+=py
        visiting.discard(key);deltas[key]=(dx,dy);return dx,dy
    for key,obj in objects.items():
        parent=obj.get('frame')
        if key in touched and parent and parent!=before.get(key,{}).get('frame'):
            target=objects.get(parent,{})
            if target.get('locked') or objects.get(target.get('layer'),{}).get('locked'):
                fail(tr('You cannot move an object into a locked frame.',
                        'Нельзя перенести объект в заблокированный кадр.'),True)
        if parent and parent not in objects and before.get(parent,{}).get('shape')=='frame':
            obj['frame']='';obj['version']=revision
        if key in touched or key not in before or not parent or parent!=before[key].get('frame') or obj['type'] in ('edge','layer'):
            continue
        dx,dy=delta(key)
        if dx or dy:
            old=before[key]
            if old.get('locked') or before.get(old.get('layer'),{}).get('locked'):
                fail(tr('Unlock the objects inside the frame first.',
                        'Кадр содержит заблокированные объекты. Сначала разблокируйте их.'),True)
            obj['x']=old['x']+dx;obj['y']=old['y']+dy;obj['version']=revision;moved.add(key)
    return moved
