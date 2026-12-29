import {tr, locale} from './i18n.js';
/** Ink, embedded images and discussions. Companion layer: canvas/shapes untouched. */
const NS='http://www.w3.org/2000/svg';
const svg=(tag,a={})=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(a))n.setAttribute(k,String(v));return n;};
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
const button=(text,fn,cls='')=>{const n=el('button',cls,text);n.type='button';n.onclick=fn;return n;};
export const isMedia=o=>o?.type==='shape'&&['ink','image','comment'].includes(o.shape);
export function inkPath(o){
  const p=o.points.map(([x,y])=>[x*o.w,y*o.h]),a=[],b=[];
  for(let i=0;i<p.length;i++){const prev=p[Math.max(0,i-1)],next=p[Math.min(p.length-1,i+1)],dx=next[0]-prev[0],dy=next[1]-prev[1],length=Math.hypot(dx,dy)||1,r=(o.strokeWidth||4)*(.25+.75*(o.pressures?.[i]??.5))/2;
    a.push([p[i][0]-dy/length*r,p[i][1]+dx/length*r]);b.push([p[i][0]+dy/length*r,p[i][1]-dx/length*r]);}
  return 'M'+a.concat(b.reverse()).map(p=>p.join(' ')).join('L')+'Z';
}
export function mediaSVG(o){
  const root=svg('svg',{viewBox:`0 0 ${o.w} ${o.h}`,width:o.w,height:o.h,'aria-hidden':'true'});
  if(o.shape==='ink'){
    const color=/^#[0-9a-f]{6}$/i.test(o.stroke||'')?o.stroke:'#252431';root.setAttribute('opacity',o.opacity??1);
    root.append(svg('path',{d:inkPath(o),fill:color}));
    for(const i of [0,o.points.length-1]){const p=o.points[i],r=(o.strokeWidth||4)*(.25+.75*(o.pressures?.[i]??.5))/2;root.append(svg('circle',{cx:p[0]*o.w,cy:p[1]*o.h,r,fill:color}));}
  }else if(o.shape==='image'){
    root.append(svg('image',{href:o.src,x:0,y:0,width:o.w,height:o.h,preserveAspectRatio:'xMidYMid meet'}));
  }else{
    root.append(svg('path',{d:`M4 4H${o.w-4}V${o.h-12}H22L8 ${o.h-2}V${o.h-12}H4Z`,fill:o.resolved?'#e7eee9':'#fff0c8',stroke:o.resolved?'#5c7764':'#9b731e','stroke-width':2}));
    if(o.resolved)root.append(svg('path',{d:`M${o.w*.3} ${o.h*.45}L${o.w*.45} ${o.h*.6}L${o.w*.73} ${o.h*.28}`,fill:'none',stroke:'#42684f','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'}));
    else{const t=svg('text',{x:o.w/2,y:o.h/2+5,'text-anchor':'middle','font-size':16,'font-family':'Segoe UI,sans-serif',fill:'#493b23'});t.textContent=String(o.thread?.length||0);root.append(t);}
  }return root;
}
export function makeInk(samples,width,color,pointerType='mouse',opacity=1){
  if(samples.length<2)samples=[...samples,{...samples[0],x:samples[0].x+.1,y:samples[0].y+.1}];
  if(samples.length>1024){const step=(samples.length-1)/1023;samples=Array.from({length:1024},(_,i)=>samples[Math.round(i*step)]);}
  const pad=width/2+2,x=Math.min(...samples.map(p=>p.x))-pad,y=Math.min(...samples.map(p=>p.y))-pad,w=Math.max(2,Math.max(...samples.map(p=>p.x))-x+pad),h=Math.max(2,Math.max(...samples.map(p=>p.y))-y+pad);
  return{id:crypto.randomUUID(),type:'shape',shape:'ink',text:tr('Stroke', 'Штрих'),x,y,w,h,points:samples.map(p=>[(p.x-x)/w,(p.y-y)/h]),pressures:samples.map(p=>Math.max(0,Math.min(1,p.pressure??.5))),tilts:samples.map(p=>[Math.max(-90,Math.min(90,p.tiltX||0)),Math.max(-90,Math.min(90,p.tiltY||0))]),pointerType,opacity,stroke:color,strokeWidth:width,fill:'none'};
}
function hitStroke(o,p,radius){
  const a=-(o.rotation||0)*Math.PI/180,cx=o.x+o.w/2,cy=o.y+o.h/2,dx=p.x-cx,dy=p.y-cy,q={x:Math.cos(a)*dx-Math.sin(a)*dy+o.w/2,y:Math.sin(a)*dx+Math.cos(a)*dy+o.h/2};
  const points=o.points.map(([x,y])=>[x*o.w,y*o.h]);
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],vx=b[0]-a[0],vy=b[1]-a[1],t=Math.max(0,Math.min(1,((q.x-a[0])*vx+(q.y-a[1])*vy)/(vx*vx+vy*vy||1)));
    if(Math.hypot(q.x-a[0]-t*vx,q.y-a[1]-t*vy)<=radius+(o.strokeWidth||4)/2)return true;}return false;
}

