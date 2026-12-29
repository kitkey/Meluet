import {tr} from './i18n.js';
import {isMaterial,materialSVG} from './materials.js';
import {boxPort} from './boxports.js';
import {routeAvoiding} from './routing.js';
/** Editable vector shape vocabulary. Geometry and text are never raster assets. */
const NS='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const el=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))if(v!==undefined&&v!==null)el.setAttribute(k,String(v));return el;};
const hex=v=>/^#[0-9a-f]{6}$/i.test(v||'');
export const paint=(value,fallback)=>value==='none'?'none':hex(value)?value:fallback;
export const CATEGORIES=[['basic',tr('Basic', 'Основные')],['flow',tr('Flowcharts', 'Блок-схемы')],['uml','UML'],['bpmn','BPMN'],['erd','ERD'],['network',tr('Network', 'Сети')],['lines',tr('Lines and arrows', 'Линии и стрелки')],['icons',tr('Icons', 'Иконки')]];
// Keep both names searchable regardless of the interface language.
const groups={
 basic:[
  ['rect','Rectangle', 'Прямоугольник'],
  ['round','Rounded rectangle', 'Скруглённый блок'],
  ['ellipse','Ellipse', 'Эллипс'],
  ['diamond','Diamond', 'Ромб'],
  ['triangle','Triangle', 'Треугольник'],
  ['pentagon','Pentagon', 'Пятиугольник'],
  ['hexagon','Hexagon', 'Шестиугольник'],
  ['octagon','Octagon', 'Восьмиугольник'],
  ['parallelogram','Parallelogram', 'Параллелограмм'],
  ['trapezoid','Trapezoid', 'Трапеция'],
  ['document','Document', 'Документ'],
  ['cylinder','Cylinder', 'Цилиндр'],
  ['cloud','Cloud', 'Облако'],
  ['star','Star', 'Звезда'],
  ['heart','Heart', 'Сердце'],
  ['pill','Pill', 'Капсула'],
  ['frame','Frame', 'Фрейм'],
  ['label','Label', 'Подпись'],
  ['polygon','Polygon', 'Многоугольник'],
  ['pie','Pie slice', 'Сектор круга'],
  ['cross','Cross', 'Крест'],
  ['chevron','Chevron', 'Шеврон']
 ],
 flow:[
  ['process','Process', 'Процесс'],
  ['decision','Decision', 'Решение'],
  ['terminator','Start / end', 'Начало / конец'],
  ['data','Data', 'Данные'],
  ['predefined-process','Subprocess', 'Подпроцесс'],
  ['manual-input','Manual input', 'Ручной ввод'],
  ['manual-operation','Manual operation', 'Ручная операция'],
  ['multiple-documents','Multiple documents', 'Несколько документов'],
  ['database','Database', 'База данных'],
  ['delay','Delay', 'Задержка'],
  ['preparation','Preparation', 'Подготовка'],
  ['offpage','Off-page connector', 'Продолжение'],
  ['junction','Junction', 'Соединение'],
  ['stored-data','Stored data', 'Хранилище'],
  ['display','Display', 'Экран'],
  ['loop-limit','Loop limit', 'Ограничение цикла']
 ],
 uml:[
  ['uml-class','Class', 'Класс'],
  ['uml-interface','Interface', 'Интерфейс'],
  ['uml-enum','Enumeration', 'Перечисление'],
  ['uml-actor','Actor', 'Актор'],
  ['uml-use-case','Use case', 'Сценарий использования'],
  ['uml-package','Package', 'Пакет'],
  ['uml-component','Component', 'Компонент'],
  ['uml-node','Deployment node', 'Узел развёртывания'],
  ['uml-note','Note', 'Примечание'],
  ['uml-state','State', 'Состояние'],
  ['uml-initial','Initial state', 'Начальное состояние'],
  ['uml-final','Final state', 'Конечное состояние'],
  ['uml-fork','Fork', 'Разветвление'],
  ['uml-activity','Activity', 'Действие'],
  ['uml-lifeline','Lifeline', 'Линия жизни']
 ],
 bpmn:[
  ['bpmn-task','Task', 'Задача'],
  ['bpmn-subprocess','BPMN subprocess', 'Подпроцесс BPMN'],
  ['bpmn-start','Start event', 'Начальное событие'],
  ['bpmn-intermediate','Intermediate event', 'Промежуточное событие'],
  ['bpmn-end','End event', 'Конечное событие'],
  ['bpmn-message','Message', 'Сообщение'],
  ['bpmn-exclusive','Exclusive gateway', 'Исключающий шлюз'],
  ['bpmn-parallel','Parallel gateway', 'Параллельный шлюз'],
  ['bpmn-inclusive','Inclusive gateway', 'Включающий шлюз'],
  ['bpmn-event-gateway','Event-based gateway', 'Событийный шлюз'],
  ['bpmn-pool','Pool', 'Пул'],
  ['bpmn-lane','Lane', 'Дорожка'],
  ['bpmn-data-object','Data object', 'Объект данных'],
  ['bpmn-data-store','BPMN data store', 'Хранилище BPMN'],
  ['bpmn-group','BPMN group', 'Группа BPMN']
 ],
 erd:[
  ['erd-entity','Entity', 'Сущность'],
  ['erd-weak-entity','Weak entity', 'Слабая сущность'],
  ['erd-relationship','Relationship', 'Связь ERD'],
  ['erd-weak-relationship','Identifying relationship', 'Идентифицирующая связь'],
  ['erd-attribute','Attribute', 'Атрибут'],
  ['erd-key','Key attribute', 'Ключевой атрибут'],
  ['erd-multivalue','Multivalued attribute', 'Многозначный атрибут'],
  ['erd-derived','Derived attribute', 'Производный атрибут'],
  ['erd-table','Entity table', 'Таблица сущности']
 ],
 network:[
  ['network-server','Server', 'Сервер'],
  ['network-database','Network database', 'Сетевая БД'],
  ['network-router','Router', 'Маршрутизатор'],
  ['network-switch','Switch', 'Коммутатор'],
  ['network-cloud','Cloud network', 'Облачная сеть'],
  ['network-firewall','Firewall', 'Межсетевой экран'],
  ['network-desktop','Workstation', 'Рабочая станция'],
  ['network-laptop','Laptop', 'Ноутбук'],
  ['network-phone','Mobile device', 'Мобильное устройство'],
  ['network-user','Network user', 'Пользователь сети'],
  ['network-storage','Storage', 'Дисковое хранилище'],
  ['network-rack','Server rack', 'Серверная стойка']
 ],
 lines:[
  ['line','Line', 'Линия'],
  ['arrow','Arrow', 'Стрелка'],
  ['polyline','Polyline', 'Ломаная линия'],
  ['double-arrow','Double-headed arrow', 'Двусторонняя стрелка'],
  ['bent-arrow','Elbow arrow', 'Угловая стрелка']
 ]
};
export const SHAPES=Object.entries(groups).flatMap(([category,rows])=>rows.map(([key,en,ru])=>({key,label:tr(en,ru),category,width:key==='frame'||key==='bpmn-pool'?480:key==='bpmn-lane'?480:key==='uml-class'||key==='erd-table'?230:key==='uml-actor'?100:180,height:key==='frame'||key==='bpmn-pool'?300:key==='bpmn-lane'?110:key==='uml-class'||key==='erd-table'?180:key==='uml-actor'?170:key==='line'||key==='arrow'||key==='double-arrow'?48:110,aliases:[key.replaceAll('-',' '),en,ru].join(' ')})));
const BY_KEY=new Map(SHAPES.map(s=>[s.key,s]));
export function shapeDefinition(key){return BY_KEY.get(key)||{key,label:key.startsWith('icon-')?key.slice(5).replaceAll('-',' '):key,category:key.startsWith('icon-')?'icons':'basic',width:key.startsWith('icon-')?100:180,height:key.startsWith('icon-')?100:110};}
export const isPointShape=key=>['line','arrow','polyline','polygon','double-arrow','bent-arrow'].includes(key);
export function defaultPoints(key){return key==='polygon'?[[.5,.04],[.96,.4],[.8,.94],[.2,.94],[.04,.4]]:key==='polyline'||key==='bent-arrow'?[[.06,.2],[.52,.2],[.52,.8],[.94,.8]]:[[.04,.5],[.96,.5]];}
export function defaultText(key){return key.startsWith('icon-')||isPointShape(key)||['uml-actor','uml-initial','uml-final','bpmn-start','bpmn-end','bpmn-intermediate'].includes(key)?'':key==='uml-class'?tr('Class\n+ attribute: Type\n+ method()', 'Класс\n+ атрибут: Тип\n+ метод()'):key==='erd-table'?tr('Entity\nPK  id\n    name', 'Сущность\nPK  id\n    название'):shapeDefinition(key).label;}
const polygon=(p)=>'M '+p.map(v=>v.join(' ')).join(' L ')+' Z';
const paths={
 rect:'M2 2H98V98H2Z',round:'M15 2H85Q98 2 98 15V85Q98 98 85 98H15Q2 98 2 85V15Q2 2 15 2Z',
 diamond:'M50 2L98 50L50 98L2 50Z',triangle:'M50 2L98 98H2Z',pentagon:'M50 2L98 38L80 98H20L2 38Z',
 hexagon:'M25 2H75L98 50L75 98H25L2 50Z',octagon:'M30 2H70L98 30V70L70 98H30L2 70V30Z',
 parallelogram:'M22 2H98L78 98H2Z',trapezoid:'M20 2H80L98 98H2Z',
 document:'M2 2H98V83Q74 66 50 83T2 83Z',cylinder:'M2 15C2-2 98-2 98 15V85C98 102 2 102 2 85Z',
 cloud:'M20 80C-4 82-2 42 17 42C12 15 42 8 51 24C68 4 91 19 88 40C112 48 101 81 82 80Z',
 star:polygon(Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?21:48;return[50+Math.cos(a)*r,50+Math.sin(a)*r];})),
 heart:'M50 94C43 84 1 57 2 29C3 1 35-5 50 21C65-5 97 1 98 29C99 57 57 84 50 94Z',
 pill:'M26 2H74C106 2 106 98 74 98H26C-6 98-6 2 26 2Z',
 cross:'M35 2H65V35H98V65H65V98H35V65H2V35H35Z',chevron:'M2 2H70L98 50L70 98H2L30 50Z',
 'manual-input':'M2 24L98 2V98H2Z','manual-operation':'M2 2H98L78 98H22Z',
 offpage:'M2 2H98V65L50 98L2 65Z',delay:'M2 2H50C114 2 114 98 50 98H2Z',
 'stored-data':'M18 2H98Q66 50 98 98H18Q-14 50 18 2Z',display:'M20 2H80Q112 50 80 98H20L2 50Z',
 'loop-limit':'M17 2H83L98 20V98H2V20Z','uml-package':'M2 22V2H42L52 22H98V98H2Z',
 'uml-note':'M2 2H72L98 28V98H2Z','uml-node':'M2 20L20 2H98V80L80 98H2Z',
 'network-desktop':'M4 5H96V72H4ZM36 72V91H64V72M22 95H78',
 'network-laptop':'M13 5H87V75H13ZM2 94L13 75H87L98 94Z',
 'network-phone':'M25 2H75Q84 2 84 12V88Q84 98 75 98H25Q16 98 16 88V12Q16 2 25 2ZM37 10H63M43 90H57'
};
const aliases={process:'rect',decision:'diamond',terminator:'pill',data:'parallelogram',preparation:'hexagon',database:'cylinder',
 'uml-interface':'uml-class','uml-enum':'uml-class','uml-use-case':'ellipse','uml-state':'round','uml-activity':'round',
 'bpmn-task':'round','bpmn-subprocess':'round','bpmn-start':'ellipse','bpmn-intermediate':'ellipse','bpmn-end':'ellipse',
 'bpmn-exclusive':'diamond','bpmn-parallel':'diamond','bpmn-inclusive':'diamond','bpmn-event-gateway':'diamond',
 'bpmn-data-object':'uml-note','bpmn-data-store':'cylinder','bpmn-group':'round','erd-entity':'rect','erd-weak-entity':'rect',
 'erd-relationship':'diamond','erd-weak-relationship':'diamond','erd-attribute':'ellipse','erd-key':'ellipse','erd-multivalue':'ellipse','erd-derived':'ellipse',
 'erd-table':'uml-class','network-database':'cylinder','network-cloud':'cloud','network-user':'uml-actor'};
