import {initPresentationView} from './presentview.js';
import {visibleObjects} from './layers.js';
// Generated from mind.js and present.js by live26.py. Use the individual sources to edit.
import {createShapeSVG,connectorGeometry} from './shapes.js';
export const initMind=(()=>{
/** Text → editable two-sided tree. No API dependencies beyond atomic board batch. */
const NS='http://www.w3.org/2000/svg',PALETTE=['#6250cf','#168b88','#b77628','#ae5275','#477fba'];
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
const button=(text,fn,cls='')=>{const n=el('button',cls,text);n.type='button';n.onclick=fn;return n;};
const svg=(tag,a={})=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(a))n.setAttribute(k,String(v));return n;};
const EXAMPLE='Запуск удобного продукта\n  Понять людей\n    Поговорить с пользователями\n    Найти главную проблему\n  Сделать понятным\n    Проверить первый запуск\n    Написать простые подсказки\n  Работать вместе\n    Распределить задачи\n    Согласовать ближайшие сроки\n  Проверить результат\n    Собрать обратную связь\n    Выбрать следующий шаг';

function parseOutline(source){
 if(typeof source!=='string'||source.length>40000)throw Error('Текст должен быть не длиннее 40 000 символов.');
 const nodes=[],stack=[];
 for(const [index,line]of source.replace(/\r\n?/g,'\n').split('\n').entries()){
  if(!line.trim())continue;const indent=line.match(/^[ \t]*/)[0];let depth=0,spaces=0;
  for(const char of indent){if(char==='\t'){if(spaces%2)throw Error(`Строка ${index+1}: перед Tab нужно чётное число пробелов.`);depth+=spaces/2+1;spaces=0;}else spaces++;}
  if(spaces%2)throw Error(`Строка ${index+1}: для уровня используйте два пробела или Tab.`);depth+=spaces/2;
  const label=line.slice(indent.length).trim();
  if(label.length>500)throw Error(`Строка ${index+1}: сократите узел до 500 символов.`);
  if(nodes.length>=100)throw Error('В одной карте допускается до 100 узлов. Разделите текст на несколько карт.');
  if(depth>12)throw Error('Глубина карты — до 12 уровней.');
  if(!nodes.length&&depth!==0)throw Error('Первая строка — главный узел без отступа.');
  if(nodes.length&&depth===0)throw Error(`Строка ${index+1}: у карты один главный узел. Добавьте отступ для ветки.`);
  if(depth>stack.length)throw Error(`Строка ${index+1}: пропущен родительский уровень.`);
  const node={key:String(nodes.length),label,depth,children:[],line:index+1};
  if(depth){const parent=stack[depth-1];if(!parent)throw Error(`Строка ${index+1}: не найден родитель.`);parent.children.push(node);node.parent=parent.key;}
  stack.length=depth;stack.push(node);nodes.push(node);
 }
 if(!nodes.length)throw Error('Добавьте главный узел и ветки с отступами.');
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

function layoutMind(source,{prefix='mind',measure=s=>s.length*9.5}={}){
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
 if(xmax-xmin>10000||ymax-ymin>10000)throw Error('Карта слишком широкая или высокая. Разделите её на несколько карт.');
 return{objects,bounds:{x:xmin,y:ymin,w:xmax-xmin,h:ymax-ymin},nodes: nodes.length,rootId:id(root),left: sides.left.length,right:sides.right.length};
}

function mindPreview(layout){
 const b=layout.bounds,root=svg('svg',{viewBox:`${b.x-24} ${b.y-24} ${b.w+48} ${b.h+48}`,role:'img','aria-label':'Карта с ветвями слева и справа'}),objects=Object.fromEntries(layout.objects.map(o=>[o.id,o]));
 for(const o of layout.objects.filter(o=>o.type==='edge')){const g=connectorGeometry(o,objects);if(g)root.append(svg('path',{d:g.d,fill:'none',stroke:o.stroke,'stroke-width':2}));}
 for(const o of layout.objects.filter(o=>!['edge','layer'].includes(o.type))){const s=createShapeSVG(o,{includeText:true,idPrefix:'mind-preview-'+o.id});s.setAttribute('x',o.x);s.setAttribute('y',o.y);root.append(s);}
 return root;
}

function initMind({store,canvas,toast=()=>{},fit=()=>{},onTool=()=>{},autoButton=true}={}){
 if(!store||!canvas)throw Error('initMind needs store and canvas');
 let layout=null,busy=false,previousFocus,timer,previewZoom=1;
 const id='mind-'+crypto.randomUUID().slice(0,8),panel=el('aside','mind-panel');panel.id=id;panel.hidden=true;panel.setAttribute('aria-label','Карта мыслей из текста');
 const head=el('header','mind-head');head.append(el('h2','','Карта мыслей'),button('Закрыть',close,'mind-close'));
 const body=el('div','mind-body'),form=el('div','mind-input'),label=el('label','','Текст с ветками'),textarea=el('textarea');textarea.id=id+'-text';textarea.value=EXAMPLE;textarea.spellcheck=false;textarea.maxLength=40000;label.htmlFor=textarea.id;
 const hint=el('p','mind-help','Первая строка — центр. Каждые два пробела или Tab при вставке — следующий уровень. Ctrl+Enter добавит карту.');hint.id=id+'-hint';textarea.setAttribute('aria-describedby',hint.id);
 const error=el('p','mind-error');error.setAttribute('role','alert');
 const preview=el('section','mind-preview-area'),summary=el('p','mind-summary');summary.setAttribute('aria-live','polite');const drawing=el('div','mind-preview'),previewTools=el('div','mind-preview-tools');
 function zoom(value){previewZoom=value;const view=drawing.querySelector('svg');drawing.classList.toggle('is-zoomed',value>1);if(view){view.style.width=value*100+'%';view.style.maxHeight=value>1?'none':'';}}
 previewTools.append(button('По размеру',()=>zoom(1)),button('Крупнее',()=>zoom(Math.min(4,previewZoom*2))),button('Мельче',()=>zoom(Math.max(1,previewZoom/2))));preview.append(summary,previewTools,drawing);
 const example=button('Вставить пример',()=>{textarea.value=EXAMPLE;render();textarea.focus();},'mind-example');form.append(label,hint,textarea,error,example);body.append(form,preview);
 const footer=el('footer','mind-footer'),detail=el('p','','Узлы можно двигать отдельно. Связи следуют за ними. Вся вставка отменяется одним действием.'),add=button('Добавить карту',insert,'mind-primary');footer.append(detail,add);panel.append(head,body,footer);document.body.append(panel);
 const launcher=button('Карта мыслей',open,'mind-launcher tray');launcher.setAttribute('aria-controls',id);launcher.setAttribute('aria-expanded','false');launcher.title='Карта мыслей из текста · Alt+M';if(autoButton)document.body.append(launcher);
 const measureCanvas=document.createElement('canvas'),ctx=measureCanvas.getContext('2d');ctx.font='16px "Segoe UI",sans-serif';
 function render(){clearTimeout(timer);error.textContent='';layout=null;
  try{layout=layoutMind(textarea.value,{prefix:'mind_preview',measure:s=>ctx.measureText(s).width});drawing.replaceChildren(mindPreview(layout));zoom(previewZoom);summary.textContent=`${layout.nodes} узлов · ${layout.left} ветки слева · ${layout.right} справа`;add.disabled=busy;}
  catch(e){error.textContent=e.message;add.disabled=true;summary.textContent='Проверьте отступы';drawing.replaceChildren(el('p','mind-help','Предпросмотр появится после исправления текста.'));}}
 function open(){previousFocus=document.activeElement;panel.hidden=false;launcher.setAttribute('aria-expanded','true');render();textarea.focus({preventScroll:true});}
 function close(){panel.hidden=true;launcher.setAttribute('aria-expanded','false');previousFocus?.focus();}
 async function insert(){
  if(busy)return;render();if(!layout)return;const state=store.getState();if(!state){error.textContent='Дождитесь подключения к доске.';return;}
  if(Object.keys(state.objects).length+layout.objects.length>3000){error.textContent='На доске допускается до 3000 объектов. Разделите работу на несколько досок.';return;}
  const boxes=Object.values(state.objects).filter(o=>!['edge','layer'].includes(o.type)).map(o=>{const a=(o.rotation||0)*Math.PI/180,w=Math.abs(Math.cos(a))*o.w+Math.abs(Math.sin(a))*o.h,h=Math.abs(Math.sin(a))*o.w+Math.abs(Math.cos(a))*o.h;return{x:o.x+o.w/2-w/2,y:o.y+o.h/2-h/2,w,h};});
  const origin=boxes.length?{x:Math.max(...boxes.map(o=>o.x+o.w))+140,y:Math.min(...boxes.map(o=>o.y))}:{x:canvas.center().x-layout.bounds.w/2,y:canvas.center().y-layout.bounds.h/2};
  const ids=new Map(layout.objects.map(o=>[o.id,crypto.randomUUID()])),objects=layout.objects.map(o=>o.type==='edge'?{...o,id:ids.get(o.id),from:ids.get(o.from),to:ids.get(o.to)}:{...o,id:ids.get(o.id),mindParent:o.mindParent?ids.get(o.mindParent):'',x:o.x+origin.x-layout.bounds.x,y:o.y+origin.y-layout.bounds.y});
  busy=true;add.disabled=true;try{await store.send({type:'batch',revision:state.revision,changes:objects.map(object=>({action:'create',object}))});onTool('select');canvas.select(ids.get(layout.rootId));close();fit();toast('Карта добавлена. Все узлы и связи редактируются.');}
  catch(e){error.textContent=e.message||'Не удалось добавить карту. Обновите предпросмотр и повторите.';toast(error.textContent);}
  finally{busy=false;add.disabled=false;}
 }
 textarea.oninput=()=>{clearTimeout(timer);add.disabled=true;timer=setTimeout(render,160);};
 const key=e=>{if(e.altKey&&e.code==='KeyM'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();panel.hidden?open():close();}else if(!panel.hidden&&e.key==='Escape'){e.preventDefault();close();}else if(!panel.hidden&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();insert();}};document.addEventListener('keydown',key);
 return{open,close,insert,element:panel,button:launcher,destroy(){clearTimeout(timer);document.removeEventListener('keydown',key);panel.remove();launcher.remove();}};
}
return initMind;
})();
import {boardSVG} from './exchange.js';
import {objectBounds} from './studio.js';
import {frameViewBounds} from './framebounds.js';
import {frameBoard} from './frames.js';
export const initPresentation=(()=>{
/** Read-only frame presentation. Uses the shared vector/media/connector exporter. */
const NS='http://www.w3.org/2000/svg';
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
function presentationFrames(board,order='position'){
  const frames=visibleObjects(board).filter(o=>o.type==='shape'&&o.shape==='frame');
  const collator=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
  frames.sort((a,b)=>order==='name'?collator.compare(a.text||'',b.text||'')||a.y-b.y||a.x-b.x||a.id.localeCompare(b.id):a.y-b.y||a.x-b.x||collator.compare(a.text||'',b.text||'')||a.id.localeCompare(b.id));
  return frames.map((o,i)=>({id:o.id,title:o.text?.trim()||`Кадр ${i+1}`,bounds:frameViewBounds(o.frameFit===true?frameBoard(board,o.id):board,o.id)}));
}
function initPresentation({store,menu=document.getElementById('files'),toast=()=>{}}){
  if(!store?.getState)throw Error('Presentation requires store.getState().');
  if(!document.querySelector('[data-present-css]')){const link=node('link');link.rel='stylesheet';link.href=new URL('./present.css',import.meta.url);link.dataset.presentCss='';document.head.append(link);}
  const button=node('button','present-menu-button','Презентация');button.type='button';button.id='present-open';button.setAttribute('aria-haspopup','dialog');menu?.insertBefore(button,menu.querySelector('#save-detail'));
  const dialog=node('dialog','present-dialog');dialog.setAttribute('aria-labelledby','present-heading');
  const overview=node('section','present-overview');const top=node('header','present-overview-head');const heading=node('h2','', 'Презентация');heading.id='present-heading';const exit=node('button','present-close','Закрыть');exit.type='button';exit.setAttribute('aria-label','Закрыть презентацию');top.append(heading,exit);overview.append(top);
  const subtitle=node('p','present-description','Кадры по расположению: сверху вниз, слева направо. Только просмотр.');const sorting=node('label','present-sort','Порядок кадров ');const order=node('select');order.setAttribute('aria-label','Порядок кадров');for(const[value,label]of [['position','По расположению'],['name','По названию']]){const option=node('option','',label);option.value=value;order.append(option);}sorting.append(order);const status=node('p','present-status');status.setAttribute('role','status');const grid=node('div','present-grid');overview.append(subtitle,sorting,status,grid);
  const player=node('section','present-player');player.hidden=true;player.setAttribute('aria-label','Просмотр презентации');const bar=node('header','present-player-bar');const back=node('button','','К обзору');back.type='button';const slideTitle=node('h2','present-slide-title');const closePlayer=node('button','','Выйти · Esc');closePlayer.type='button';bar.append(back,slideTitle,closePlayer);
  const viewport=node('div','present-viewport');viewport.setAttribute('aria-label','Текущий кадр. Нажмите для перехода дальше.');const footer=node('footer','present-player-footer');const previous=node('button','','← Назад');previous.type='button';previous.setAttribute('aria-label','Предыдущий кадр');const counter=node('span','present-counter');counter.setAttribute('role','status');counter.setAttribute('aria-live','polite');const next=node('button','','Далее →');next.type='button';next.setAttribute('aria-label','Следующий кадр');const full=node('button','present-fullscreen','Во весь экран');full.type='button';footer.append(previous,counter,next,full);const hint=node('p','present-key-hint','← → сменить кадр · Esc выйти · снимок доски');player.append(bar,viewport,footer,hint);dialog.append(overview,player);document.body.append(dialog);
  const shared=svg('svg',{'aria-hidden':'true',width:0,height:0});shared.classList.add('present-definitions');document.body.append(shared);
  let slides=[],snapshot=null,index=0,mode='overview',token=0,sceneId='',wasFullscreen=false,internalExit=false,restoreFocus=null,wholeBounds=null,frameScenes=new Map();
  const listeners=[];const on=(el,event,fn,opts)=>{el.addEventListener(event,fn,opts);listeners.push(()=>el.removeEventListener(event,fn,opts));};
  function view(slide,label){const b=slide.bounds;const root=svg('svg',{viewBox:`${b.x} ${b.y} ${Math.max(2,b.w)} ${Math.max(2,b.h)}`,preserveAspectRatio:'xMidYMid meet',role:'img','aria-label':label});const clipId=sceneId+'-clip-'+crypto.randomUUID().replaceAll('-',''),defs=svg('defs'),clip=svg('clipPath',{id:clipId});clip.append(svg('rect',{x:b.x,y:b.y,width:b.w,height:b.h}));defs.append(clip);const content=svg('g',{'clip-path':`url(#${clipId})`});content.append(svg('use',{href:`#${frameScenes.get(slide.id)||sceneId}`}));root.append(defs,content);return root;}
  function makeOverview(){if(!snapshot||!wholeBounds)return;slides=presentationFrames(snapshot,order.value);if(!slides.length)slides=[{id:'whole-board',title:'Вся доска',bounds:wholeBounds}];grid.replaceChildren();status.textContent=slides[0].id==='whole-board'?'На доске нет фреймов — покажем всю доску.':`${slides.length} кадров · выберите, с какого начать`;slides.forEach((slide,i)=>{const card=node('button','present-card');card.type='button';card.dataset.frame=slide.id;card.setAttribute('aria-label',`Показать кадр ${i+1}: ${slide.title}`);card.append(view(slide,slide.title));const caption=node('span','present-card-caption');caption.append(node('span','present-card-number',String(i+1)),node('span','',slide.title));card.append(caption);card.onclick=()=>start(i);grid.append(card);});}
  function renderSlide(){const slide=slides[index];if(!slide)return;viewport.replaceChildren(view(slide,slide.title));localView.reset(slide.bounds);slideTitle.textContent=slide.title;counter.textContent=`${index+1} / ${slides.length}`;counter.setAttribute('aria-label',`Кадр ${index+1} из ${slides.length}`);previous.disabled=index===0;next.disabled=index===slides.length-1;dialog.dataset.slide=String(index+1);dialog.dispatchEvent(new CustomEvent('meluet-slide',{detail:{frameId:slide.id==='whole-board'?'':slide.id}}));}
  function move(delta){if(mode!=='player')return;index=Math.max(0,Math.min(slides.length-1,index+delta));renderSlide();}
  function exitFullscreen(){if(document.fullscreenElement===player){internalExit=true;document.exitFullscreen?.().catch(()=>{internalExit=false;});}}
  function showOverview(){exitFullscreen();mode='overview';player.hidden=true;overview.hidden=false;dialog.classList.remove('is-playing');grid.querySelectorAll('button')[index]?.focus();}
  function start(i=0){if(!slides.length)return;index=Math.max(0,Math.min(slides.length-1,i));mode='player';overview.hidden=true;player.hidden=false;dialog.classList.add('is-playing');renderSlide();(next.disabled?back:next).focus();if(player.requestFullscreen){try{player.requestFullscreen().catch(()=>{});}catch{}}}
  function close(){if(!dialog.open)return;localView.reset(null);token++;exitFullscreen();dialog.close();mode='overview';shared.replaceChildren();snapshot=null;restoreFocus?.focus?.();}
  function sceneGroup(source,targetId){const parsed=new DOMParser().parseFromString(source,'image/svg+xml');if(parsed.querySelector('parsererror'))throw Error('Не удалось подготовить изображение кадра.');const root=parsed.documentElement;
      const ids=new Map([...root.querySelectorAll('[id]')].map(n=>[n.id,targetId+'-'+n.id]));for(const el of root.querySelectorAll('*')){if(el.id)el.id=ids.get(el.id);for(const attr of [...el.attributes]){let value=attr.value.replace(/url\(#([^)]+)\)/g,(_,id)=>`url(#${ids.get(id)||id})`);if(value.startsWith('#')&&ids.has(value.slice(1)))value='#'+ids.get(value.slice(1));if(value!==attr.value)el.setAttribute(attr.name,value);}}
      const group=svg('g',{id:targetId});for(const child of [...root.children])if(!['metadata','title'].includes(child.tagName))group.append(document.importNode(child,true));return group;}
  async function open(){
    const state=store.getState();if(!state){toast('Доска ещё загружается.');return;}
    restoreFocus=document.activeElement;snapshot=structuredClone(state);slides=[];sceneId='';wholeBounds=null;status.setAttribute('role','status');const current=++token;mode='overview';player.hidden=true;overview.hidden=false;dialog.classList.remove('is-playing');grid.replaceChildren();status.textContent='Готовим кадры…';order.disabled=true;menu&&(menu.hidden=true);document.getElementById('file-menu')?.setAttribute('aria-expanded','false');if(!dialog.open)dialog.showModal();exit.focus();
    try{
      const nodes=visibleObjects(snapshot).filter(o=>o.type!=='edge');let source;
      if(nodes.length)source=(await boardSVG(snapshot)).source;else source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><rect width="960" height="540" fill="#f8f8fb"/><text x="480" y="270" text-anchor="middle" font-family="Segoe UI,sans-serif" font-size="24" fill="#686274">На доске пока нет объектов</text></svg>';
      if(current!==token||!dialog.open)return;
      const root=new DOMParser().parseFromString(source,'image/svg+xml').documentElement,bounds=(root.getAttribute('viewBox')||'0 0 960 540').split(/[\s,]+/).map(Number);wholeBounds={x:bounds[0],y:bounds[1],w:bounds[2],h:bounds[3]};sceneId='present-'+crypto.randomUUID().replaceAll('-','');
      shared.replaceChildren(sceneGroup(source,sceneId));frameScenes.clear();
      for(const frame of visibleObjects(snapshot).filter(o=>o.shape==='frame'&&o.frameFit===true)){
        const subset=frameBoard(snapshot,frame.id),content=(await boardSVG(subset)).source;if(current!==token||!dialog.open)return;
        const scopedId=sceneId+'-frame-'+frame.id;shared.append(sceneGroup(content,scopedId));frameScenes.set(frame.id,scopedId);
      }
      makeOverview();
    }catch(error){if(current===token){status.textContent=error.message||'Не удалось подготовить презентацию.';status.setAttribute('role','alert');}}finally{if(current===token)order.disabled=!sceneId;}
  }
  let suppressClick=false,touch=null;const localView=initPresentationView({host:viewport,onGesture:()=>{touch=null;suppressClick=true;}});player.insertBefore(localView.controls,footer);
  on(button,'click',open);on(exit,'click',close);on(closePlayer,'click',close);on(back,'click',showOverview);on(previous,'click',()=>move(-1));on(next,'click',()=>move(1));on(order,'change',makeOverview);on(viewport,'click',()=>{if(suppressClick){suppressClick=false;return;}move(1);});on(full,'click',()=>{if(document.fullscreenElement===player)exitFullscreen();else player.requestFullscreen?.().catch(()=>toast('Полный экран браузера недоступен. Просмотр открыт в окне.'));});
  on(dialog,'cancel',e=>{e.preventDefault();close();});on(document,'fullscreenchange',()=>{const active=document.fullscreenElement===player;full.textContent=active?'В окне':'Во весь экран';if(wasFullscreen&&!active&&!internalExit)close();wasFullscreen=active;internalExit=false;});
  on(dialog,'keydown',e=>e.stopPropagation());
  on(window,'keydown',e=>{if(!dialog.open)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return;}if((e.ctrlKey||e.metaKey)&&['z','y','d','v','x'].includes(e.key.toLowerCase())||['Delete','Backspace'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();return;}if(mode!=='player')return;if(localView.key(e))return;if(['ArrowRight','ArrowDown','PageDown',' ','ArrowLeft','ArrowUp','PageUp','Home','End'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();if(e.key==='Home')index=0;else if(e.key==='End')index=slides.length-1;else index=Math.max(0,Math.min(slides.length-1,index+(['ArrowLeft','ArrowUp','PageUp'].includes(e.key)?-1:1)));renderSlide();}},true);
  on(viewport,'pointerdown',e=>{touch={x:e.clientX,y:e.clientY};suppressClick=false;});on(viewport,'pointerup',e=>{if(touch&&Math.abs(e.clientX-touch.x)>60&&Math.abs(e.clientY-touch.y)<80){e.preventDefault();suppressClick=true;move(e.clientX<touch.x?1:-1);}touch=null;});
  return {open,close,start,get frameId(){return slides[index]?.id==='whole-board'?'':slides[index]?.id||'';},async refresh(){if(!dialog.open||mode!=='player')return;const id=slides[index]?.id;await open();start(Math.max(0,slides.findIndex(s=>s.id===id)));},next:()=>move(1),previous:()=>move(-1),get index(){return index;},get count(){return slides.length;},destroy(){close();localView.destroy();listeners.forEach(fn=>fn());button.remove();dialog.remove();shared.remove();}};
}
return initPresentation;
})();