export async function imageObject(file,center){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error(tr('Choose a PNG, JPEG or WebP image.', 'Выберите PNG, JPEG или WebP.'));
  if(file.size>20000000)throw Error(tr('This image exceeds 20 MB. Choose a smaller file.', 'Изображение больше 20 МБ. Уменьшите файл.'));
  const image=await createImageBitmap(file);try{
    if(image.width*image.height>40000000)throw Error(tr('Choose an image with up to 40 million pixels.', 'Изображение слишком большое: до 40 млн пикселей.'));
    let size=Math.min(1,1600/Math.max(image.width,image.height)),src;
    for(let i=0;i<7;i++){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.width*size));c.height=Math.max(1,Math.round(image.height*size));c.getContext('2d').drawImage(image,0,0,c.width,c.height);
      src=c.toDataURL(file.type==='image/png'?'image/png':'image/jpeg',.84);if(src.length<349500)break;size*=.72;}
    if(src.length>349500)throw Error(tr('Could not compress the image to 256 KB. Choose a smaller file.', 'Не удалось уменьшить изображение до 256 КБ. Выберите меньший файл.'));
    const w=Math.min(640,image.width*size),h=w*image.height/image.width;
    return{id:crypto.randomUUID(),type:'shape',shape:'image',src,text:file.name?.slice(0,160)||tr('Image', 'Изображение'),x:center.x-w/2,y:center.y-h/2,w:Math.max(2,w),h:Math.max(2,h),fill:'none',stroke:'none'};
  }finally{image.close();}
}

/** Async image preparation belongs to its original board lifecycle. */
export function createImageImportScope(getBoardId){
  let generation=0,disposed=false;
  const capture=()=>Object.freeze({boardId:getBoardId(),generation});
  const current=token=>!disposed&&token.generation===generation&&token.boardId===getBoardId();
  return{capture,current,invalidate(){generation++;},destroy(){disposed=true;generation++;},
    async prepare(token,files,point,{offset=0,decode=imageObject}={}){
      const origin={x:point.x,y:point.y},objects=[];
      if(!current(token))return null;
      for(const file of files){
        const object=await decode(file,{x:origin.x+objects.length*offset,y:origin.y+objects.length*offset});
        if(!current(token))return null;
        objects.push(object);
      }
      return objects;
    }};
}

