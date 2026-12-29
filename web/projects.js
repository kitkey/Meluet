import {tr, lang} from './i18n.js';
import {products,backlogExample,localDay,projectObjects} from './projectdata.js';

const make=(tag,cls='',caption='')=>{
  const n=document.createElement(tag); n.className=cls; n.textContent=caption; return n;
};
const button=(caption,cls,action)=>{
  const n=make('button',cls,caption); n.type='button'; n.onclick=action; return n;
};
const field=(caption,control)=>{
  const label=make('label','studio-field',caption); label.append(control); return label;
};
const writable=()=>['editor','owner'].includes(window.MeluetAccess?.role);
// The library rebuilds its forms on each visit. Only the visible draft can block a reload.
if(typeof window!=='undefined')window.addEventListener('meluet-before-language-change',event=>{
  const inputs=document.querySelectorAll('#studio:not([hidden]) .project-entry :is(textarea,input[type=date])');
  if([...inputs].some(input=>input.value!==input.defaultValue))event.preventDefault();
});
const paths={
  backlog:'M3 4h18v16H3z M9 4v16 M15 4v16 M5 8h2 M11 11h2 M17 8h2',
  rice:'M4 20V12h3v8z M11 20V8h3v12z M18 20V4h3v16z',
  okr:'M20 11a8 8 0 1 1-7-7 M16 12a4 4 0 1 1-4-4 M12 12 21 3 M17 3v4h4',
  risk:'M12 3 2 20h20z M12 9v4 M12 16v.5',
  journey:'M3 6h12a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h13 M18 15l3 3-3 3',
  retro:'M4 10a8 8 0 1 1 1 7 M4 5v5h5 M12 8v5l3 1',
  task:'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2 M8 12l3 3 5-6',
  stories:'M3 4h18v4H3z M3 12h7v8H3z M14 12h7v5h-7z',
  wireframes:'M3 4h18v16H3z M3 9h18 M9 9v11 M12 13h6 M12 16h4',
  estimate:'M3 5h12v15H3z M7 9h4 M7 13h2 M16 7l5 2-3 10'
};
function icon(kind){
  const n=make('span','project-mark');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[kind]);
  svg.append(p);n.append(svg);return n;
}
function preview(nodes){
  const wrap=make('div','project-preview');
  if(nodes[0].type==='table'){
    const [head,...rows]=JSON.parse(nodes[0].text);
    const t=make('table'),h=t.createTHead().insertRow();
    head.forEach(label=>h.append(make('th','',label)));
    const b=t.createTBody();
    for(const row of rows.slice(0,5)){
      const cells=b.insertRow();
      row.forEach((value,i)=>{
        const decimal=lang==='ru' && nodes[0].tableFields?.[i]?.type==='number';
        cells.insertCell().textContent=decimal?value.replace('.',','):value;
      });
    }
    wrap.append(t);
  }else{
    const lanes=make('div','project-preview-slips');
    for(let i=0;i<4;i++){
      const lane=make('div'),col=nodes.find(o=>o.id==='col'+i);
      lane.append(make('strong','',col.text));
      for(const note of nodes.filter(o=>o.type==='sticky'&&o.id.endsWith('_'+i))){
        const n=make('p','',note.text);n.style.background='var(--'+note.color+')';lane.append(n);
      }
      lanes.append(lane);
    }
    wrap.append(lanes);
  }
  return wrap;
}

