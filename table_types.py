"""Opt-in typed columns. Raw strings and legacy tables are preserved."""
import re,math
from datetime import date
from language import tr
NUM=re.compile(r'^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$')
def scalar(value,field):
 kind=field['type']
 if value=='':return None
 if kind=='number':
  if not NUM.fullmatch(value) or not math.isfinite(float(value)) or abs(float(value))>1e15:
   raise ValueError(tr(
    'Enter a number up to 10¹⁵ in absolute value. Use a period as the decimal separator.',
    'Ожидается число с точкой, по модулю до 10¹⁵.'))
  return float(value)
 if kind=='date':
  if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',value):
   raise ValueError(tr('Enter a date in YYYY-MM-DD format.', 'Дата: YYYY-MM-DD.'))
  try:return date.fromisoformat(value).toordinal()
  except ValueError as exc:
   raise ValueError(tr('Enter a valid calendar date.', 'Укажите существующую дату.')) from exc
 if kind=='checkbox':
  if value not in ('true','false'):
   raise ValueError(tr('Use true or false for a checkbox.', 'Чекбокс: true или false.'))
  return value=='true'
 if kind=='select':
  if value not in field['options']:
   raise ValueError(tr('Choose a value from the list.', 'Значение отсутствует в списке вариантов.'))
  return field['options'].index(value)
 return value
def validate_types(obj,rows):
 cols=max(map(len,rows));fields=obj.get('tableFields')
 if fields is None:fields=[{'type':'text'} for _ in range(cols)]
 if not isinstance(fields,list) or len(fields)!=cols:
  raise ValueError(tr(
   'Provide one field type for each column.',
   'Типы полей должны соответствовать числу столбцов.'))
 for c,f in enumerate(fields):
  if not isinstance(f,dict) or f.get('type') not in ('text','number','date','checkbox','select'):
   raise ValueError(tr('Unknown column type.', 'Неизвестный тип столбца.'))
  allowed={'type'}|({'precision'} if f['type']=='number' else {'format'} if f['type']=='date' else {'options'} if f['type']=='select' else set())
  if set(f)-allowed:
   raise ValueError(tr('The format does not match the column type.', 'Формат не подходит типу столбца.'))
  if 'precision'in f and (type(f['precision']) is not int or not 0<=f['precision']<=6):
   raise ValueError(tr('Choose between 0 and 6 decimal places.', 'Точность числа: 0–6.'))
  if 'format'in f and f['format'] not in ('iso','ru'):
   raise ValueError(tr('Use iso or ru for the date format.', 'Формат даты: iso или ru.'))
  if f['type']=='select':
   options=f.get('options')
   if not isinstance(options,list) or not 1<=len(options)<=100 or any(not isinstance(v,str) or not v or len(v)>500 for v in options) or len(set(options))!=len(options):
    raise ValueError(tr(
     'Enter 1 to 100 unique, nonempty options.',
     'Укажите 1–100 уникальных непустых вариантов.'))
  for r,row in enumerate(rows[1:],1):
   try:scalar(row[c] if c<len(row) else '',f)
   except ValueError as exc:
    raise ValueError(tr('Row {r}, column {c}. {exc}', 'Строка {r}, столбец {c}: {exc}').format(r=r, c=c, exc=exc))
 where=obj.get('tableWhere')
 group=obj.get('tableGroup',0)
 if type(group) is not int or not 0<=group<cols:
  raise ValueError(tr('Invalid grouping column.', 'Некорректный столбец группировки.'))
 if fields[group]['type']=='select' and any(v!='' and v not in fields[group]['options'] for v in obj.get('tableGroups',[])):
  raise ValueError(tr(
   'Kanban groups must match the field options.',
   'Группы канбана должны входить в варианты поля.'))
 timeline=obj.get('tableTimeline')
 if isinstance(timeline,dict) and all(type(timeline.get(k)) is int and 0<=timeline[k]<cols for k in ('start','end')) and any(fields[timeline[k]]['type'] not in ('text','date') for k in ('start','end')):
  raise ValueError(tr(
   'Use date columns or text columns with ISO dates for the timeline.',
   'Timeline требует текстовые столбцы ISO-дат или тип date.'))
 if where is not None:
  if not isinstance(where,dict) or set(where)-{'column','op','value'} or type(where.get('column')) is not int or not 0<=where['column']<cols or where.get('op') not in ('eq','contains','gt','lt','empty','checked'):
   raise ValueError(tr('Invalid field filter.', 'Некорректный фильтр поля.'))
  field=fields[where['column']];op=where['op'];value=where.get('value','')
  if op in ('eq','contains','gt','lt') and 'value' not in where:
   raise ValueError(tr('Enter a filter value.', 'Укажите значение фильтра.'))
  if not isinstance(value,str) or len(value)>500:
   raise ValueError(tr('Filter values can contain up to 500 characters.', 'Значение фильтра: до 500 символов.'))
  if op in ('gt','lt') and field['type'] not in ('number','date'):
   raise ValueError(tr('Only numbers and dates support this comparison.', 'Сравнение доступно для чисел и дат.'))
  if op=='checked' and field['type']!='checkbox':
   raise ValueError(tr(
    'The checked filter requires a checkbox column.',
    'Фильтр отмеченных доступен для чекбокса.'))
  if op in ('eq','gt','lt'):scalar(value,field)
