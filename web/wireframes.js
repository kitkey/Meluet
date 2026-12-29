import {WIREFRAME_PATTERNS,wireframeObjects,planWireframes} from './wireframes-model.js';

/** Local generator dialog. Inserted components remain ordinary editable objects. */
export function initWireframes({store,canvas,toast=()=>{},fit=()=>{},onTool=()=>{}}){
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const dialog=node('dialog',undefined,'wireframes-dialog wb-local-ui'),head=node('header',undefined,'wireframes-head'),title=node('h2','Макеты интерфейса'),dismiss=node('button','Закрыть');title.id='wireframes-'+crypto.randomUUID();dialog.setAttribute('aria-labelledby',title.id);dismiss.type='button';head.append(title,dismiss);
 const body=node('div',undefined,'wireframes-body'),form=node('form'),options=node('div',undefined,'wireframes-options'),preview=node('div',undefined,'wireframes-preview'),status=node('p','', 'wireframes-status'),add=node('button','Добавить макет');status.setAttribute('role','status');add.type='submit';preview.setAttribute('role','img');form.append(options,preview,status,add);body.append(node('p','Каждое поле, подпись и кнопка редактируются на холсте. Макет не является работающим приложением.','wireframes-help'),form);dialog.append(head,body);document.body.append(dialog);
 const field=(label,control)=>{const n=node('label',label);control.setAttribute('aria-label',label);n.append(control);options.append(n);return control;};
 const select=values=>{const n=node('select');for(const[value,label]of values){const o=node('option',label);o.value=value;n.append(o);}return n;};
 const pattern=field('Вид макета',select(WIREFRAME_PATTERNS)),viewport=field('Экран',select([['desktop','Desktop · 1120 px'],['mobile','Мобильный · 390 px']])),heading=field('Заголовок',node('input')),primary=field('Основная кнопка',node('input')),count=field('Карточек / строк',node('input')),labels=field('Подписи, по одной на строку',node('textarea'));heading.maxLength=100;heading.placeholder='Название экрана';primary.maxLength=40;primary.value='Продолжить';count.type='number';count.min=1;count.max=8;count.value='4';labels.rows=4;labels.maxLength=648;labels.placeholder='Оставьте пустым для примера';
 let session=0,activeWrite=0,busy=false,previewValid=false,opener=null;
 const editable=()=>window.MeluetAccess?.pending!==true&&['owner','editor'].includes(window.MeluetAccess?.role||'owner');
 const spec=()=>({pattern:pattern.value,viewport:viewport.value,title:heading.value,primary:primary.value,count:Number(count.value),labels:labels.value});
 function access(){for(const n of options.querySelectorAll('input,textarea,select'))n.disabled=busy||!editable();add.disabled=busy||!editable()||!previewValid;if(!editable())status.textContent='Режим просмотра. Добавление доступно владельцу или редактору.';}
 function renderPreview(){
  if(!dialog.open)return;
  try{
   const result=wireframeObjects(spec());previewValid=true;const scale=Math.min((preview.clientWidth||480)/result.width,360/result.height);preview.replaceChildren();preview.style.height=Math.ceil(result.height*scale)+'px';preview.setAttribute('aria-label',WIREFRAME_PATTERNS.find(([key])=>key===result.pattern)[1]+' · '+result.viewport+' · '+result.objects.length+' редактируемых объектов');
   for(const o of result.objects.slice(1).sort((a,b)=>(a.z||0)-(b.z||0))){const n=node('div',o.text,'wireframes-preview-piece');n.setAttribute('aria-hidden','true');Object.assign(n.style,{left:o.x*scale+'px',top:o.y*scale+'px',width:o.w*scale+'px',height:o.h*scale+'px',fontSize:(o.fontSize||16)*scale+'px',color:o.ink||'#26313e',background:o.fill==='none'||o.type==='text'?'transparent':o.fill||'#fff',border:o.type==='text'||o.stroke==='none'?'none':Math.max(.5,(o.strokeWidth||1)*scale)+'px solid '+(o.stroke||'#c2cad5'),borderRadius:o.shape==='round'?8*scale+'px':'0',textAlign:o.type==='text'?'left':'center'});preview.append(n);}
   status.textContent=result.objects.length+' отдельных объектов. Подписи и размеры можно изменить после вставки.';add.disabled=busy||!editable();
  }catch(error){previewValid=false;preview.replaceChildren();preview.style.height='120px';status.textContent=error.message;add.disabled=true;}
 }
 function close(){session++;activeWrite++;busy=false;dialog.close();opener?.focus?.({preventScroll:true});}
 dismiss.onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 options.addEventListener('input',renderPreview);options.addEventListener('change',renderPreview);
 const changedBoard=()=>{if(dialog.open)close();},changedAccess=()=>{if(dialog.open)access();},resized=()=>{if(dialog.open)renderPreview();};window.addEventListener('meluet-board',changedBoard);window.addEventListener('meluet-access',changedAccess);window.addEventListener('resize',resized);
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;const epoch=session,origin=store.getBoardId?.(),current=()=>epoch===session&&origin===store.getBoardId?.()&&dialog.open;let write=0;
  try{
   if(!editable())throw Error('Для добавления макета нужны права редактора.');if(store.hasPending?.())throw Error('Дождитесь сохранения предыдущих правок.');
   const plan=planWireframes(store.getState(),spec());write=++activeWrite;busy=true;access();status.textContent='Сохранение…';await store.send(plan.command);if(!current())return;close();onTool('select');canvas.select(plan.frameId);fit();toast('Макет добавлен. Все элементы редактируются; отмена — одним действием.');
  }catch(error){if(current()){status.textContent=error.message;toast(error.message);}}
  finally{if(write===activeWrite&&current()){busy=false;access();}}
 };
 return{open(){if(dialog.open)return;opener=document.activeElement;session++;dialog.showModal();renderPreview();access();pattern.focus();},destroy(){session++;activeWrite++;window.removeEventListener('meluet-board',changedBoard);window.removeEventListener('meluet-access',changedAccess);window.removeEventListener('resize',resized);dialog.remove();}};
}
