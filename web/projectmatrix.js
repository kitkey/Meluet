import {tr} from './i18n.js';
/** The same filtered/sorted records as list, kanban and calendar views. */
export function matrixAxes(o){
  const column=o.tableGroup||0, fields=o.tableFields||[];
  const row=fields.findIndex((f,c)=>c!==column&&f.type==='select');
  if(fields[column]?.type!=='select'||row<0)return null;
  return {column,row};
}

function categories(field,values){
  const keys=[...field.options];
  if(values.includes(''))keys.push('');
  return keys;
}
export function matrixCells(o,records){
  const pair=matrixAxes(o);
  if(!pair)return null;
  const {column,row}=pair,rows=records.slice(1);
  const x=categories(o.tableFields[column],rows.map(r=>r.cells[column]||''));
  const y=categories(o.tableFields[row],rows.map(r=>r.cells[row]||''));
  if(x.length*y.length>160)return null;
  const cells=new Map();
  for(const record of rows){
    const key=x.indexOf(record.cells[column]||'')+x.length*y.indexOf(record.cells[row]||'');
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(record);
  }
  return {...pair,x,y,cells,label:o.tableTimeline?.label??Math.max(0,o.tableFields.findIndex(f=>f.type==='text'))};
}
export function moveInMatrix(o,move,columnValue,rowValue){
  const axes=matrixAxes(o);
  if(!axes||!move||move.id!==o.id||o.version!==move.version)throw Error(tr('The table changed. Try moving the task again.','Таблица изменилась. Повторите перенос.'));
  const rows=JSON.parse(o.text), record=rows[move.index];
  if(!Number.isInteger(move.index)||move.index<1||!record)throw Error(tr('This task no longer exists.','Задачи уже нет.'));
  for(const [col,value]of [[axes.column,columnValue],[axes.row,rowValue]]){
    if(value!==''&&!o.tableFields[col].options.includes(value))throw Error(tr('This option is unavailable.','Нет такого значения.'));
    while(record.length<=col)record.push('');
    record[col]=value;
  }
  return {text:JSON.stringify(rows)};
}

const noValue=tr('No value','Без значения');
const node=(tag,cls,label='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=label;return n;};
export function drawMatrix(el,o,records,commit,cell){
  const m=matrixCells(o,records);
  if(!m){el.append(node('p','table-empty',tr('Choose two dropdown columns with up to 160 combinations, or change the view in table settings.','Выберите два столбца со списками и не более 160 пересечений. Измените представление в параметрах таблицы.')));return;}
  const grid=node('div','project-grid');
  grid.style.gridTemplateColumns='144px repeat('+m.x.length+', minmax(168px,1fr))';
  const labels=records[0].cells, mime='application/x-meluet-matrix';
  grid.append(node('div','matrix-corner',(labels[m.row]||tr('Row','Строка'))+' ↓   /   '+(labels[m.column]||tr('Column','Столбец'))+' →'));
  for(const title of m.x)grid.append(node('strong','matrix-top',title||noValue));
  m.y.forEach((y,j)=>{
    grid.append(node('strong','matrix-side',y||noValue));
    m.x.forEach((x,i)=>{
      const bin=node('section','matrix-slot'),items=m.cells.get(i+j*m.x.length)||[];
      bin.dataset.x=x;bin.dataset.y=y;
      bin.setAttribute('aria-label',(x||noValue)+' · '+(y||noValue));
      bin.ondragover=e=>{
        if(!o.locked&&e.dataTransfer.types.includes(mime)){e.preventDefault();bin.classList.add('is-target');}
      };
      bin.ondragleave=()=>bin.classList.remove('is-target');
      bin.ondrop=e=>{
        e.preventDefault();e.stopPropagation();bin.classList.remove('is-target');
        if(o.locked||!e.dataTransfer.types.includes(mime))return;
        try{const item=JSON.parse(e.dataTransfer.getData(mime));commit(moveInMatrix(o,item,x,y));}
        catch(error){const msg=node('p','matrix-alert',error.message);msg.setAttribute('role','alert');bin.append(msg);}
      };
      for(const row of items){
        const card=node('article','matrix-card');card.draggable=!o.locked;card.dataset.record=String(row.index);
        card.onpointerdown=e=>{if(!e.target.closest('select,button'))e.stopPropagation();};
        card.ondragstart=e=>{
          if(o.locked){e.preventDefault();return;}
          e.stopPropagation();e.dataTransfer.setData(mime,JSON.stringify({id:o.id,index:row.index,version:o.version}));e.dataTransfer.effectAllowed='move';
        };
        card.append(cell(row.cells[m.label],row.index,m.label));
        for(const c of [m.column,m.row])card.append(cell(row.cells[c],row.index,c));
        bin.append(card);
      }
      grid.append(bin);
    });
  });
  el.append(grid);
}
export function exportMatrix(group,o,records,svg,text){
  const m=matrixCells(o,records);
  if(!m)throw Error(tr('Choose two dropdown columns for the matrix.','Укажите два подходящих поля для матрицы.'));
  const margin=132,top=46,w=(o.w-margin)/m.x.length,h=(o.h-top)/m.y.length;
  if(w<55||h<36)throw Error(tr('Enlarge the matrix before exporting.','Увеличьте размер матрицы для экспорта.'));
  group.append(svg('rect',{x:o.x,y:o.y,width:o.w,height:o.h,fill:'#f1f1f6'}));
  m.x.forEach((x,i)=>text(group,x||noValue,o.x+margin+i*w+6,o.y+9,w-12,27,15,'#343045','center',600));
  m.y.forEach((y,j)=>{
    const yy=o.y+top+j*h;
    text(group,y||noValue,o.x+6,yy+8,margin-10,h-14,14,'#343045','left',600);
    m.x.forEach((x,i)=>{
      const xx=o.x+margin+i*w,items=m.cells.get(i+j*m.x.length)||[];
      group.append(svg('rect',{x:xx,y:yy,width:w,height:h,fill:'#fafaff',stroke:'#d6d5e0'}));
      const q=h/Math.max(1,items.length);
      if(q<25)throw Error(tr('Increase the height of the matrix to fit all tasks before exporting.','Увеличьте высоту матрицы перед экспортом, чтобы поместились все задачи.'));
      items.forEach((r,n)=>{
        group.append(svg('rect',{x:xx+5,y:yy+4+n*q,width:w-10,height:q-8,fill:'#fff',stroke:'#dcdbe8',rx:4}));
        text(group,r.cells[m.label]||tr('Untitled','Без названия'),xx+10,yy+6+n*q,w-20,q-10,13,'#302d46','left',550);
      });
    });
  });
}
