import {drawMatrix,matrixAxes} from './projectmatrix.js';
import {fieldAt,formatCell,validateTyped,matchesWhere,compareCells} from './tabletypes.js';
import {createTimelineSVG,calendarDay} from './timeline.js';
/** One underlying table, two persistent views. Record indices survive filtering/sorting. */
export function tableRows(o){
 const rows=JSON.parse(o.text),filter=(o.tableFilter||'').toLocaleLowerCase('ru'),sort=o.tableSort||{column:-1,direction:'asc'};
 const records=rows.slice(1).map((cells,i)=>({cells,index:i+1})).filter(r=>matchesWhere(o,r.cells)&&(!filter||r.cells.some((c,i)=>(c+' '+formatCell(o,i,c)).toLocaleLowerCase('ru').includes(filter))));
 if(sort.column>=0){const cmp=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});records.sort((a,b)=>compareCells(o,sort.column,a.cells[sort.column],b.cells[sort.column],sort.direction)||a.index-b.index);}
 return [{cells:rows[0],index:0},...records];
}
export function tablePatch(o,action,row,column,value,values){
 const rows=JSON.parse(o.text),cols=Math.max(...rows.map(r=>r.length));rows.forEach(r=>{while(r.length<cols)r.push('');});const patch={};
 const index=(v,limit,insert=false)=>{if(!Number.isInteger(v)||v<0||v>=limit+(insert?1:0))throw Error('Номер за пределами таблицы.');return v;};
 if(o.tableMetric){
   if(action==='add_column'||action==='delete_column')throw Error('Сначала отключите расчёт в настройках таблицы.');
   if((action==='set_cell'&&(row===0||column===cols-1))||(action==='delete_row'&&row===0))throw Error('Заголовки и расчётный столбец защищены.');
 }
 if(action==='set_cell'){index(row,rows.length);index(column,cols);if(typeof value!=='string'||value.length>500)throw Error('В ячейке допускается до 500 символов.');if(column===(o.tableGroup||0))patch.tableGroups=[...new Set([...(o.tableGroups||[]),...rows.slice(1).map(r=>r[column]||''),value])];rows[row][column]=value;}
 else if(action==='add_row'){if(rows.length>=300)throw Error('В таблице допускается до 300 строк.');rows.splice(row==null?rows.length:index(row,rows.length,true),0,values||Array(cols).fill(''));}
 else if(action==='delete_row'){if(rows.length<=1)throw Error('Оставьте хотя бы одну строку.');rows.splice(index(row,rows.length),1);}
 else if(action==='add_column'){
  if(cols>=20)throw Error('В таблице допускается до 20 столбцов.');const c=column==null?cols:index(column,cols,true);rows.forEach((r,i)=>r.splice(c,0,values?.[i]||''));
  if(o.tableSort?.column>=c)patch.tableSort={...o.tableSort,column:o.tableSort.column+1};if((o.tableGroup||0)>=c)patch.tableGroup=(o.tableGroup||0)+1;
 }else if(action==='delete_column'){
  if(cols<=1)throw Error('Оставьте хотя бы один столбец.');const c=index(column,cols);rows.forEach(r=>r.splice(c,1));
  if(o.tableSort)patch.tableSort={...o.tableSort,column:o.tableSort.column===c?-1:o.tableSort.column-Number(o.tableSort.column>c)};const g=o.tableGroup||0;patch.tableGroup=g===c?0:g-Number(g>c);if(g===c)patch.tableGroups=[];
 }else throw Error('Неизвестная операция таблицы.');
 if(o.tableTimeline&&['add_column','delete_column'].includes(action)){const c=column==null?cols:column;if(action==='delete_column'&&Object.values(o.tableTimeline).includes(c)){patch.tableTimeline=null;patch.tableView='grid';}else patch.tableTimeline=Object.fromEntries(Object.entries(o.tableTimeline).map(([k,v])=>[k,v>=c?v+(action==='add_column'?1:-1):v]));}
 if(o.tableFields&&['add_column','delete_column'].includes(action)){const c=column==null?cols:column,fields=o.tableFields.map(f=>({...f}));if(action==='add_column')fields.splice(c,0,{type:'text'});else fields.splice(c,1);patch.tableFields=fields;}
 if(o.tableWhere&&['add_column','delete_column'].includes(action)){const c=column==null?cols:column,w=o.tableWhere;patch.tableWhere=action==='delete_column'&&w.column===c?null:{...w,column:w.column>=c?w.column+(action==='add_column'?1:-1):w.column};}
 return {...patch,text:JSON.stringify(rows)};
}
export function renderTable(el,o,onPatch=()=>{}){
 let cellPending=false;const commitCell=async patch=>{if(cellPending)return;cellPending=true;const controls=[...el.querySelectorAll('input,select,button.sprint-change')];controls.forEach(n=>n.disabled=true);try{await onPatch(patch);}finally{cellPending=false;controls.forEach(n=>{if(n.isConnected&&el.contains(n))n.disabled=!!o.locked||!['owner','editor'].includes(window.MeluetAccess?.role||'owner');});}};
 const records=tableRows(o),headers=records[0].cells,cols=Math.max(1,...records.map(r=>r.cells.length));el.classList.toggle('wb-table-kanban',o.tableView==='kanban');
 const cell=(value,index,c,head=false)=>{const n=document.createElement('div');n.className='wb-cell'+(head?' wb-cell-head':'');n.dataset.cell=index+','+c;
 if(o.tableMetric&&(head||c===cols-1)){
   n.dataset.readonly='true';
   if(!head)n.classList.add('meluet-calculated');
   n.title=head?'Заголовок расчётной таблицы':'Пересчитывается при изменении исходных чисел';
 }n.textContent=head?value||'':formatCell(o,c,value||'');const f=fieldAt(o,c);if(!head&&['checkbox','select'].includes(f.type)){n.replaceChildren();let input;if(f.type==='checkbox'){input=document.createElement('input');input.type='checkbox';input.checked=value==='true';input.indeterminate=!value;input.onchange=()=>commitCell(tablePatch(o,'set_cell',index,c,input.checked?'true':'false'));}else{input=document.createElement('select');input.add(new Option('Без значения',''));for(const option of f.options)input.add(new Option(option,option));input.value=value||'';input.onchange=()=>commitCell(tablePatch(o,'set_cell',index,c,input.value));}input.style.maxWidth='100%';input.style.font='inherit';input.disabled=!!o.locked||!['owner','editor'].includes(window.MeluetAccess?.role||'owner');input.setAttribute('aria-label',(headers[c]||'Поле')+' · строка '+index);input.ondblclick=e=>e.stopPropagation();n.append(input);}return n;};
 const planner=!!o.tableTimeline && fieldAt(o,o.tableGroup||0).type==='select' && !!matrixAxes(o);
 el.classList.toggle('wb-sprint',planner);
 if(planner){
   const bar=document.createElement('div');bar.className='wb-local-ui sprint-modes';
   bar.setAttribute('role','group');bar.setAttribute('aria-label','Вид задач для всей команды');
   for(const [key,name] of [['grid','Таблица'],['kanban','Канбан'],['matrix','Матрица'],['timeline','Календарный план']]){
     const b=document.createElement('button');b.type='button';b.className='sprint-change';b.textContent=name;b.dataset.sprintMode=key;
     b.setAttribute('aria-pressed',String((o.tableView||'grid')===key));
     b.disabled=!!o.locked||!['owner','editor'].includes(window.MeluetAccess?.role);
     b.onclick=e=>{e.stopPropagation();if((o.tableView||'grid')!==key)commitCell({tableView:key});};bar.append(b);
   }
   const count=document.createElement('span');count.textContent='Задач в выборке · '+(records.length-1);bar.append(count);
   el.append(bar);
 }
 if(o.tableView==='matrix'){
   el.style.display='block';el.style.overflow='auto';drawMatrix(el,o,records,commitCell,cell);return;
 }
 el.style.overflow='';
 if(o.tableView==='timeline'){el.style.display='block';el.append(createTimelineSVG(planner?{...o,h:Math.max(58,o.h-56)}:o,records));return;}el.style.display='';
 if(o.tableView==='kanban'){
  const column=o.tableGroup||0,groups=new Map((fieldAt(o,column).type==='select'?fieldAt(o,column).options:o.tableGroups||[]).map(v=>[v,[]]));for(const row of JSON.parse(o.text).slice(1))groups.set(row[column]||'',[]);for(const r of records.slice(1)){const key=r.cells[column]||'';groups.get(key).push(r);}
  el.style.gridTemplateColumns=`repeat(${Math.max(1,groups.size)},minmax(120px,1fr))`;
  for(const [name,items]of groups){
   const lane=document.createElement('section');lane.className='table-kanban-lane';lane.dataset.laneIndex=String(el.querySelectorAll('.table-kanban-lane').length);lane.dataset.status=name;const h=document.createElement('h3');h.textContent=(name||'Без значения')+' · '+items.length;lane.append(h);
   lane.ondragover=e=>{if(!o.locked&&e.dataTransfer.types.includes('application/x-meluet-table-row')){e.preventDefault();lane.classList.add('is-drop-target');}};lane.ondragleave=()=>lane.classList.remove('is-drop-target');
   lane.ondrop=e=>{e.preventDefault();e.stopPropagation();lane.classList.remove('is-drop-target');if(o.locked)return;try{const data=JSON.parse(e.dataTransfer.getData('application/x-meluet-table-row'));if(data.table!==o.id||data.version!==o.version||!Number.isInteger(data.row))return;commitCell(tablePatch(o,'set_cell',data.row,column,name));}catch{}};
   for(const r of items){
    const card=document.createElement('article');card.className='table-record';card.dataset.record=String(r.index);card.draggable=!o.locked;card.onpointerdown=e=>{if(e.target.closest('select,button'))return;e.stopPropagation();};card.ondragstart=e=>{if(o.locked){e.preventDefault();return;}e.stopPropagation();e.dataTransfer.setData('application/x-meluet-table-row',JSON.stringify({table:o.id,row:r.index,version:o.version}));e.dataTransfer.effectAllowed='move';};
    const status=document.createElement('select');status.className='table-record-status';status.setAttribute('aria-label',(headers[column]||'Группа')+' · строка '+r.index);status.disabled=!!o.locked;for(const key of groups.keys())status.add(new Option(key||'Без значения',key));status.value=r.cells[column]||'';status.onchange=()=>commitCell(tablePatch(o,'set_cell',r.index,column,status.value));card.append(status);
    for(let c=0;c<cols;c++){if(c===column)continue;const label=document.createElement('small');label.dataset.col=String(c);label.textContent=headers[c]||'Столбец '+(c+1);const node=cell(r.cells[c],r.index,c);node.dataset.col=String(c);
     if(planner&&fieldAt(o,c).type==='select')node.dataset.rank=String(fieldAt(o,c).options.indexOf(r.cells[c]));
     card.append(label,node);}lane.append(card);
   }el.append(lane);
  }
  if(!groups.size){const empty=document.createElement('p');empty.className='table-empty';empty.textContent='Нет строк по фильтру';el.append(empty);}return;
 }
 el.style.gridTemplateColumns=`repeat(${cols},minmax(0,1fr))`;
 for(const r of records)for(let c=0;c<cols;c++)el.append(cell(r.cells[c],r.index,c,r.index===0));
}
export function initTables({store,canvas,toast}){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const panel=el('section',undefined,'table-editor wb-local-ui');panel.hidden=true;panel.setAttribute('aria-label','Редактор таблицы');document.body.append(panel);
 let id=null,pending=false;const object=()=>store.getState()?.objects[id];
 const send=async patch=>{if(pending)return;const o=object();if(!o||o.locked||store.getState().objects[o.layer]?.locked){toast('Сначала разблокируйте таблицу или её слой.');return;}try{validateTyped({...o,...patch});}catch(e){toast(e.message);return;}pending=true;panel.setAttribute('aria-busy','true');panel.querySelectorAll('input,textarea,select,button').forEach(n=>{if(!n.closest('header'))n.disabled=true;});try{await store.send({type:'batch',changes:[{action:'update',id:o.id,version:o.version,patch}]});}catch(e){toast(e.message);}finally{pending=false;panel.removeAttribute('aria-busy');render(true);}};
 function close(){panel.hidden=true;canvas.host.focus();}
 function render(force=false){
  if(panel.hidden)return;const o=object();if(!o||o.type!=='table'){close();return;}if(!force&&panel.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea'))return;
  const locked=pending||o.locked||store.getState().objects[o.layer]?.locked,rows=JSON.parse(o.text),cols=Math.max(...rows.map(r=>r.length));panel.replaceChildren();
  const head=el('header'),h=el('h2','Таблица'),dismiss=el('button','Закрыть');dismiss.type='button';dismiss.onclick=close;head.append(h,dismiss);panel.append(head,el('p',`${rows.length-1} строк данных · ${cols} столбцов. Первая строка — заголовки.`,'table-help'));
  if(o.tableMetric){
    const help={rice:'RICE = охват × влияние × уверенность в процентах ÷ 100 ÷ трудозатраты.',okr:'Прогресс = (сейчас − старт) ÷ (цель − старт) × 100%.',risk:'Оценка = вероятность × последствия. Обе шкалы от 1 до 5.'};
    panel.append(el('p',help[o.tableMetric]+' Последний столбец вычисляется автоматически.','table-help'));
    const detach=el('button','Оставить значения и отключить расчёт');
    detach.type='button';detach.disabled=!!locked;detach.onclick=()=>send({tableMetric:null});panel.append(detach);
  }
  const field=(title,type,value,fn)=>{const label=el('label',title),input=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(type!=='select'&&type!=='textarea')input.type=type;input.setAttribute('aria-label',title);input.disabled=!!locked;label.append(input);panel.append(label);if(type!=='select')input.value=value;input.onchange=()=>{fn(input.value);input.blur();};return input;};
  const view=field('Представление','select',null,v=>send({tableView:v,...(v==='timeline'&&!o.tableTimeline&&cols>=3?{tableTimeline:{label:0,start:1,end:2}}:{})}));view.add(new Option('Таблица','grid'));view.add(new Option('Канбан','kanban'));view.add(new Option('Календарный план','timeline'));if(matrixAxes(o))view.add(new Option('Матрица','matrix'));view.value=o.tableView||'grid';
  const config=o.tableTimeline||{label:0,start:Math.min(1,cols-1),end:Math.min(2,cols-1)};
  for(const [key,title]of [['label','Название задачи'],['start','Столбец начала'],['end','Столбец окончания']]){const input=field(title,'select',null,v=>{const next={...config,[key]:Number(v)};if(next.start===next.end){toast('Начало и окончание должны быть разными столбцами.');return;}send({tableTimeline:next});});rows[0].forEach((v,i)=>input.add(new Option(v||'Столбец '+(i+1),String(i))));input.value=String(config[key]);}
  if(o.tableView==='timeline'){
   const which=field('Строка задачи для правки','number',1,()=>{});which.min=1;which.max=rows.length-1;
   const start=field('Дата начала YYYY-MM-DD','date',rows[1]?.[config.start]||'',()=>{}),end=field('Дата окончания YYYY-MM-DD','date',rows[1]?.[config.end]||'',()=>{});which.onchange=()=>{start.value=rows[Number(which.value)]?.[config.start]||'';end.value=rows[Number(which.value)]?.[config.end]||'';};
   const save=el('button','Сохранить диапазон');save.type='button';save.disabled=!!locked||rows.length<2;save.onclick=()=>{try{const current=object(),c=current.tableTimeline;if(!c)throw Error('Сначала выберите столбцы дат.');const first=calendarDay(start.value),last=calendarDay(end.value);if(first===null||last===null||last<first)throw Error('Укажите корректные даты: окончание не раньше начала.');const r=Number(which.value),a=tablePatch(current,'set_cell',r,c.start,start.value);const b=tablePatch({...current,...a},'set_cell',r,c.end,end.value);send({...a,...b});}catch(e){toast(e.message);}};panel.append(save);
  }
  const group=field('Группировать по столбцу','select',null,v=>send({tableGroup:Number(v),tableGroups:[]}));rows[0].forEach((v,i)=>group.add(new Option(v||'Столбец '+(i+1),String(i))));group.value=String(o.tableGroup||0);if(o.tableMetric)group.options[cols-1].disabled=true;
  const filter=field('Фильтр по тексту','search',o.tableFilter||'',v=>send({tableFilter:v}));filter.maxLength=500;filter.placeholder='Показать совпадающие строки';
  const sort=field('Сортировать по столбцу','select',null,v=>send({tableSort:{column:Number(v),direction:o.tableSort?.direction||'asc'}}));sort.add(new Option('Исходный порядок','-1'));rows[0].forEach((v,i)=>sort.add(new Option(v||'Столбец '+(i+1),String(i))));sort.value=String(o.tableSort?.column??-1);
  const direction=field('Порядок сортировки','select',null,v=>send({tableSort:{column:o.tableSort?.column??-1,direction:v}}));direction.add(new Option('По возрастанию','asc'));direction.add(new Option('По убыванию','desc'));direction.value=o.tableSort?.direction||'asc';
  const row=field('Номер строки (0 — заголовки)','number',Math.min(1,rows.length-1),()=>{});row.min=0;row.max=rows.length-1;row.step=1;
  const col=field('Номер столбца (от 0)','number',0,()=>{});col.min=0;col.max=cols-1;col.step=1;
  const kind=field('Тип выбранного столбца','select',null,()=>{});for(const[v,t]of [['text','Текст'],['number','Число'],['date','Дата'],['checkbox','Чекбокс'],['select','Список вариантов']])kind.add(new Option(t,v));
  const precision=field('Знаков после запятой','number',0,()=>{});precision.min=0;precision.max=6;
  const dateFormat=field('Формат даты','select',null,()=>{});dateFormat.add(new Option('YYYY-MM-DD','iso'));dateFormat.add(new Option('ДД.ММ.ГГГГ','ru'));
  const options=field('Варианты: по одному в строке','textarea','',()=>{});
  const loadType=()=>{const f=fieldAt(o,Number(col.value));kind.value=f.type;precision.value=f.precision??0;dateFormat.value=f.format||'iso';options.value=(f.options||[]).join('\n');};col.onchange=loadType;loadType();
  const applyType=el('button','Применить тип столбца');applyType.type='button';applyType.disabled=!!locked||!!o.tableMetric;applyType.onclick=()=>{const c=Number(col.value);if(!Number.isInteger(c)||c<0||c>=cols)return toast('Выберите существующий столбец.');const fields=Array.from({length:cols},(_,i)=>({...fieldAt(object(),i)})),f={type:kind.value};if(f.type==='number')f.precision=Number(precision.value);if(f.type==='date')f.format=dateFormat.value;if(f.type==='select')f.options=options.value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);fields[c]=f;send({tableFields:fields});};panel.append(applyType);
  panel.append(el('p','Тип применяется без преобразования данных. Исправьте несовместимые ячейки перед назначением. Пустое значение разрешено для всех типов.','table-help'));
  const filterColumn=field('Столбец фильтра поля','select',null,()=>{});rows[0].forEach((v,i)=>filterColumn.add(new Option(v||'Столбец '+i,String(i))));filterColumn.value=String(o.tableWhere?.column??0);
  const filterOp=field('Условие фильтра поля','select',null,()=>{});for(const[v,t]of [['none','Без фильтра поля'],['eq','Равно'],['contains','Содержит'],['gt','Больше / позже'],['lt','Меньше / раньше'],['empty','Пустое'],['checked','Отмечено']])filterOp.add(new Option(t,v));filterOp.value=o.tableWhere?.op||'none';
  const filterValue=field('Значение фильтра поля','text',o.tableWhere?.value||'',()=>{});const applyFilter=el('button','Применить фильтр поля');applyFilter.type='button';applyFilter.disabled=!!locked;applyFilter.onclick=()=>{const c=Number(filterColumn.value),f=fieldAt(object(),c);send({tableWhere:filterOp.value==='none'?null:{column:c,op:filterOp.value,value:f.type==='number'&&['eq','gt','lt'].includes(filterOp.value)?filterValue.value.trim().replace(',','.'):filterValue.value}});};panel.append(applyFilter);
  const cellValue=field('Новое значение ячейки','text','',()=>{}),applyValue=el('button','Сохранить ячейку');applyValue.type='button';applyValue.disabled=!!locked;applyValue.onclick=()=>{try{const current=object(),c=Number(col.value),f=fieldAt(current,c);let v=cellValue.value;if(f.type==='number')v=v.trim().replace(',','.');send(tablePatch(current,'set_cell',Number(row.value),c,v));}catch(e){toast(e.message);}};panel.append(applyValue);
  const actions=el('div',undefined,'table-editor-actions');panel.append(actions);
  const act=(title,fn)=>{const b=el('button',title);b.type='button';b.disabled=!!locked||!!(o.tableMetric&&title.endsWith('столбец'));b.onclick=fn;actions.append(b);};
  for(const [title,action]of [['Добавить строку','add_row'],['Удалить строку','delete_row'],['Добавить столбец','add_column'],['Удалить столбец','delete_column']])act(title,()=>{try{send(tablePatch(object(),action,action==='add_row'?null:Number(row.value),action==='add_column'?null:Number(col.value)));}catch(e){toast(e.message);}});
  const csv=el('button','Выгрузить видимые строки · CSV');csv.type='button';csv.onclick=async()=>{const {downloadFile,toCSV}=await import('./exchange.js');downloadFile('table.csv',toCSV(tableRows(object()).map(r=>r.cells),(object().tableFields||[]).flatMap((f,i)=>f.type==='number'?[i]:[])),'text/csv');};panel.append(csv);
  panel.append(el('p','Ячейки редактируются двойным щелчком. Фильтр и представление общие для участников. Удаление строк и столбцов можно отменить.','table-help'));
 }
 canvas.cb.onTable=idValue=>{id=idValue;panel.hidden=false;render();panel.querySelector('button').focus();};panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();}};
 return {update:render,close};
}
