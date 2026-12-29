import {tr, lang, locale} from './i18n.js';
import {calendarDay} from './timeline.js';
export const fieldAt=(o,c)=>o.tableFields?.[c]||{type:'text'};

// Normalize typed or pasted input only. Stored values always use decimal points.
export function normalizeNumberInput(value) {
 const text = value.trim();
 if (lang === 'en' && /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) {
  return text.replaceAll(',', '');
 }
 if (/^[+-]?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[,.]\d+)?$/.test(text)) {
  return text.replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
 }
 return text.replace(',', '.');
}

export function typedValue(value,f){
 if(value==='')return null;
 if(f.type==='number'){if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)||!Number.isFinite(Number(value))||Math.abs(Number(value))>1e15)throw Error(tr('Enter a number between -10¹⁵ and 10¹⁵. Use a period as the decimal separator.', 'Введите число с точкой, по модулю до 10¹⁵.'));return Number(value);}
 if(f.type==='date'){const n=calendarDay(value);if(n===null)throw Error(tr('Enter a date in YYYY-MM-DD format.', 'Дата: YYYY-MM-DD.'));return n;}
 if(f.type==='checkbox'){if(!['true','false'].includes(value))throw Error(tr('Use true or false for a checkbox.', 'Чекбокс: true или false.'));return value==='true';}
 if(f.type==='select'){if(!f.options?.includes(value))throw Error(tr('Choose an option from the list.', 'Выберите значение из списка.'));return f.options.indexOf(value);}
 return value;
}
export function formatCell(o,c,value){if(!value)return '';const f=fieldAt(o,c),v=typedValue(value,f);if(f.type==='number')return new Intl.NumberFormat(locale,{minimumFractionDigits:f.precision??0,maximumFractionDigits:f.precision??6}).format(v);if(f.type==='date'&&f.format==='ru')return value.split('-').reverse().join('.');if(f.type==='checkbox')return v?tr('Yes', 'Да'):tr('No', 'Нет');return value;}
export function validateTyped(o){const rows=JSON.parse(o.text),cols=Math.max(...rows.map(r=>r.length));if(o.tableFields&&(!Array.isArray(o.tableFields)||o.tableFields.length!==cols))throw Error(tr('Choose a field type for each column.', 'Типы полей должны соответствовать столбцам.'));for(let c=0;c<cols;c++){const f=fieldAt(o,c);if(!['text','number','date','checkbox','select'].includes(f.type))throw Error(tr('Unknown field type.', 'Неизвестный тип поля.'));if(f.type==='select'&&(!Array.isArray(f.options)||!f.options.length||f.options.length>100||f.options.some(v=>typeof v!=='string'||!v||v.length>500)||new Set(f.options).size!==f.options.length))throw Error(tr('Enter a list of unique options.', 'Укажите уникальные варианты списка.'));if(f.precision!==undefined&&(!Number.isInteger(f.precision)||f.precision<0||f.precision>6))throw Error(tr('Choose 0 to 6 decimal places.', 'Точность: 0–6.'));if(f.format!==undefined&&!['iso','ru'].includes(f.format))throw Error(tr('Choose the iso or ru date format.', 'Формат даты: iso или ru.'));for(let r=1;r<rows.length;r++)typedValue(rows[r][c]||'',f);}const w=o.tableWhere;if(w){if(!Number.isInteger(w.column)||w.column<0||w.column>=cols)throw Error(tr('Select a column to filter.', 'Выберите столбец фильтра.'));const f=fieldAt(o,w.column);if(['gt','lt'].includes(w.op)&&!['number','date'].includes(f.type))throw Error(tr('Use this comparison with a number or date column.', 'Сравнение доступно для чисел и дат.'));if(w.op==='checked'&&f.type!=='checkbox')throw Error(tr('The "Checked" filter requires a checkbox column.', 'Отмечено доступно для чекбокса.'));if(['eq','gt','lt'].includes(w.op))typedValue(w.value??'',f);}}
export function matchesWhere(o,row){const w=o.tableWhere;if(!w)return true;const raw=row[w.column]||'',f=fieldAt(o,w.column),v=typedValue(raw,f);if(w.op==='empty')return raw==='';if(w.op==='checked')return v===true;if(w.op==='contains')return raw.toLocaleLowerCase(locale).includes((w.value||'').toLocaleLowerCase(locale));const wanted=typedValue(w.value||'',f);if(w.op==='eq')return v===wanted;if(v===null||wanted===null)return false;return w.op==='gt'?v>wanted:v<wanted;}
export function compareCells(o,c,a,b,direction){const f=fieldAt(o,c),av=typedValue(a||'',f),bv=typedValue(b||'',f);if(av===null||bv===null)return av===bv?0:av===null?1:-1;const n=f.type==='text'?new Intl.Collator(locale,{numeric:true,sensitivity:'base'}).compare(av,bv):av<bv?-1:av>bv?1:0;return n*(direction==='desc'?-1:1);}
