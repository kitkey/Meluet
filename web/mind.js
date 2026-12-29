import {tr} from './i18n.js';
/** Text → editable two-sided tree. No API dependencies beyond atomic board batch. */
import {createShapeSVG,connectorGeometry} from './shapes.js';
const NS='http://www.w3.org/2000/svg',PALETTE=['#6250cf','#168b88','#b77628','#ae5275','#477fba'];
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
const button=(text,fn,cls='')=>{const n=el('button',cls,text);n.type='button';n.onclick=fn;return n;};
const svg=(tag,a={})=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(a))n.setAttribute(k,String(v));return n;};
export const EXAMPLE=tr('Product launch\n  Understand the users\n    Interview customers\n    Identify the main problem\n  Make setup easier\n    Test the first launch\n    Write helpful tips\n  Coordinate the team\n    Assign tasks\n    Agree on deadlines\n  Review the launch\n    Gather feedback\n    Decide what to do next', 'Запуск удобного продукта\n  Понять людей\n    Поговорить с пользователями\n    Найти главную проблему\n  Сделать понятным\n    Проверить первый запуск\n    Написать простые подсказки\n  Работать вместе\n    Распределить задачи\n    Согласовать ближайшие сроки\n  Проверить результат\n    Собрать обратную связь\n    Выбрать следующий шаг');

export function parseOutline(source){
 if(typeof source!=='string'||source.length>40000)throw Error(tr('Limit the outline to 40,000 characters.', 'Текст должен быть не длиннее 40 000 символов.'));
 const nodes=[],stack=[];
 for(const [index,line]of source.replace(/\r\n?/g,'\n').split('\n').entries()){
  if(!line.trim())continue;const indent=line.match(/^[ \t]*/)[0];let depth=0,spaces=0;
  for(const char of indent){if(char==='\t'){if(spaces%2)throw Error(tr(`Line ${index+1} needs an even number of spaces before a tab.`, `Строка ${index+1}: перед Tab нужно чётное число пробелов.`));depth+=spaces/2+1;spaces=0;}else spaces++;}
  if(spaces%2)throw Error(tr(`Line ${index+1} needs two spaces or one tab per level.`, `Строка ${index+1}: для уровня используйте два пробела или Tab.`));depth+=spaces/2;
  const label=line.slice(indent.length).trim();
  if(label.length>500)throw Error(tr(`Shorten the node on line ${index+1} to 500 characters or fewer.`, `Строка ${index+1}: сократите узел до 500 символов.`));
  if(nodes.length>=100)throw Error(tr('A mind map can contain up to 100 nodes. Split the outline into smaller maps.', 'В одной карте допускается до 100 узлов. Разделите текст на несколько карт.'));
  if(depth>12)throw Error(tr('A mind map can be up to 12 levels deep.', 'Глубина карты — до 12 уровней.'));
  if(!nodes.length&&depth!==0)throw Error(tr('Start with an unindented root node on the first line.', 'Первая строка — главный узел без отступа.'));
  if(nodes.length&&depth===0)throw Error(tr(`A mind map has one root. Indent line ${index+1} to make it a branch.`, `Строка ${index+1}: у карты один главный узел. Добавьте отступ для ветки.`));
  if(depth>stack.length)throw Error(tr(`Line ${index+1} skips a level. Reduce the indent or add a parent node.`, `Строка ${index+1}: пропущен родительский уровень.`));
  const node={key:String(nodes.length),label,depth,children:[],line:index+1};
  if(depth){const parent=stack[depth-1];if(!parent)throw Error(tr(`No parent node found for line ${index+1}.`, `Строка ${index+1}: не найден родитель.`));parent.children.push(node);node.parent=parent.key;}
  stack.length=depth;stack.push(node);nodes.push(node);
 }
 if(!nodes.length)throw Error(tr('Enter a root node and indent the branches below it.', 'Добавьте главный узел и ветки с отступами.'));
 return{root:nodes[0],nodes};
}

