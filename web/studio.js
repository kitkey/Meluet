import {tr, lang, locale} from './i18n.js';
import {showProjects} from './projects.js';
import {SHAPES,CATEGORIES,createShapeSVG,defaultPoints,defaultText,shapeDefinition,connectorGeometry} from './shapes.js';

const NS='http://www.w3.org/2000/svg',COLORS=['#6250cf','#168b88','#df9246','#c86188','#477fba','#8e9b46'];
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
const btn=(text,action,cls='')=>{const n=el('button',cls,text);n.type='button';n.onclick=action;return n;};
const field=(name,control)=>{const n=el('label','studio-field',name);n.append(control);return n;};
const svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
const uuid=()=>crypto.randomUUID();
export function objectBounds(objects){
  const nodes=objects.filter(o=>!['edge','layer'].includes(o.type));if(!nodes.length)return{x:0,y:0,w:1,h:1};
  const boxes=nodes.map(o=>{const a=(o.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),w=o.w*c+o.h*s,h=o.w*s+o.h*c;return{x:o.x+o.w/2-w/2,y:o.y+o.h/2-h/2,w,h};});
  const x=Math.min(...boxes.map(o=>o.x)),y=Math.min(...boxes.map(o=>o.y));return{x,y,w:Math.max(...boxes.map(o=>o.x+o.w))-x,h:Math.max(...boxes.map(o=>o.y+o.h))-y};
}
export function copyObjects(objects,origin){
  const ids=new Map(objects.map(o=>[o.id,uuid()])),groups=new Map();const b=objectBounds(objects);
  return objects.map(o=>{const n=structuredClone(o);delete n.version;n.id=ids.get(o.id);
    if(n.group){if(!groups.has(n.group))groups.set(n.group,uuid());n.group=groups.get(n.group);}
    if(n.type==='edge'){n.from=ids.get(n.from);n.to=ids.get(n.to);if(!n.from||!n.to)throw Error(tr('A connector in this template points to a missing object.','В шаблоне есть связь с отсутствующим объектом.'));}
    else{if(n.frame)n.frame=ids.get(n.frame)||'';if(n.anchor)n.anchor=ids.get(n.anchor)||'';if('mindParent' in n)n.mindParent=ids.get(n.mindParent)||'';n.x+=origin.x-b.x;n.y+=origin.y-b.y;}return n;});
}
export function previewSVG(objects,icons={}){
  const box=objectBounds(objects),root=svg('svg',{viewBox:`${box.x-16} ${box.y-16} ${box.w+32} ${box.h+32}`,role:'img','aria-label':tr('Template preview','Предпросмотр шаблона')});
  const map=Object.fromEntries(objects.map(o=>[o.id,o]));
  const sorted=[...objects].sort((a,b)=>(a.z??(a.type==='edge'?0:1))-(b.z??(b.type==='edge'?0:1)));
  for(const o of sorted){
    if(o.type==='edge'){const g=connectorGeometry(o,map);if(g)root.append(svg('path',{d:g.d,fill:'none',stroke:o.stroke||'#aaa4bb','stroke-width':o.strokeWidth||2}));continue;}
    const shape=o.type==='shape'?o:{...o,shape:o.type==='sticky'?'rect':'label',fill:o.type==='sticky'?({yellow:'#ffe776',pink:'#ffbcd6',blue:'#abdafa',green:'#a4ebca',lilac:'#d3c3ff',orange:'#ffc28b'}[o.color]||'#ffe776'):'none',stroke:'none'};
    const n=createShapeSVG(shape,{icons,includeText:true,idPrefix:'preview-'+o.id});n.setAttribute('x',o.x);n.setAttribute('y',o.y);
    if(o.rotation)n.setAttribute('transform',`rotate(${o.rotation} ${o.x+o.w/2} ${o.y+o.h/2})`);root.append(n);
  }return root;
}