export function initMedia({canvas,store,toast,onTool,getName,onLayout,onDraft}){
  const imageImports=createImageImportScope(()=>store.getBoardId?.());let uploadSelection=0;
  let mode='select',samples=null,pointer=null,erase=new Map(),drawingType='mouse',activeThread=null,lastVersion=null,editDraft=null,editPending=false,commentFocus=null,threadSource=null;
  const toolbar=el('div','media-toolbar tray');toolbar.setAttribute('aria-label',tr('Drawing and comments', 'Рисование и обсуждение'));
  let expanded=false;
  const drawingTools=el('div','media-drawing-tools');drawingTools.id='media-tools-'+crypto.randomUUID();drawingTools.setAttribute('role','group');drawingTools.setAttribute('aria-label',tr('Drawing tools', 'Инструменты рисования'));
  const disclosure=button(tr('Draw', 'Рисование'),()=>{expanded=!expanded;updateToolbar();},'media-drawing-disclosure');disclosure.title=tr('Drawing tools', 'Инструменты рисования');disclosure.setAttribute('aria-controls',drawingTools.id);disclosure.setAttribute('aria-expanded','false');toolbar.append(disclosure,drawingTools);
  const tools=[];for(const[k,title]of[['pen',tr('Pen', 'Перо')],['marker',tr('Highlighter', 'Маркер')],['eraser',tr('Eraser', 'Ластик')],['comment',tr('Comment', 'Комментарий')]]){const b=button(title,()=>choose(k));b.dataset.media=k;b.setAttribute('aria-pressed','false');if(k==='eraser')b.title=tr('Erase entire strokes. Press Ctrl+Z to undo.', 'Удаляет целые штрихи. Отмена: Ctrl+Z.');tools.push(b);(k==='comment'?toolbar:drawingTools).append(b);}
  const color=el('input');color.type='color';color.value='#126555';color.setAttribute('aria-label',tr('Pen color', 'Цвет пера'));drawingTools.append(color);
  const width=el('input');width.type='range';width.min=1;width.max=20;width.value=4;width.setAttribute('aria-label',tr('Pen width', 'Толщина пера'));drawingTools.append(width);
  function updateToolbar(){
    drawingTools.hidden=!expanded;
    disclosure.setAttribute('aria-expanded',String(expanded));
    disclosure.classList.toggle('is-active',['pen','marker','eraser'].includes(mode));
    disclosure.title={pen:tr('Pen', 'Перо'),marker:tr('Highlighter', 'Маркер'),eraser:tr('Eraser', 'Ластик')}[mode]||tr('Draw', 'Рисование');
  }
  toolbar.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&expanded){e.preventDefault();e.stopPropagation();expanded=false;updateToolbar();disclosure.focus();}
  });
  const foldBrushes=e=>{
    if(expanded&&!toolbar.contains(e.target)){expanded=false;updateToolbar();}
  };
  document.addEventListener('pointerdown',foldBrushes,true);
  const upload=el('input');upload.type='file';upload.accept='image/png,image/jpeg,image/webp';upload.hidden=true;
  toolbar.append(button(tr('Image', 'Изображение'),()=>upload.click(),'media-upload'),upload);document.body.append(toolbar);
  const sheet=el('aside','media-thread');sheet.hidden=true;sheet.setAttribute('aria-label',tr('Comments', 'Обсуждения'));document.body.append(sheet);
  const draft=document.createElement('div');draft.className='media-ink-draft';canvas.world.append(draft);
  const originals={render:canvas.render,edit:canvas.edit,geometryPreview:canvas.geometryPreview,select:canvas.select,setTool:canvas.setTool};
  function decorate(el,o){
    if(!isMedia(o))return;el.classList.add('wb-media','wb-media-'+o.shape);el.querySelector(':scope>.wb-shape-vector')?.remove();el.querySelector(':scope>.wb-content')?.remove();el.querySelector(':scope>.media-vector')?.remove();
    const view=mediaSVG(o);view.classList.add('media-vector');el.prepend(view);el.setAttribute('aria-label',o.shape==='ink'?tr('Stroke', 'Штрих'):o.shape==='image'?o.text:tr('Thread: ', 'Обсуждение: ')+(o.text||tr('Untitled', 'Без темы')));
    if(o.shape==='comment')el.dataset.resolved=String(o.resolved);
  }
  function renderMedia(){for(const o of canvas.objects)if(isMedia(o)){const n=canvas.world.querySelector(`.wb-object[data-id="${CSS.escape(o.id)}"]`);if(n)decorate(n,o);}if(activeThread)renderThread();}
  canvas.render=function(...args){const result=originals.render.apply(this,args);renderMedia();return result;};
  canvas.geometryPreview=function(o){const result=originals.geometryPreview.call(this,o);if(isMedia(o)){const n=this.world.querySelector(`.wb-object[data-id="${CSS.escape(o.id)}"]`);if(n)decorate(n,o);}return result;};
  canvas.edit=function(id,...args){const o=this.find(id);if(o?.shape==='comment'){openThread(id);return;}if(o?.shape==='image'||o?.shape==='ink'){this.select(id);return;}return originals.edit.call(this,id,...args);};
  canvas.select=function(ids){const result=originals.select.call(this,ids);const selected=this.selection;if(selected.length===1&&selected[0].shape==='comment')openThread(selected[0].id);return result;};
  canvas.setTool=function(name){if(!['pen','marker','eraser','comment'].includes(name)){mode='select';expanded=false;tools.forEach(b=>b.setAttribute('aria-pressed','false'));canvas.host.classList.remove('media-drawing');updateToolbar();}return originals.setTool.call(this,name);};
  function choose(name){onTool?.('select');mode=name;expanded=['pen','marker','eraser'].includes(name);originals.setTool.call(canvas,name);canvas.host.classList.add('media-drawing');tools.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.media===name)));canvas.host.focus();updateToolbar();}
  async function commit(changes,current=()=>true){try{return await store.send({type:'batch',changes});}catch(e){if(current())toast(e.message);throw e;}}
  upload.onchange=async()=>{const file=upload.files[0];if(!file)return;const token=imageImports.capture(),selection=++uploadSelection,current=()=>imageImports.current(token)&&selection===uploadSelection;
    try{const objects=await imageImports.prepare(token,[file],canvas.center());if(!objects||!current())return;await commit(objects.map(object=>({action:'create',object})),current);if(!current())return;canvas.select(objects[0].id);onTool?.('select');}
    catch(e){if(current())toast(e.message);}finally{if(selection===uploadSelection)upload.value='';}};
  function sample(e){const p=canvas.point(e);return{...p,pressure:e.pointerType==='pen'?Math.max(.05,e.pressure):.5,tiltX:e.tiltX||0,tiltY:e.tiltY||0};}
  function strokeSample(e){for(const p of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){const q=sample(p),last=samples.at(-1);if(!last||Math.hypot(q.x-last.x,q.y-last.y)>.25)samples.push(q);}
    if(samples.length>4096)samples=samples.filter((_,i)=>i%2===0);draft.replaceChildren();if(samples.length){const o=makeInk(samples,mode==='marker'?20:Number(width.value),color.value,drawingType,mode==='marker'?.25:1),view=mediaSVG(o);Object.assign(view.style,{position:'absolute',left:o.x+'px',top:o.y+'px'});draft.append(view);}}
  function eraseAt(e){const p=canvas.point(e);for(const o of canvas.objects)if(o.shape==='ink'&&!o.locked&&!erase.has(o.id)&&hitStroke(o,p,12/canvas.view.z)){erase.set(o.id,o.version);canvas.world.querySelector(`.wb-object[data-id="${CSS.escape(o.id)}"]`)?.classList.add('media-erasing');}}
  const down=e=>{
    if(e.target.closest('.wb-local-ui,[contenteditable=true]')||canvas.space)return;
    if(!['pen','marker','eraser','comment'].includes(mode))return;
    if(e.button!==0&&!(e.pointerType==='pen'&&e.button===5))return;
    if(pointer!==null&&pointer!==e.pointerId){e.preventDefault();e.stopImmediatePropagation();return;}
    e.preventDefault();e.stopImmediatePropagation();canvas.host.focus();
    if(mode==='comment'){const p=canvas.point(e),anchor=e.target.closest('.wb-object')?.dataset.id||'',id=crypto.randomUUID(),object={id,type:'shape',shape:'comment',x:p.x-22,y:p.y-20,w:48,h:44,text:'',thread:[],resolved:false,anchor,fill:'#fff0c8',stroke:'#9b731e'};
      commit([{action:'create',object}]).then(()=>{onTool?.('select');canvas.select(id);openThread(id);}).catch(()=>{});return;}
    pointer=e.pointerId;canvas.host.setPointerCapture?.(pointer);drawingType=e.pointerType||'mouse';erase.clear();samples=[];
    if(mode==='eraser'||e.button===5){drawingType='eraser';eraseAt(e);}else strokeSample(e);
  };
  const move=e=>{if(pointer!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();if(drawingType==='eraser')eraseAt(e);else strokeSample(e);};
  const up=e=>{if(pointer!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();pointer=null;draft.replaceChildren();
    if(e.type==='pointercancel'){samples=null;erase.clear();renderMedia();canvas.world.querySelectorAll('.media-erasing').forEach(n=>n.classList.remove('media-erasing'));return;}
    const changes=drawingType==='eraser'?[...erase].map(([id,version])=>({action:'delete',id,version})):samples?.length?[{action:'create',object:makeInk(samples,mode==='marker'?20:Number(width.value),color.value,drawingType,mode==='marker'?.25:1)}]:[];
    samples=null;erase.clear();if(changes.length)commit(changes).catch(()=>canvas.render(true));};
  for(const[name,fn]of[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up]])canvas.host.addEventListener(name,fn,true);
  const paste=async e=>{if(e.target.closest('input,textarea,[contenteditable=true],dialog'))return;const files=[...e.clipboardData?.items||[]].filter(i=>i.kind==='file'&&/^image\//.test(i.type)).map(i=>i.getAsFile()).filter(Boolean);if(!files.length)return;e.preventDefault();e.stopImmediatePropagation();const token=imageImports.capture(),current=()=>imageImports.current(token);
    try{const objects=await imageImports.prepare(token,files.slice(0,8),canvas.center(),{offset:30});if(!objects||!current())return;await commit(objects.map(object=>({action:'create',object})),current);if(!current())return;canvas.select(objects.map(o=>o.id));toast(tr('Image added. You can move or resize it.', 'Изображение добавлено. Его можно переместить и изменить размер.'));}catch(e){if(current())toast(e.message);}};
  document.addEventListener('paste',paste,true);
  const cancel=()=>{pointer=null;samples=null;erase.clear();draft.replaceChildren();canvas.world.querySelectorAll('.media-erasing').forEach(n=>n.classList.remove('media-erasing'));};
  const key=e=>{if(e.key==='Escape')cancel();};window.addEventListener('blur',cancel);document.addEventListener('keydown',key,true);
  const drop=async e=>{const files=[...e.dataTransfer?.files||[]].filter(f=>/^image\/(png|jpeg|webp)$/.test(f.type));if(!files.length)return;e.preventDefault();e.stopImmediatePropagation();const token=imageImports.capture(),current=()=>imageImports.current(token);
    try{const objects=await imageImports.prepare(token,files.slice(0,8),canvas.point(e));if(!objects||!current())return;await commit(objects.map(object=>({action:'create',object})),current);if(!current())return;canvas.select(objects.map(o=>o.id));}catch(e){if(current())toast(e.message);}};
  canvas.host.addEventListener('dragover',e=>{if([...e.dataTransfer?.types||[]].includes('Files'))e.preventDefault();});canvas.host.addEventListener('drop',drop);

  function hasUnsavedCommentDraft(){return Boolean(editDraft&&editDraft.text!==editDraft.baseText||sheet.querySelector('textarea[data-comment-reply]')?.value.trim());}
  function discardCommentDraft(){editDraft=null;commentFocus=null;threadSource=null;const reply=sheet.querySelector('textarea[data-comment-reply]');if(reply)reply.value='';}
  function closeThread(){discardCommentDraft();activeThread=null;lastVersion=null;sheet.hidden=true;}
  function closeThreadButton(){const close=button(tr('Close', 'Закрыть'),closeThread);close.title=tr('Close and discard unsaved text', 'Закрыть и отбросить несохранённый текст');return close;}
  function openThread(id=null){
    const next=id||'list';
    if(next!==activeThread){
      if(hasUnsavedCommentDraft()&&!confirm(tr('Switch threads and discard unsaved text?', 'Перейти в другое обсуждение и отбросить несохранённый текст?'))){
        if(activeThread&&activeThread!=='list')originals.select.call(canvas,activeThread);
        const source=activeThread,target=commentFocus?.isConnected?commentFocus:sheet.querySelector('textarea');
        const restore=()=>{if(activeThread===source&&!sheet.hidden&&target?.isConnected){canvas.drag=null;canvas.pointers?.clear();target.focus({preventScroll:true});}};
        restore();globalThis.requestAnimationFrame?.(restore);return;
      }
      discardCommentDraft();
    }
    activeThread=next;lastVersion=null;sheet.hidden=false;renderThread();
  }
  function renderThread(){
    if(activeThread==='list'){
      const state=store.getState(),revision=state?.revision;if(lastVersion===revision)return;lastVersion=revision;sheet.replaceChildren();delete sheet.dataset.threadId;delete sheet.dataset.boardId;const head=el('header');head.append(el('h2','',tr('Comments', 'Обсуждения')),closeThreadButton());sheet.append(head);
      const comments=Object.values(state?.objects||{}).filter(o=>o.shape==='comment');if(!comments.length)sheet.append(el('p','media-muted',tr('Select Comment, then click where you want to leave a note on the board.', 'Выберите «Комментарий» и отметьте место на доске.')));
      for(const o of comments){const row=button('',()=>{canvas.focus(o.id);openThread(o.id);},'media-thread-link');row.append(el('strong','',o.text||tr('New thread', 'Новое обсуждение')),el('span','',tr(`${o.thread.length} ${o.thread.length===1?'comment':'comments'} · ${o.resolved?'Resolved':'Open'}`, `${o.thread.length} сообщений · ${o.resolved?'Закрыто':'Открыто'}`)));sheet.append(row);}return;
    }
    const o=store.getState()?.objects[activeThread];
    // A snapshot (including Undo) can remove the open pin or edited message.
    // Preserve unsent text before rebuilding its fields; never retarget it on Redo.
    const sameSource=threadSource&&store.getBoardId?.()===threadSource.boardId&&o?.id===threadSource.commentId&&o.shape==='comment'&&(o.anchor||'')===threadSource.anchorId;
    const orphaned=[];
    const reply=sheet.querySelector('textarea[data-comment-reply]');
    if(onDraft&&reply?.value.trim()&&threadSource&&(!sameSource||o.resolved)){
      orphaned.push([reply.value,Object.freeze({...threadSource,kind:'comment-draft',draftType:'reply'})]);reply.value='';
    }
    if(onDraft&&editDraft&&editDraft.text!==editDraft.baseText&&(!sameSource||!o.thread.some(m=>m.id===editDraft.message))){
      orphaned.push([editDraft.text,editDraft.source]);editDraft=null;
    }
    for(const [text,source] of orphaned)onDraft(text,source);
    if(!o||o.shape!=='comment'){activeThread='list';lastVersion=null;renderThread();return;}if(lastVersion===o.version)return;
    const draftText=sheet.dataset.threadId===o.id&&sheet.dataset.boardId===(store.getBoardId?.()||'')?sheet.querySelector('textarea[data-comment-reply]')?.value||'':'';lastVersion=o.version;
    if(!draftText)threadSource=Object.freeze({kind:'comment-draft',boardId:store.getBoardId?.(),boardTitle:store.getState()?.title||tr('Board', 'Доска'),commentId:o.id,commentTitle:o.text||tr('Thread', 'Обсуждение'),anchorId:o.anchor||'',sourceVersion:o.version});
    sheet.replaceChildren();sheet.dataset.threadId=o.id;sheet.dataset.boardId=store.getBoardId?.()||'';const head=el('header');head.append(el('h2','',tr('Thread', 'Обсуждение')),closeThreadButton());sheet.append(head);
    sheet.append(button(tr('All comments', 'Все обсуждения'),()=>openThread(),'media-link'),el('p','media-muted',(o.resolved?tr('Resolved. Reopen this thread to add comments.', 'Закрыто. Откройте снова, чтобы продолжить.'):tr('Everyone on this board can see these comments.', 'Сообщения видны всем участникам этой доски.'))+tr(' Closing this panel discards unsaved text.', ' Закрытие панели отбросит несохранённый текст.')));
    const messages=el('div','media-messages');if(!o.thread.length)messages.append(el('p','media-muted',tr('Write the first comment.', 'Напишите первый комментарий.')));
    for(const m of o.thread){const item=el('article','media-message'),meta=el('div','media-message-meta');meta.append(el('strong','',m.author),el('time','',new Date(m.time).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})));item.append(meta,el('p','',m.text));if(m.editedAt){const edited=el('time','media-muted',tr('Edited ', 'Изменено ')+new Date(m.editedAt).toLocaleString(locale));edited.dateTime=new Date(m.editedAt).toISOString();item.append(edited);}
      const mine=m.actor===(window.MeluetAccess?.actor||store.actor),allowed=mine&&!o.resolved&&!o.locked&&!store.getState().objects[o.layer]?.locked&&!['viewer','anonymous'].includes(window.MeluetAccess?.role||'owner');
      if(allowed){const edit=button(tr('Edit', 'Изменить'),()=>{editDraft={boardId:store.getBoardId?.(),pin:o.id,message:m.id,text:m.text,baseText:m.text,version:o.version,source:Object.freeze({...threadSource,kind:'comment-draft',draftType:'edit',messageId:m.id,sourceVersion:o.version})};lastVersion=null;renderThread();},'media-edit');edit.setAttribute('aria-label',tr('Edit your comment', 'Изменить своё сообщение'));item.append(edit);}
      if(allowed&&editDraft?.pin===o.id&&editDraft.message===m.id){const draft=editDraft,form=el('form'),input=el('textarea');input.value=draft.text;input.maxLength=2000;input.required=true;input.setAttribute('aria-label',tr('Edit comment text', 'Новый текст сообщения'));input.onfocus=()=>{commentFocus=input;};input.oninput=()=>{draft.text=input.value;};const save=el('button','media-primary',tr('Save changes', 'Сохранить правку'));save.type='submit';save.disabled=editPending;const cancel=button(tr('Cancel', 'Отменить правку'),()=>{editDraft=null;lastVersion=null;renderThread();},'media-edit');form.append(input,save,cancel);form.onsubmit=async e=>{e.preventDefault();if(!input.value.trim()||editPending)return;editPending=true;save.disabled=true;try{if(draft.boardId!==store.getBoardId?.())throw Error(tr('Open the original board to edit this comment.', 'Откройте исходную доску для правки сообщения.'));await send('edit',{messageId:m.id,text:input.value,version:draft.version});if(editDraft===draft){editDraft=null;lastVersion=null;if(activeThread===o.id)renderThread();}}catch(e){const currentError=sheet.querySelector('.media-error');if(currentError)currentError.textContent=e.message;}finally{editPending=false;const currentSave=sheet.querySelector('.media-message form button[type=submit]');if(currentSave)currentSave.disabled=['viewer','anonymous'].includes(window.MeluetAccess?.role||'owner');}};item.append(form);}messages.append(item);}sheet.append(messages);
    const error=el('p','media-error');error.setAttribute('role','alert');
    async function send(action,extra={}){const current=store.getState()?.objects[o.id];try{await store.send({type:'comment',id:o.id,version:current.version,action,...extra});}catch(e){error.textContent=e.message;throw e;}}
    const resolve=button(o.resolved?tr('Reopen', 'Открыть снова'):tr('Resolve thread', 'Закрыть обсуждение'),()=>send(o.resolved?'reopen':'resolve').catch(()=>{}),'media-resolve');sheet.append(resolve);
    if(!o.resolved){const form=el('form'),input=el('textarea');input.dataset.commentReply='';input.rows=3;input.maxLength=2000;input.required=true;input.placeholder=tr('Your comment', 'Ваш комментарий');input.setAttribute('aria-label',tr('Your comment', 'Ваш комментарий'));input.value=draftText;input.onfocus=()=>{commentFocus=input;};const submit=el('button','media-primary',tr('Send', 'Отправить'));submit.type='submit';
      const source=Object.freeze({kind:'comment-reply',boardId:store.getBoardId?.(),boardTitle:store.getState()?.title||tr('Board', 'Доска'),commentId:o.id,commentTitle:o.text||tr('Thread', 'Обсуждение'),anchorId:o.anchor||'',sourceVersion:o.version});
      form.append(input,submit);form.onsubmit=async e=>{e.preventDefault();if(!input.value.trim())return;submit.disabled=true;const text=input.value;input.value='';
        try{if(store.getBoardId?.()!==source.boardId)throw Error(tr('Open the original board to post your reply.', 'Откройте исходную доску для отправки ответа.'));await send('reply',{text,author:getName?.()||tr('Participant', 'Участник'),version:source.sourceVersion});}
        catch{
          const current=sheet.querySelector('textarea[data-comment-reply]'),target=store.getState()?.objects[source.commentId];
          const sameContext=store.getBoardId?.()===source.boardId&&activeThread===source.commentId&&sheet.dataset.boardId===(source.boardId||'')&&sheet.dataset.threadId===source.commentId;
          if(sameContext&&current?.isConnected&&!current.value&&target?.shape==='comment'&&target.version===source.sourceVersion&&(target.anchor||'')===source.anchorId)current.value=text;
          else if(onDraft)onDraft(text,source);
          else input.value=text;
        }finally{if(submit.isConnected&&activeThread===source.commentId&&store.getBoardId?.()===source.boardId)submit.disabled=['viewer','anonymous'].includes(window.MeluetAccess?.role||'owner');}
      };sheet.append(form);}
    sheet.append(error);
  }
  let lastAccess='';const accessChanged=()=>{const key=(window.MeluetAccess?.role||'')+':'+(window.MeluetAccess?.actor||'');if(key===lastAccess)return;lastAccess=key;lastVersion=null;if(activeThread)renderThread();};window.addEventListener('meluet-access',accessChanged);
  const list=button('',()=>openThread());list.id='comments-open';list.setAttribute('aria-label',tr('Comments', 'Обсуждения'));list.title=tr('Comments', 'Обсуждения');const listIcon=svg('svg',{class:'media-thread-symbol',width:20,height:20,viewBox:'0 0 24 24','aria-hidden':'true'});listIcon.append(svg('path',{d:'M4 4h16v12H9l-5 4Z',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linejoin':'round'}));list.append(listIcon,el('span','media-thread-label',tr('Comments', 'Обсуждения')));toolbar.append(list);
  updateToolbar();const layoutObserver=new ResizeObserver(()=>onLayout?.());layoutObserver.observe(toolbar);
  return{choose,openThread,hasUnsavedCommentDraft,render:renderMedia,toolbar,reset(){imageImports.invalidate();uploadSelection++;upload.value='';cancel();discardCommentDraft();activeThread=null;lastVersion=null;sheet.hidden=true;},destroy(){imageImports.destroy();uploadSelection++;layoutObserver.disconnect();document.removeEventListener('pointerdown',foldBrushes,true);window.removeEventListener('meluet-access',accessChanged);canvas.render=originals.render;canvas.edit=originals.edit;canvas.geometryPreview=originals.geometryPreview;canvas.select=originals.select;canvas.setTool=originals.setTool;toolbar.remove();sheet.remove();draft.remove();document.removeEventListener('paste',paste,true);window.removeEventListener('blur',cancel);document.removeEventListener('keydown',key,true);canvas.host.removeEventListener('drop',drop);for(const[name,fn]of[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up]])canvas.host.removeEventListener(name,fn,true);}};
}