function wrap(text,measure,max=202){
 const lines=[];let current='';
 for(const word of text.split(/\s+/)){
  if(current&&measure(current+' '+word)<=max){current+=' '+word;continue;}
  if(current)lines.push(current);current='';
  for(const char of word){if(current&&measure(current+char)>max){lines.push(current);current='';}current+=char;}
 }if(current)lines.push(current);return lines;
}

export function layoutMind(source,{prefix='mind',measure=s=>s.length*9.5}={}){
 const{root,nodes}=parseOutline(source),gap=28,width=244,rootWidth=280,step=344;
 for(const n of nodes){n.lines=wrap(n.label,measure,n===root?230:202);n.w=n===root?rootWidth:width;n.h=Math.max(68,n.lines.length*23+34);}
 function size(n){for(const c of n.children)size(c);n.extent=Math.max(n.h,n.children.reduce((v,c)=>v+c.extent,0)+Math.max(0,n.children.length-1)*gap);}
 size(root);const sides={left:[],right:[]},height={left:0,right:0};
 for(const n of root.children){const side=height.right<=height.left?'right':'left';n.side=side;sides[side].push(n);height[side]+=n.extent+gap;}
 root.x=-rootWidth/2;root.y=-root.h/2;
 function place(n,side,top){n.side=side;n.x=side==='right'?rootWidth/2+100+(n.depth-1)*step:-rootWidth/2-100-width-(n.depth-1)*step;n.y=top+n.extent/2-n.h/2;
  const total=n.children.reduce((v,c)=>v+c.extent,0)+Math.max(0,n.children.length-1)*gap;let y=top+(n.extent-total)/2;
  for(const c of n.children){place(c,side,y);y+=c.extent+gap;}}
 for(const side of ['left','right']){const total=sides[side].reduce((v,c)=>v+c.extent,0)+Math.max(0,sides[side].length-1)*gap;let top=-total/2;for(const n of sides[side]){place(n,side,top);top+=n.extent+gap;}}
 const id=n=>prefix+'_'+n.key,objects=[];
 for(const n of nodes){let branch=n;while(branch.depth>1)branch=nodes[Number(branch.parent)];const index=root.children.indexOf(branch),color=n===root?'#6250cf':PALETTE[Math.max(0,index)%PALETTE.length];
  objects.push({id:id(n),mindParent:n.parent===undefined?'':prefix+'_'+n.parent,mindCollapsed:false,type:'shape',shape:'round',x:n.x,y:n.y,w:n.w,h:n.h,text:n.lines.join('\n'),fill:n===root?'#eee9fc':'#ffffff',stroke:color,ink:'#252431',fontSize:16,strokeWidth:n===root?2:1.5,align:'center',z:1});
  if(n.parent!==undefined)objects.push({id:prefix+'_edge_'+n.key,type:'edge',from:prefix+'_'+n.parent,to:id(n),route:'elbow',arrow:'none',stroke:color,strokeWidth:2,z:0});
 }
 const xmin=Math.min(...nodes.map(n=>n.x)),ymin=Math.min(...nodes.map(n=>n.y)),xmax=Math.max(...nodes.map(n=>n.x+n.w)),ymax=Math.max(...nodes.map(n=>n.y+n.h));
 if(xmax-xmin>10000||ymax-ymin>10000)throw Error(tr('The mind map is too large. Split it into smaller maps.', 'Карта слишком широкая или высокая. Разделите её на несколько карт.'));
 return{objects,bounds:{x:xmin,y:ymin,w:xmax-xmin,h:ymax-ymin},nodes: nodes.length,rootId:id(root),left: sides.left.length,right:sides.right.length};
}