function drawing(title){
  const objects=[],group=uuid();let i=0;
  const shape=(key,x,y,w,h,text='',style={})=>{const o={id:`${group}_${i++}`,type:'shape',shape:key,x,y,w:Math.max(2,w),h:Math.max(2,h),text,fill:'#ffffff',stroke:'#ddd9e8',ink:'#252431',fontSize:16,strokeWidth:1,group,z:1,...style};objects.push(o);return o.id;};
  const text=(x,y,w,t,size=16,style={})=>shape('label',x,y,w,Math.max(30,Math.ceil(String(t).length/Math.max(6,Math.floor(w/(size*.65))))*size*1.5+14),String(t),{fill:'none',stroke:'none',fontSize:size,align:'left',...style});
  const line=(x,y,w,h,style={})=>shape('line',x,y,w,h,'',{points:[[0,0],[1,h>2?1:0]],fill:'none',stroke:'#dcd7e6',...style});
  const edge=(a,b)=>objects.push({id:`${group}_${i++}`,type:'edge',from:a,to:b,route:'elbow',arrow:'end',group,z:0});
  const finish=()=>{text(0,-90,900,title,28);const b=objectBounds(objects);shape('frame',b.x-30,b.y-24,b.w+60,b.h+56,'',{fill:'#faf9fd',stroke:'#dedbe8',z:-10});const frameId=objects.at(-1).id;for(const o of objects.slice(0,-1))if(!o.frame)o.frame=frameId;return objects;};
  return{objects,shape,text,line,edge,finish};
}
export function chartObjects(title,kind,rows){
  if(!Array.isArray(rows)||rows.length<2||rows.length>41||rows[0].length<2||rows[0].length>7)throw Error(tr('Include a header row and 1 to 40 rows of data, with up to 6 series.','Нужны заголовки и 1–40 строк, до 6 рядов данных.'));
  if(rows.some(r=>r.length!==rows[0].length))throw Error(tr('Use the same number of columns in each row as in the header.','В каждой строке должно быть столько же столбцов, сколько в заголовке.'));
  const names=rows[0].slice(1),cats=rows.slice(1).map(r=>r[0]),values=names.map((_,j)=>rows.slice(1).map(r=>{
    const s=String(r[j+1]??'').trim();if(!s)throw Error(tr('Fill in all numeric cells.','Заполните все числовые ячейки.'));const n=Number(s.replace(',','.'));if(!Number.isFinite(n))throw Error(tr('Enter numbers such as 12.5 in the numeric columns.','В числовых столбцах нужны числа, например 12,5.'));return n;}));
  if(cats.some(x=>!String(x).trim()||String(x).length>120)||names.some(x=>!String(x).trim()||String(x).length>120))throw Error(tr('Give each row and column a label of up to 120 characters.','Подписи нужны в каждой строке и заголовке, до 120 символов.'));
  const d=drawing(title),n=cats.length,w=Math.max(760,n*92),h=360,left=86;
  if(kind==='pie'){
    if(values.length!==1||n>15||values[0].some(v=>v<0)||values[0].reduce((a,b)=>a+b,0)<=0)throw Error(tr('For a pie chart, use one series of up to 15 nonnegative values. Their sum must be greater than zero.','Для круга нужен один ряд: до 15 неотрицательных долей, сумма больше нуля.'));
    const sum=values[0].reduce((a,b)=>a+b,0);let angle=0,yy=0;
    cats.forEach((c,i)=>{const v=values[0][i],end=angle+v/sum*360;if(v)d.shape('pie',0,0,360,360,'',{startAngle:angle,endAngle:end,fill:COLORS[i%6],stroke:'#ffffff',strokeWidth:2});
      d.shape('rect',450,yy+7,18,18,'',{fill:COLORS[i%6],stroke:'none'});d.text(482,yy,410,`${c} · ${v} (${(v/sum*100).toFixed(1)}%)`);yy+=Math.max(60,Math.ceil(String(c).length/34)*24+24);angle=end;});return d.finish();
  }
  if(kind==='stacked'&&values.some(row=>row.some(v=>v<0)))throw Error(tr('Stacked columns require nonnegative values.','Для составных столбцов нужны неотрицательные значения.'));
  if(!['bar','stacked','line','area','scatter'].includes(kind))throw Error(tr('Choose a chart type.','Выберите вид графика.'));
  const all=kind==='stacked'?cats.map((_,i)=>values.reduce((a,r)=>a+r[i],0)):values.flat();let lo=Math.min(0,...all),hi=Math.max(0,...all);if(lo===hi)hi=lo+1;const pad=(hi-lo)*.08;hi+=pad;if(lo<0)lo-=pad;
  const yy=v=>h-(v-lo)/(hi-lo)*h,slot=w/n;
  for(let i=0;i<6;i++){const v=lo+(hi-lo)*i/5,y=yy(v);d.line(left,y,w,2);d.text(0,y-16,76,Number(v.toPrecision(3)).toString(),12,{ink:'#676477'});}
  d.line(left,yy(0),w,2,{stroke:'#8d879a'});let labelsBottom=h+30;
  cats.forEach((c,i)=>{d.text(left+i*slot+4,h+14,slot-8,c,12,{ink:'#676477'});const o=d.objects.at(-1);labelsBottom=Math.max(labelsBottom,o.y+o.h);});
  values.forEach((vs,j)=>{
    const color=COLORS[j];
    if(kind==='bar'||kind==='stacked')vs.forEach((v,i)=>{const base=kind==='stacked'?values.slice(0,j).reduce((a,r)=>a+r[i],0):0,bw=slot*.72/(kind==='stacked'?1:values.length);
      d.shape('rect',left+i*slot+slot*.14+(kind==='stacked'?0:j*bw),Math.min(yy(base),yy(base+v)),Math.max(2,bw-3),Math.max(2,Math.abs(yy(base+v)-yy(base))),'',{fill:color,stroke:'none'});});
    else{
      const points=vs.map((v,i)=>[left+(i+.5)*slot,yy(v)]);
      if(kind!=='scatter'&&points.length>1){const poly=kind==='area'?[...points,[points.at(-1)[0],yy(0)],[points[0][0],yy(0)]]:points;
        const x=Math.min(...poly.map(p=>p[0])),y=Math.min(...poly.map(p=>p[1])),ww=Math.max(2,Math.max(...poly.map(p=>p[0]))-x),hh=Math.max(2,Math.max(...poly.map(p=>p[1]))-y);
        d.shape(kind==='area'?'polygon':'polyline',x,y,ww,hh,'',{points:poly.map(p=>[(p[0]-x)/ww,(p[1]-y)/hh]),fill:kind==='area'?'#eeebf9':'none',stroke:color,strokeWidth:3});}
      points.forEach(([x,y])=>d.shape('ellipse',x-4,y-4,8,8,'',{fill:color,stroke:'#ffffff',z:2}));
    }
    const y=labelsBottom+32+j*78;d.shape('rect',left,y+6,18,18,'',{fill:color,stroke:'none'});d.text(left+30,y,w-30,names[j],15);
  });return d.finish();
}
export function kanbanObjects(title,rows){
  if(!rows.length||rows.length>100)throw Error(tr('Add 1 to 100 tasks.','Добавьте от 1 до 100 задач.'));
  if(rows.some(r=>!r[0]?.trim()||r.length>3||(r[2]||'').length>100))throw Error(tr('Give each task a column and a title. Owner names can be up to 100 characters.','Для каждой задачи нужны столбец, название и ответственный до 100 символов.'));
  const d=drawing(title),groups=[...new Set(rows.map(r=>r[0]?.trim()).filter(Boolean))];if(!groups.length||groups.length>8)throw Error(tr('Use 1 to 8 columns.','Нужно от 1 до 8 столбцов.'));
  groups.forEach((name,i)=>{const background=d.shape('round',i*300,0,272,180,'',{fill:'#f1eff7',stroke:'none',z:-2});d.text(i*300+18,20,236,name,19);let y=Math.max(80,d.objects.at(-1).h+44);
    for(const r of rows.filter(r=>r[0]?.trim()===name)){if(!r[1]?.trim()||r[1].length>500)throw Error(tr('Give each task a title of up to 500 characters.','У каждой задачи нужно название до 500 символов.'));
      const text=[r[1],r[2]].filter(Boolean).join('\n'),h=Math.max(116,Math.ceil(text.length/23)*24+40);
      d.objects.push({id:uuid(),type:'sticky',x:i*300+18,y,w:236,h,text,color:['yellow','blue','green','pink','lilac','orange'][i%6]});y+=h+24;}
    d.objects.find(o=>o.id===background).h=y+12;});return d.finish();
}
export function roadmapObjects(title,rows){
  if(!rows.length||rows.length>60)throw Error(tr('Add 1 to 60 tasks.','Нужно от 1 до 60 задач.'));
  const day=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))throw Error(tr('Enter dates as YYYY-MM-DD.','Даты нужны в формате ГГГГ-ММ-ДД.'));const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)throw Error(tr('Check the task dates.','Проверьте даты задач.'));return n/86400000;};
  const tasks=rows.map(r=>{if(!r[0]?.trim()||r[0].length>120)throw Error(tr('Give each task a name of up to 120 characters.','Нужны названия задач до 120 символов.'));const a=day(r[1]),b=day(r[2]);if(b<a)throw Error(tr('A task cannot end before it starts.','Окончание задачи раньше начала.'));return{label:r[0],a,b,owner:r[3]||''};});
  const min=Math.min(...tasks.map(t=>t.a)),max=Math.max(...tasks.map(t=>t.b)),span=Math.max(1,max-min+1),d=drawing(title),left=330,w=1000;
  const heights=tasks.map(t=>Math.max(112,Math.ceil(t.label.length/26)*26+Math.ceil(t.owner.slice(0,100).length/37)*18+40));
  for(let i=0;i<6;i++){const date=Math.round(min+span*i/5),x=left+w*i/5;d.line(x,0,2,heights.reduce((a,b)=>a+b,0)+12);d.text(x-42,-44,124,new Date(date*86400000).toISOString().slice(0,10),12,{ink:'#676477'});}
  tasks.forEach((t,i)=>{const y=heights.slice(0,i).reduce((a,b)=>a+b,0);d.text(0,y,294,t.label,17);const th=d.objects.at(-1).h;if(t.owner)d.text(0,y+th+10,294,t.owner.slice(0,100),12,{ink:'#676477'});
    d.shape('round',left+(t.a-min)/span*w,y+5,Math.max(4,(t.b-t.a+1)/span*w),40,'',{fill:COLORS[i%6],stroke:'none'});
    d.text(left,y+54,w,`${new Date(t.a*86400000).toISOString().slice(0,10)} → ${new Date(t.b*86400000).toISOString().slice(0,10)}`,12,{ink:'#676477'});});return d.finish();
}