export function showProjects({body,footer,insert,close,tools,toast,canvas}){
  const main=make('section','project-body'),list=make('div','project-options'),detail=make('div','project-detail');
  const select=make('select','project-picker');select.setAttribute('aria-label',tr('Project tool','Инструмент для проекта'));
  const actions=make('div','project-tools');
  const error=make('p','studio-error');error.setAttribute('role','alert');
  const add=button(tr('Add to board','Добавить на доску'),'studio-primary',save);add.dataset.testid='project-add';
  const form=make('div','project-entry');
  let kind='backlog',view='kanban',sample=true,busy=false;
  const lines=make('textarea');lines.rows=4;lines.maxLength=30059;
  const original=backlogExample.join('\n');
  lines.defaultValue=original;lines.setAttribute('aria-label',tr('Tasks, one per line','Задачи по одной в строке'));
  const start=make('input');start.type='date';start.defaultValue=localDay();start.min='0001-01-01';start.max='9999-12-31';
  const selected=Array.from(canvas.selectedIds||[],id=>canvas.find(id)).filter(o=>o?.type==='sticky'&&o.text.trim());
  const opts=()=>({lines:lines.value.split(/\r?\n/),start:start.value,view,example:kind==='backlog'?lines.value===original:sample});
  for(const [id,title] of [['task',tr('Task card','Карточка задачи')],['stories',tr('Story map','Карта историй')],['estimate',tr('Task estimation','Оценка задач')],['wireframes',tr('Wireframe','Макет интерфейса')]]){
    if(!tools[id])continue;
    const b=button('','project-tool',()=>{
      if(!writable())return toast(tr('Wait for edit access.','Дождитесь прав редактора.'));
      close();tools[id].open();
    });
    b.dataset.projectTool=id;b.append(icon(id),make('span','',title));actions.append(b);
  }
  if(actions.childElementCount)body.append(actions);
  for(const p of products){
    const b=button('','project-option',()=>pick(p.id));
    b.dataset.project=p.id;
    const words=make('span');words.append(make('strong','',p.label),make('small','',p.note));
    b.append(icon(p.id),words);list.append(b);select.add(new Option(p.label,p.id));
  }
  select.onchange=()=>pick(select.value);
  main.append(list,select,detail);body.append(main);footer.append(error,add);footer.hidden=false;
  function pick(id){
    if(busy)return;
    kind=id;select.value=id;error.textContent='';
    for(const b of list.children)b.setAttribute('aria-pressed',String(b.dataset.project===id));
    const p=products.find(item=>item.id===id);
    detail.replaceChildren(make('h3','',p.label),make('p','project-hint',p.hint),form);
    form.replaceChildren();
    if(kind==='backlog'){
      const modes=make('div','project-switch');
      for(const [k,v] of [['grid',tr('Grid','Таблица')],['kanban',tr('Kanban','Канбан')],['matrix',tr('Matrix','Матрица')],['timeline',tr('Timeline','План по датам')]]){
        const b=button(v,'',()=>{view=k;for(const opt of modes.children)opt.setAttribute('aria-pressed',String(opt===b));});
        b.dataset.view=k;b.setAttribute('aria-pressed',String(view===k));modes.append(b);
      }
      const controls=make('div','project-toolbar');
      controls.append(button(tr('Clear','Очистить'),'',()=>{lines.value='';lines.focus();}),
                      button(tr('Load example','Пример'),'',()=>{lines.value=original;lines.focus();}));
      if(selected.length)controls.append(button(tr(`Use sticky notes (${selected.length})`,`Из стикеров (${selected.length})`),'',()=>{
        lines.value=selected.map(o=>o.text.trim().replace(/[\r\n]+/g,' ')).join('\n');lines.focus();
      }));
      form.append(modes,field(tr('One task per line','По одной задаче в строке'),lines),controls,field(tr('Sprint start','Начало спринта'),start),
          make('p','project-hint',tr('Each pair of tasks gets a three-day slot. Adjust the dates in the grid or timeline.','Для черновика каждые две задачи получают три дня. Измените даты в таблице или календарном плане.')));
      add.textContent=tr('Create backlog','Создать бэклог');
    }else{
      const pick=make('div','project-switch'),result=make('div');
      function sampleMode(value){
        sample=value;
        for(const b of pick.children)b.setAttribute('aria-pressed',String(value===(b===pick.firstChild)));
        result.replaceChildren(preview(projectObjects(kind,opts())));
      }
      pick.append(button(tr('With example','С примером'),'',()=>sampleMode(true)),button(tr('Blank','Чистый'),'',()=>sampleMode(false)));
      form.append(pick,result);sampleMode(sample);add.textContent=tr('Add to board','Добавить на доску');
    }
  }
  async function save(){
    if(busy)return;
    error.textContent='';
    if(!writable()){error.textContent=tr('You need edit access to add items.','Для добавления нужны права редактора.');return;}
    try{
      const nodes=projectObjects(kind,opts());
      busy=true;add.disabled=true;main.inert=true;actions.inert=true;
      await insert(nodes);
    }catch(e){error.textContent=e.message;}
    finally{busy=false;add.disabled=false;main.inert=false;actions.inert=false;}
  }
  pick(kind);
}