export function mindPreview(layout){
 const b=layout.bounds,root=svg('svg',{viewBox:`${b.x-24} ${b.y-24} ${b.w+48} ${b.h+48}`,role:'img','aria-label':tr('Mind map with branches on both sides', 'Карта с ветвями слева и справа')}),objects=Object.fromEntries(layout.objects.map(o=>[o.id,o]));
 for(const o of layout.objects.filter(o=>o.type==='edge')){const g=connectorGeometry(o,objects);if(g)root.append(svg('path',{d:g.d,fill:'none',stroke:o.stroke,'stroke-width':2}));}
 for(const o of layout.objects.filter(o=>!['edge','layer'].includes(o.type))){const s=createShapeSVG(o,{includeText:true,idPrefix:'mind-preview-'+o.id});s.setAttribute('x',o.x);s.setAttribute('y',o.y);root.append(s);}
 return root;
}

export function initMind({store,canvas,toast=()=>{},fit=()=>{},onTool=()=>{},autoButton=true}={}){
 if(!store||!canvas)throw Error('initMind needs store and canvas');
 let layout=null,busy=false,previousFocus,timer,previewZoom=1;
 const id='mind-'+crypto.randomUUID().slice(0,8),panel=el('aside','mind-panel');panel.id=id;panel.hidden=true;panel.setAttribute('aria-label',tr('Create a mind map from text', 'Карта мыслей из текста'));
 const head=el('header','mind-head');head.append(el('h2','',tr('Mind map', 'Карта мыслей')),button(tr('Close', 'Закрыть'),close,'mind-close'));
 const body=el('div','mind-body'),form=el('div','mind-input'),label=el('label','',tr('Outline', 'Текст с ветками')),textarea=el('textarea');textarea.id=id+'-text';textarea.value=EXAMPLE;textarea.spellcheck=false;textarea.maxLength=40000;label.htmlFor=textarea.id;
 const hint=el('p','mind-help',tr('Start with the central idea. Indent each level with two spaces or a tab. Press Ctrl+Enter to add the map.', 'Первая строка — центр. Каждые два пробела или Tab при вставке — следующий уровень. Ctrl+Enter добавит карту.'));hint.id=id+'-hint';textarea.setAttribute('aria-describedby',hint.id);
 const error=el('p','mind-error');error.setAttribute('role','alert');
 const preview=el('section','mind-preview-area'),summary=el('p','mind-summary');summary.setAttribute('aria-live','polite');const drawing=el('div','mind-preview'),previewTools=el('div','mind-preview-tools');
 function zoom(value){previewZoom=value;const view=drawing.querySelector('svg');drawing.classList.toggle('is-zoomed',value>1);if(view){view.style.width=value*100+'%';view.style.maxHeight=value>1?'none':'';}}
 previewTools.append(button(tr('Fit', 'По размеру'),()=>zoom(1)),button(tr('Zoom in', 'Крупнее'),()=>zoom(Math.min(4,previewZoom*2))),button(tr('Zoom out', 'Мельче'),()=>zoom(Math.max(1,previewZoom/2))));preview.append(summary,previewTools,drawing);
 const example=button(tr('Insert example', 'Вставить пример'),()=>{textarea.value=EXAMPLE;render();textarea.focus();},'mind-example');form.append(label,hint,textarea,error,example);body.append(form,preview);
 const footer=el('footer','mind-footer'),detail=el('p','',tr('Move any node and its connections follow. You can undo the entire insertion in one step.', 'Узлы можно двигать отдельно. Связи следуют за ними. Вся вставка отменяется одним действием.')),add=button(tr('Add mind map', 'Добавить карту'),insert,'mind-primary');footer.append(detail,add);panel.append(head,body,footer);document.body.append(panel);
 const launcher=button(tr('Mind map', 'Карта мыслей'),open,'mind-launcher tray');launcher.setAttribute('aria-controls',id);launcher.setAttribute('aria-expanded','false');launcher.title=tr('Mind map from text · Alt+M', 'Карта мыслей из текста · Alt+M');if(autoButton)document.body.append(launcher);
 const measureCanvas=document.createElement('canvas'),ctx=measureCanvas.getContext('2d');ctx.font='16px "Segoe UI",sans-serif';
 function render(){clearTimeout(timer);error.textContent='';layout=null;
  try{layout=layoutMind(textarea.value,{prefix:'mind_preview',measure:s=>ctx.measureText(s).width});drawing.replaceChildren(mindPreview(layout));zoom(previewZoom);summary.textContent=tr(`${layout.nodes} ${layout.nodes===1?'node':'nodes'} · ${layout.left} on the left · ${layout.right} on the right`, `${layout.nodes} узлов · ${layout.left} ветки слева · ${layout.right} справа`);add.disabled=busy;}
  catch(e){error.textContent=e.message;add.disabled=true;summary.textContent=tr('Check the indentation', 'Проверьте отступы');drawing.replaceChildren(el('p','mind-help',tr('A preview will appear once you fix the outline.', 'Предпросмотр появится после исправления текста.')));}}
 function open(){previousFocus=document.activeElement;panel.hidden=false;launcher.setAttribute('aria-expanded','true');render();textarea.focus({preventScroll:true});}
 function close(){panel.hidden=true;launcher.setAttribute('aria-expanded','false');previousFocus?.focus();}
 async function insert(){
  if(busy)return;render();if(!layout)return;const state=store.getState();if(!state){error.textContent=tr('Wait for the board to connect.', 'Дождитесь подключения к доске.');return;}
  if(Object.keys(state.objects).length+layout.objects.length>3000){error.textContent=tr('A board can hold up to 3,000 objects. Split your work across multiple boards.', 'На доске допускается до 3000 объектов. Разделите работу на несколько досок.');return;}
  const boxes=Object.values(state.objects).filter(o=>!['edge','layer'].includes(o.type)).map(o=>{const a=(o.rotation||0)*Math.PI/180,w=Math.abs(Math.cos(a))*o.w+Math.abs(Math.sin(a))*o.h,h=Math.abs(Math.sin(a))*o.w+Math.abs(Math.cos(a))*o.h;return{x:o.x+o.w/2-w/2,y:o.y+o.h/2-h/2,w,h};});
  const origin=boxes.length?{x:Math.max(...boxes.map(o=>o.x+o.w))+140,y:Math.min(...boxes.map(o=>o.y))}:{x:canvas.center().x-layout.bounds.w/2,y:canvas.center().y-layout.bounds.h/2};
  const ids=new Map(layout.objects.map(o=>[o.id,crypto.randomUUID()])),objects=layout.objects.map(o=>o.type==='edge'?{...o,id:ids.get(o.id),from:ids.get(o.from),to:ids.get(o.to)}:{...o,id:ids.get(o.id),mindParent:o.mindParent?ids.get(o.mindParent):'',x:o.x+origin.x-layout.bounds.x,y:o.y+origin.y-layout.bounds.y});
  busy=true;add.disabled=true;try{await store.send({type:'batch',revision:state.revision,changes:objects.map(object=>({action:'create',object}))});onTool('select');canvas.select(ids.get(layout.rootId));close();fit();toast(tr('Mind map added. You can edit each node and connection.', 'Карта добавлена. Все узлы и связи редактируются.'));}
  catch(e){error.textContent=e.message||tr('Could not add the mind map. Refresh the preview and try again.', 'Не удалось добавить карту. Обновите предпросмотр и повторите.');toast(error.textContent);}
  finally{busy=false;add.disabled=false;}
 }
 textarea.oninput=()=>{clearTimeout(timer);add.disabled=true;timer=setTimeout(render,160);};
 const key=e=>{if(e.altKey&&e.code==='KeyM'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();panel.hidden?open():close();}else if(!panel.hidden&&e.key==='Escape'){e.preventDefault();close();}else if(!panel.hidden&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();insert();}};document.addEventListener('keydown',key);
 return{open,close,insert,element:panel,button:launcher,destroy(){clearTimeout(timer);document.removeEventListener('keydown',key);panel.remove();launcher.remove();}};
}