const linePath=(parent,d,attributes={})=>parent.appendChild(svg('path',{d,fill:'none','vector-effect':'non-scaling-stroke',...attributes}));
function safePoints(o){const points=Array.isArray(o.points)&&o.points.length>=2?o.points:defaultPoints(o.shape);return points.filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)).map(([x,y])=>[Math.max(0,Math.min(1,x))*100,Math.max(0,Math.min(1,y))*100]);}
function addText(root,o,w,h){
 if(!o.text)return;
 const size=Math.max(8,Math.min(160,Number(o.fontSize)||16)),padding=12;
 const cols=Math.max(1,Math.floor((w-padding*2)/(size*.56)));const lines=[];
 for(const paragraph of String(o.text).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){if(line&&Array.from(line+' '+word).length>cols){lines.push(line);line='';}for(const c of Array.from(word)){if(Array.from(line).length>=cols){lines.push(line);line='';}line+=c;}line+=' ';}lines.push(line.trimEnd());}
 const max=Math.max(1,Math.floor((h-padding*2)/(size*1.3)));if(lines.length>max){lines.length=max;lines[max-1]=lines[max-1].slice(0,-1)+'…';}
 const frame=o.shape==='frame',align=frame?'left':['left','center','right'].includes(o.align)?o.align:'center';const x=align==='left'?padding:align==='right'?w-padding:w/2;
 const text=svg('text',{x,y:frame?8+size:(h-lines.length*size*1.3)/2+size,'font-size':size,'font-family':'Segoe UI, sans-serif','text-anchor':align==='left'?'start':align==='right'?'end':'middle',fill:paint(o.ink,'#252431')});
 lines.forEach((line,i)=>{const t=svg('tspan',{x,dy:i?size*1.3:0});t.textContent=line;text.append(t);});root.append(text);
}
export function createShapeSVG(o,{icons={},includeText=false,idPrefix='shape'}={}){
 if(isMaterial(o))return materialSVG(o);
 const w=Math.max(2,Number(o.w)||180),h=Math.max(2,Number(o.h)||110),root=svg('svg',{viewBox:`0 0 ${w} ${h}`,width:w,height:h,'aria-hidden':'true'});
 const title=svg('title');title.textContent=String(o.text||shapeDefinition(o.shape||'rect').label);root.append(title);
 const g=svg('g',{transform:`scale(${w/100} ${h/100})`,fill:paint(o.fill,o.shape==='label'?'none':'#ffffff'),stroke:paint(o.stroke,'#59645e'),'stroke-width':Math.max(0,Math.min(20,Number(o.strokeWidth)??2))||0,'stroke-linejoin':'round','stroke-linecap':'round'});
 // Missing widths use two pixels; explicit zero stays zero.
 g.setAttribute('stroke-width',o.strokeWidth===undefined?2:Math.max(0,Number(o.strokeWidth)||0));
 if(o.dash||o.shape==='erd-derived'||o.shape==='bpmn-group')g.setAttribute('stroke-dasharray','7 5');
 root.append(g);const key=o.shape||'rect',kind=aliases[key]||key;
 if(key.startsWith('icon-')){
   const d=icons[key.slice(5)],nested=svg('svg',{x:10,y:10,width:80,height:80,viewBox:'0 0 24 24',fill:'none',stroke:paint(o.stroke,paint(o.ink,'#252431')),'stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round'});
   if(typeof d==='string'&&d.length<100000&&/^[MmZzLlHhVvCcSsQqTtAaEe0-9+.,\s-]+$/.test(d))nested.append(svg('path',{d}));
   else nested.append(svg('path',{d:'M5 5h14v14H5zM8 16l3-4 3 2 2-3'}));
   g.setAttribute('stroke','none');g.append(nested);
 }else if(isPointShape(key)){
   const points=safePoints(o),closed=key==='polygon';const path=svg('path',{d:'M '+points.map(p=>p.join(' ')).join(' L ')+(closed?' Z':''),fill:closed?paint(o.fill,'#ffffff'):'none','vector-effect':'non-scaling-stroke'});g.append(path);
   if(['arrow','double-arrow','bent-arrow'].includes(key)){
     const id=String(idPrefix).replace(/[^a-zA-Z0-9_-]/g,'')+'-tip';const defs=svg('defs');const m=svg('marker',{id,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto-start-reverse'});m.append(svg('path',{d:'M0 0L10 5L0 10Z',fill:paint(o.stroke,'#59645e'),stroke:'none'}));defs.append(m);root.prepend(defs);path.setAttribute('marker-end',`url(#${id})`);if(key==='double-arrow')path.setAttribute('marker-start',`url(#${id})`);
   }
 }else if(kind==='ellipse'||['uml-initial','uml-final','junction'].includes(kind)){
   g.append(svg('ellipse',{cx:50,cy:50,rx:47,ry:47,'vector-effect':'non-scaling-stroke',...(kind==='uml-initial'?{fill:paint(o.stroke,'#252431')}:{})}));
 }else if(kind==='frame'||kind==='label'){
   if(kind==='frame')g.append(svg('rect',{x:1,y:1,width:98,height:98,rx:1,'vector-effect':'non-scaling-stroke'}));
 }else if(kind==='pie'){
   const start=Number(o.startAngle)||0,end=o.endAngle===undefined?270:Number(o.endAngle);let span=end-start;while(span<0)span+=360;
   if(span>=359.999)g.append(svg('ellipse',{cx:50,cy:50,rx:47,ry:47,'vector-effect':'non-scaling-stroke'}));
   else{const a=start*Math.PI/180,b=end*Math.PI/180;g.append(svg('path',{d:`M50 50L${50+47*Math.cos(a)} ${50+47*Math.sin(a)}A47 47 0 ${span>180?1:0} 1 ${50+47*Math.cos(b)} ${50+47*Math.sin(b)}Z`,'vector-effect':'non-scaling-stroke'}));}
 }else if(kind==='uml-actor'){
   g.setAttribute('fill','none');g.append(svg('ellipse',{cx:50,cy:17,rx:13,ry:14,'vector-effect':'non-scaling-stroke'}));linePath(g,'M50 31V68M20 43H80M50 68L23 96M50 68L77 96');
 }else if(kind==='uml-fork')g.append(svg('rect',{x:2,y:35,width:96,height:30,fill:paint(o.stroke,'#252431')}));
 else if(kind==='uml-lifeline'){g.append(svg('rect',{x:12,y:2,width:76,height:26,'vector-effect':'non-scaling-stroke'}));linePath(g,'M50 28V98',{'stroke-dasharray':'5 5'});}
 else if(['bpmn-pool','bpmn-lane'].includes(kind)){g.append(svg('rect',{x:1,y:1,width:98,height:98,'vector-effect':'non-scaling-stroke'}));linePath(g,'M12 1V99');if(kind==='bpmn-pool')linePath(g,'M12 34H99M12 66H99');}
 else if(kind==='bpmn-message'){g.append(svg('rect',{x:2,y:15,width:96,height:70,'vector-effect':'non-scaling-stroke'}));linePath(g,'M2 15L50 52L98 15M2 85L35 48M98 85L65 48');}
 else if(kind==='uml-component'){g.append(svg('rect',{x:12,y:2,width:86,height:96,'vector-effect':'non-scaling-stroke'}));g.append(svg('rect',{x:2,y:23,width:22,height:18,'vector-effect':'non-scaling-stroke'}));g.append(svg('rect',{x:2,y:58,width:22,height:18,'vector-effect':'non-scaling-stroke'}));}
 else if(['network-server','network-rack','network-storage','network-switch','network-firewall','network-router'].includes(kind)){
   if(kind==='network-router'){g.append(svg('ellipse',{cx:50,cy:50,rx:47,ry:42,'vector-effect':'non-scaling-stroke'}));linePath(g,'M18 50H82M50 18V82M18 50L30 40M18 50L30 60M82 50L70 40M82 50L70 60');}
   else{g.append(svg('rect',{x:6,y:3,width:88,height:94,rx:4,'vector-effect':'non-scaling-stroke'}));for(const y of[31,63])linePath(g,`M6 ${y}H94`);for(const y of[18,47,80]){g.append(svg('circle',{cx:18,cy:y,r:3,'vector-effect':'non-scaling-stroke'}));linePath(g,`M35 ${y}H80`);}if(kind==='network-firewall')for(const [x,a,b]of[[35,3,31],[65,31,63],[35,63,97]])linePath(g,`M${x} ${a}V${b}`);}
 }else{
   const path=kind==='rect'&&(o.stroke==='none'||o.strokeWidth===0)?'M0 0H100V100H0Z':paths[kind]||paths.rect;g.append(svg('path',{d:path,'vector-effect':'non-scaling-stroke'}));
 }
 if(kind==='cylinder')linePath(g,'M2 15C2 32 98 32 98 15');
 if(kind==='uml-class'){linePath(g,'M2 29H98M2 63H98');}
 if(key==='predefined-process'){linePath(g,'M14 2V98M86 2V98');}
 if(key==='multiple-documents'){g.replaceChildren(svg('path',{d:'M10 2H98V72Q78 58 57 72T10 72Z','vector-effect':'non-scaling-stroke'}),svg('path',{d:'M2 13H90V85Q68 71 46 85T2 85Z','vector-effect':'non-scaling-stroke'}));}
 if(key==='uml-note'||key==='bpmn-data-object')linePath(g,'M72 2V28H98');
 if(kind==='uml-node')linePath(g,'M2 20H80L98 2M80 20V98');
 if(key==='uml-final'||key==='bpmn-intermediate'||key==='erd-multivalue')g.append(svg('ellipse',{cx:50,cy:50,rx:38,ry:38,fill:key==='uml-final'?paint(o.stroke,'#252431'):'none','vector-effect':'non-scaling-stroke'}));
 if(key==='bpmn-end')g.firstElementChild?.setAttribute('stroke-width',4);
 if(key==='bpmn-exclusive')linePath(g,'M34 34L66 66M34 66L66 34');
 if(key==='bpmn-parallel')linePath(g,'M50 30V70M30 50H70');
 if(key==='bpmn-inclusive')g.append(svg('ellipse',{cx:50,cy:50,rx:19,ry:19,fill:'none','vector-effect':'non-scaling-stroke'}));
 if(key==='bpmn-event-gateway')g.append(svg('path',{d:'M50 27L72 43L63 70H37L28 43Z',fill:'none','vector-effect':'non-scaling-stroke'}));
 if(key==='bpmn-subprocess'){g.append(svg('rect',{x:43,y:79,width:14,height:14,fill:'none','vector-effect':'non-scaling-stroke'}));linePath(g,'M50 82V90M46 86H54');}
 if(key==='erd-weak-entity')g.append(svg('rect',{x:8,y:8,width:84,height:84,fill:'none','vector-effect':'non-scaling-stroke'}));
 if(key==='erd-weak-relationship')g.append(svg('path',{d:'M50 11L89 50L50 89L11 50Z',fill:'none','vector-effect':'non-scaling-stroke'}));
 if(key==='erd-key')linePath(g,'M25 68H75');
 if(includeText)addText(root,o,w,h);
 return root;
}
function anchor(o,target){const w=o.w||182,h=o.h||118,c={x:o.x+w/2,y:o.y+h/2},a=(Number(o.rotation)||0)*Math.PI/180;const dx=target.x-c.x,dy=target.y-c.y,x=Math.cos(a)*dx+Math.sin(a)*dy,y=-Math.sin(a)*dx+Math.cos(a)*dy;let k;const key=aliases[o.shape]||o.shape;if(key==='ellipse'||key==='pill')k=1/Math.sqrt((x/(w/2+5))**2+(y/(h/2+5))**2||1);else if(key==='diamond')k=1/(Math.abs(x)/(w/2+5)+Math.abs(y)/(h/2+5)||1);else k=1/Math.max(Math.abs(x)/(w/2+5),Math.abs(y)/(h/2+5),.001);return{x:c.x+Math.cos(a)*x*k-Math.sin(a)*y*k,y:c.y+Math.sin(a)*x*k+Math.cos(a)*y*k};}
export function connectorGeometry(edge,objects){
 const list=objects instanceof Map?objects:new Map((Array.isArray(objects)?objects:Object.values(objects||{})).map(o=>[o.id,o]));
 const a=list.get(edge.from),b=list.get(edge.to);if(!a||!b)return null;
 if(edge.route==='avoid')return routeAvoiding(edge,list,anchor,objects);
 const ac={x:a.x+(a.w||182)/2,y:a.y+(a.h||118)/2},bc={x:b.x+(b.w||182)/2,y:b.y+(b.h||118)/2};
 const port=(node,side,other)=>{
   const pt=boxPort(node,side)?.point;
   if(!pt)return anchor(node,other);
   // Rounded mind-map nodes have a two-unit inset in the 100-unit SVG viewbox.
   if(node.shape==='round'&&'mindParent' in node&&!node.rotation&&side.offset>=.15&&side.offset<=.85){
     if(side.side==='left')pt.x+=.02*node.w;
     if(side.side==='right')pt.x-=.02*node.w;
   }
   return pt;
 };
 const p=port(a,edge.fromPort,bc),q=port(b,edge.toPort,ac),mx=(p.x+q.x)/2,my=(p.y+q.y)/2;
 let d=`M${p.x} ${p.y}L${q.x} ${q.y}`,label={x:mx,y:my},extents=[p,q];
 if(edge.route==='elbow')d=Math.abs(q.x-p.x)>=Math.abs(q.y-p.y)?`M${p.x} ${p.y}H${mx}V${q.y}H${q.x}`:`M${p.x} ${p.y}V${my}H${q.x}V${q.y}`;
 if(edge.route==='curve'&&b.mindParent===a.id&&edge.curveOffset==null&&
    ['left','right'].includes(edge.fromPort?.side)&&['left','right'].includes(edge.toPort?.side)){
   d=`M${p.x} ${p.y}C${mx} ${p.y} ${mx} ${q.y} ${q.x} ${q.y}`;
 }else if(edge.route==='curve'){
   const dx=q.x-p.x,dy=q.y-p.y,length=Math.hypot(dx,dy)||1,bend=Number.isFinite(edge.curveOffset)?Math.max(-2000,Math.min(2000,edge.curveOffset)):Math.max(42,Math.min(145,length*.22));
   const ox=-dy/length*bend,oy=dx/length*bend;
   const c1={x:p.x+dx*.32+ox,y:p.y+dy*.32+oy},c2={x:q.x-dx*.32+ox,y:q.y-dy*.32+oy};
   d=`M${p.x} ${p.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${q.x} ${q.y}`;
   label={x:mx+.75*ox,y:my+.75*oy};extents=[p,q,c1,c2];
 }
 const xs=extents.map(p=>p.x),ys=extents.map(p=>p.y);
 return{d,p,q,label,bounds:{x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)}};
}