// Only localize the built-in templates. Never transform an existing board.
const presetKey = preset => preset.objects[0].group;
async function loadPresets(){
  const load = async path => {
    const response = await fetch(path);
    if(!response.ok)throw Error(tr('Could not load templates.','Не удалось загрузить шаблоны.'));
    return response.json();
  };
  const [presets, strings] = await Promise.all([
    load('/presets.json'),
    lang==='ru' ? load('/presets.ru.json') : null
  ]);
  if(strings){
    for(const preset of presets){
      const labels = strings[presetKey(preset)];
      if(!labels)continue;
      preset.title = labels.title;
      preset.detail = labels.detail;
      for(const object of preset.objects){
        if(Object.hasOwn(labels.text,object.id))object.text=labels.text[object.id];
      }
    }
  }
  return presets;
}

export function initStudio({store,canvas,toast,fit,onTool,parseDelimited,projectTools={}}){
  let presets=[],icons={},selectedPreset=null,previousFocus,tab='templates',pending=false;
  const panel=el('aside','studio-panel');panel.id='studio';panel.hidden=true;panel.setAttribute('aria-label',tr('Board library','Библиотека доски'));
  const header=el('header','studio-head'),heading=el('h2','',tr('Add to board','Добавить на доску')),dismiss=btn(tr('Close','Закрыть'),close,'studio-close');header.append(heading,dismiss);
  const tabs=el('nav','studio-tabs');tabs.setAttribute('aria-label',tr('Library sections','Разделы библиотеки'));const body=el('div','studio-body'),footer=el('div','studio-footer');footer.hidden=true;panel.append(header,tabs,body,footer);document.body.append(panel);
  const error=()=>{const p=el('p','studio-error');p.setAttribute('role','alert');return p;};
  for(const[id,title]of[['templates',tr('Templates','Шаблоны')],['projects',tr('Product & projects','Продукт и проекты')],['shapes',tr('Shapes & icons','Фигуры и иконки')],['data',tr('From data','По своим данным')]]){const n=btn(title,()=>show(id));n.dataset.tab=id;tabs.append(n);}
  const loading=Promise.all([
    loadPresets(),
    fetch('/tabler.json').then(r=>r.json()).catch(()=>({}))
  ]).then(([p,i])=>{presets=p;icons=i;});
  loading.catch(()=>{});
  function protectDraft(event){
    if(panel.hidden||tab!=='data')return;
    const fields=body.querySelectorAll('#studio-data-form input, #studio-data-form textarea');
    if([...fields].some(field=>field.value!==field.defaultValue))event.preventDefault();
  }
  window.addEventListener('meluet-before-language-change',protectDraft);
  function close(){panel.hidden=true;previousFocus?.focus();document.getElementById('templates-open')?.setAttribute('aria-expanded','false');}
  async function show(name='templates'){
    if(panel.hidden)previousFocus=document.activeElement;panel.hidden=false;tab=name;
    document.getElementById('templates-open')?.setAttribute('aria-expanded','true');tabs.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.tab===name)));
    footer.replaceChildren();footer.hidden=true;body.replaceChildren(el('p','studio-loading',tr('Loading library…','Загружаем библиотеку…')));
    body.scrollTop=0;
    if(name==='materials')return;
    if(name==='projects'){
      body.replaceChildren();
      showProjects({body,footer,insert,close,tools:projectTools,toast,canvas});
      return;
    }
    try{await loading;if(panel.hidden||tab!==name)return;body.replaceChildren();if(name==='templates')gallery();else if(name==='shapes')shapes();else editor();}
    catch(e){body.replaceChildren(el('p','studio-error',e.message),btn(tr('Try again','Попробовать ещё раз'),()=>location.reload()));}
  }
  function origin(objects){const state=store.getState(),nodes=Object.values(state?.objects||{}).filter(o=>!['edge','layer'].includes(o.type));if(!nodes.length){const p=canvas.center(),b=objectBounds(objects);return{x:p.x-b.w/2,y:p.y-b.h/2};}const b=objectBounds(nodes);return{x:b.x+b.w+150,y:b.y};}
  async function insert(objects){
    if(pending)return;if(!store.getState())throw Error(tr('Wait for the board to connect.','Дождитесь подключения к доске.'));if(objects.length>1000)throw Error(tr('Add up to 1,000 objects at a time.','Слишком много объектов для одного действия.'));
    if(objects.some(o=>!['edge','layer'].includes(o.type)&&(o.w>10000||o.h>10000)))throw Error(tr('This diagram is too large. Split your data into smaller diagrams.','Схема слишком большая. Разделите данные на несколько схем.'));
    const state=store.getState();if(Object.keys(state.objects).length+objects.length>3000)throw Error(tr('A board can hold up to 3,000 objects.','На доске допускается до 3000 объектов.'));
    const copies=copyObjects(objects,origin(objects));pending=true;
    try{await store.send({type:'batch',revision:state.revision,changes:copies.map(object=>({action:'create',object}))});
      onTool?.('select');canvas.select((tab==='projects'||tab==='materials')?null:copies.filter(o=>!['edge','layer'].includes(o.type)&&o.shape!=='frame').map(o=>o.id));close();fit();toast(tr('Added to the board. Edit each item or undo the whole change in one step.','Добавлено на доску. Можно изменить каждый элемент или отменить одним действием.'));}
    finally{pending=false;}
  }
  function gallery(){
    const layout=el('div','studio-gallery'),list=el('div','studio-list'),detail=el('section','studio-detail');layout.append(list,detail);body.append(layout);
    const search=el('input');search.type='search';search.placeholder=tr('Search templates','Найти шаблон');search.setAttribute('aria-label',tr('Search templates','Найти шаблон'));list.append(search);
    const choices=el('div','studio-choices');list.append(choices);
    function select(p){selectedPreset=p;choices.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.preset===presetKey(p))));detail.replaceChildren();
      const title=el('h3','',p.title),desc=el('p','studio-help',p.detail),preview=el('div','studio-preview');preview.append(previewSVG(p.objects,icons));
      const notice=el('p','studio-help',tr('The template will appear next to your work. You can edit each item.','Добавится рядом с вашей работой. Каждый элемент можно редактировать.')),err=error(),add=btn(tr('Add template','Добавить шаблон'),async()=>{add.disabled=true;try{await insert(p.objects);}catch(e){err.textContent=e.message;toast(e.message);}finally{add.disabled=false;}},'studio-primary');add.dataset.testid='preset-add';
      detail.append(title,desc,preview,notice,err);footer.replaceChildren(add);footer.hidden=false;}
    function render(){choices.replaceChildren();const term=search.value.trim().toLocaleLowerCase(locale);
      const found=presets.filter(p=>(p.title+' '+p.detail).toLocaleLowerCase(locale).includes(term));
      for(const p of found){const b=btn('',()=>select(p),'studio-preset');b.dataset.title=p.title;b.dataset.preset=presetKey(p);b.append(el('strong','',p.title),el('span','',p.detail));choices.append(b);}
      if(!found.length){choices.append(el('p','studio-help',tr('No matching templates. Try another search.','Нет подходящих шаблонов. Попробуйте другое слово.')));detail.replaceChildren();footer.hidden=true;}
      else select(found.includes(selectedPreset)?selectedPreset:found[0]);}
    search.oninput=render;render();
  }
  function shapes(){
    const filters=el('div','studio-filters'),search=el('input');search.type='search';search.placeholder=tr('Search shapes and icons','Найти фигуру или иконку');search.setAttribute('aria-label',tr('Search shapes and icons','Найти фигуру или иконку'));
    const category=el('select');category.setAttribute('aria-label',tr('Shape type','Вид фигуры'));for(const[k,v]of[['',tr('All shapes','Все фигуры')],...CATEGORIES])category.add(new Option(v,k));filters.append(search,category);body.append(filters);
    const grid=el('div','studio-shapes'),count=el('p','studio-help'),err=error();body.append(count,grid,err);
    function render(){grid.replaceChildren();const iconList=Object.keys(icons).map(k=>({key:'icon-'+k,label:k.replaceAll('-',' '),category:'icons',width:100,height:100}));
      const q=search.value.trim().toLocaleLowerCase(locale);
      const all=[...SHAPES,...iconList].filter(s=>(!category.value||s.category===category.value)&&
        (!q||[s.label,s.key].concat(s.aliases||[]).join(' ').toLocaleLowerCase(locale).includes(q)));
      const matches=tr(all.length===1?'1 match':all.length+' matches','Найдено: '+all.length);
      count.textContent=matches+(all.length>120?tr(' · Narrow your search to see more',' · Уточните поиск, чтобы увидеть остальные'):'');
      for(const s of all.slice(0,120)){const obj={id:uuid(),type:'shape',shape:s.key,x:0,y:0,w:s.width,h:s.height,text:defaultText(s.key),fill:'#ffffff',stroke:'#6250cf',ink:'#252431',strokeWidth:2,fontSize:16};
        if(['line','arrow','polyline','polygon','double-arrow','bent-arrow'].includes(s.key))obj.points=defaultPoints(s.key);
        if(s.key==='pie'){obj.startAngle=0;obj.endAngle=240;}
        if(s.key==='frame'){obj.fill='#faf9fd';obj.z=-10;}
        const b=btn('',async()=>{b.disabled=true;try{await insert([obj]);}catch(e){err.textContent=e.message;}finally{b.disabled=false;}},'studio-shape');b.setAttribute('aria-label',s.label);b.title=s.label;
        const sample=createShapeSVG({...obj,w:64,h:48,text:''},{icons,idPrefix:'picker-'+s.key});b.append(sample,el('span','',s.label));grid.append(b);}}
    search.oninput=render;category.onchange=render;render();
  }
  function editor(){
    const form=el('form','studio-editor'),controls=el('div','studio-data-controls'),title=el('input'),kind=el('select'),data=el('textarea'),help=el('p','studio-help'),preview=el('div','studio-preview studio-data-preview'),err=error();form.id='studio-data-form';
    title.defaultValue=tr('Team metrics','Показатели команды');title.maxLength=160;title.required=true;kind.setAttribute('aria-label',tr('Chart type','Вид схемы'));
    for(const[k,v]of[['line',tr('Line','Линии')],['bar',tr('Column','Столбцы')],['stacked',tr('Stacked column','Составные столбцы')],['area',tr('Area','Площадь')],['scatter',tr('Dot plot','Точки по этапам')],['pie',tr('Pie','Круговая диаграмма')],['kanban',tr('Kanban','Канбан')],['roadmap',tr('Roadmap','План со сроками')]])kind.add(new Option(v,k));
    controls.append(field(tr('Title','Название'),title),field(tr('Chart type','Что построить'),kind));data.rows=7;data.setAttribute('aria-label',tr('Chart data','Данные для схемы'));data.spellcheck=false;
    const samples={
      chart:tr('Month;Team A;Team B\nJanuary;24;19\nFebruary;38;27\nMarch;32;41\nApril;49;45','Месяц;Команда А;Команда Б\nЯнварь;24;19\nФевраль;38;27\nМарт;32;41\nАпрель;49;45'),
      pie:tr('Team;Share\nProduct;42\nSupport;21\nMarketing;24\nResearch;13','Направление;Доля\nПродукт;42\nПоддержка;21\nПродвижение;24\nИсследования;13'),
      kanban:tr('Column;Task;Owner\nTo do;Discuss user needs;Research\nTo do;Collect examples;Design\nIn progress;Build a prototype;Engineering\nDone;Test the hypothesis;Team','Столбец;Задача;Ответственный\nПлан;Обсудить потребности;Исследования\nПлан;Собрать примеры;Дизайн\nВ работе;Подготовить прототип;Разработка\nГотово;Проверить гипотезу;Команда'),
      roadmap:tr('Task;Start;End;Owner\nResearch;2027-01-11;2027-01-22;Product\nPrototype;2027-01-18;2027-02-05;Design\nDevelopment;2027-02-01;2027-02-26;Engineering\nLaunch;2027-03-01;2027-03-05;Team','Задача;Начало;Окончание;Ответственный\nИсследование;2027-01-11;2027-01-22;Продукт\nПрототип;2027-01-18;2027-02-05;Дизайн\nРазработка;2027-02-01;2027-02-26;Разработка\nЗапуск;2027-03-01;2027-03-05;Команда')
    };
    let output=null,timer;
    const add=el('button','studio-primary',tr('Add to board','Добавить на доску'));add.type='submit';add.setAttribute('form',form.id);add.dataset.testid='data-add';
    const reset=btn(tr('Use sample data','Взять пример'),()=>{data.value=samples[kind.value]||samples.chart;render();});
    function render(){clearTimeout(timer);err.textContent='';output=null;
      try{const rows=parseDelimited(data.value);if(!title.value.trim())throw Error(tr('Enter a title.','Добавьте название.'));
        output=kind.value==='kanban'?kanbanObjects(title.value,rows.slice(1)):kind.value==='roadmap'?roadmapObjects(title.value,rows.slice(1)):chartObjects(title.value,kind.value,rows);
        preview.replaceChildren(previewSVG(output,icons));add.disabled=false;
      }catch(e){err.textContent=e.message;add.disabled=true;preview.replaceChildren(el('p','studio-help',tr('Enter data to see a preview.','Предпросмотр появится после заполнения данных.')));}}
    kind.onchange=()=>{
      help.textContent=kind.value==='roadmap'
        ?tr('Use one row per task with columns for task, start date, end date and owner. Enter dates as YYYY-MM-DD.','Задача; начало; окончание; ответственный. Даты: ГГГГ-ММ-ДД. Каждая задача — отдельная строка.')
        :kind.value==='kanban'
          ?tr('Enter the column name, task and owner on each row. Tasks with the same column name go together.','Столбец; задача; ответственный. Одинаковые названия столбцов объединяются.')
          :tr('Paste data from Excel or CSV with headers in the first row. Use the first column for labels and the rest for numbers. Decimal commas work too.','Первый столбец — подписи, остальные — числа. Первая строка — заголовки. Вставляйте Excel или CSV; десятичная запятая поддерживается.');
      data.defaultValue=data.value=samples[kind.value]||samples.chart;render();};
    for(const n of [data,title])n.oninput=()=>{clearTimeout(timer);timer=setTimeout(render,180);};
    form.onsubmit=async e=>{e.preventDefault();render();if(!output)return;add.disabled=true;try{await insert(output);}catch(e){err.textContent=e.message;toast(e.message);}finally{add.disabled=false;}};
    const actions=el('div','studio-actions');actions.append(reset,add);form.append(controls,help,data,err,preview);body.append(form);footer.replaceChildren(actions);footer.hidden=false;kind.onchange();
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();close();}});
  return{open:show,close,update(){},insert,destroy(){
    window.removeEventListener('meluet-before-language-change',protectDraft);
    panel.remove();
  }};
}
