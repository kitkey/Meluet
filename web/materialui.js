import {formats,makeFile,attachment,attachView,recognize} from './extramedia.js';
import {isMaterial,names,emoji,examples,inputs,activity,materialObjects,spinnerResult,votePatch,safeLink} from './materials.js';
const node=(tag,label='',cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=label;return el;};
const button=(text,action,cls='')=>{const b=node('button',text,cls);b.type='button';b.onclick=action;return b;};
const editor=()=>['owner','editor'].includes(window.MeluetAccess?.role);
const labels={...names,upload:'Видео, GIF или PDF',ink:'Распознать рисунок',org:'Оргструктура',grid:'Сетка'};
const groups=[['Для работы',['paper-doc','paper-code','paper-notes','paper-link','paper-emoji','upload']],['Для встречи',['paper-poll','paper-scale','paper-wheel','paper-stack','paper-flip']],['Для схем',['org','grid','ink']]];
export function initMaterials({store,canvas,studio,toast,getMe}){
 const dlg=node('dialog','','material-dialog wb-local-ui');
 dlg.setAttribute('aria-labelledby','material-title');document.body.append(dlg);
 let busy=false,dirty=false,epoch=0;
 const discard=()=>!busy&&(!dirty||confirm('Закрыть без сохранения изменений?'));
 function close(){if(discard()){epoch++;dlg.close();}}
 dlg.oncancel=e=>{e.preventDefault();close();};
 window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
 function load(key,original=null){
  const boardId=store.getBoardId(),token=++epoch;
  const stillHere=()=>token===epoch&&boardId===store.getBoardId();
  const head=node('header'),title=node('h2',labels[key]),body=node('section','','mat-form'),bar=node('footer'),alert=node('p','','mat-alert');
  title.id='material-title';alert.setAttribute('role','alert');
  const end=button('Закрыть',close);
  head.append(title,end);dlg.replaceChildren(head,body,alert,bar);busy=false;dirty=false;
  const input=node('textarea');input.autocomplete='off';input.spellcheck=key!=='paper-code';input.maxLength=19500;
  input.setAttribute('aria-label','Содержимое');
  function accepted(){if(token===epoch){dirty=false;busy=false;dlg.close();epoch++;}}
  function current(){
    if(!stillHere())throw Error('Доска сменилась. Сохраните текст отдельно.');
    if(!editor())throw Error('Для изменений нужны права редактора.');
    if(!original)return;
    const state=store.getState(),item=state?.objects[original.id];
    if(!item||item.version!==original.version)throw Error('Объект изменился. Скопируйте свой текст и откройте его заново.');
    if(item.locked||state.objects[item.layer]?.locked)throw Error('Объект или слой заблокирован.');
  }
  async function submit(action){
    if(busy)return;
    alert.textContent='';
    try{
      current();busy=true;bar.inert=body.inert=true;end.disabled=true;
      await action();
      if(stillHere())accepted();
    }catch(error){if(token===epoch)alert.textContent=error.message;}
    finally{if(token===epoch){busy=false;bar.inert=body.inert=false;end.disabled=false;}}
  }
  function patch(data){
    return store.send({type:'batch',changes:[{action:'update',id:original.id,version:original.version,patch:data}]});
  }
  function action(label,fn){
    const b=button(label,()=>submit(fn),'mat-primary');bar.append(b);return b;
  }
  function edit(value){
    body.replaceChildren(node('p',inputs[key],'mat-help'),input);bar.replaceChildren();
    input.value=value;input.rows=['paper-link','paper-emoji','paper-stack'].includes(key)?3:10;
    input.oninput=()=>{dirty=input.value!==value;};
    if(key==='paper-code')input.classList.add('mat-source');
    if(key==='paper-emoji'){
      const list=node('div','','mat-emoji');
      for(const symbol of emoji)list.append(button(symbol,()=>{input.value=symbol;input.oninput();}));
      body.append(list);
    }
    if(['paper-code','paper-doc','paper-notes'].includes(key)){
      const exportButton=button('Скачать текст',()=>{
       const a=node('a'),url=URL.createObjectURL(new Blob([input.value],{type:'text/plain;charset=utf-8'}));
       a.href=url;a.download=key==='paper-code'?'Фрагмент.txt':'Заметка.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
      });bar.append(exportButton);
    }
    if(original&&key==='paper-link'){
      const url=safeLink(original.text);
      if(url){const a=node('a','Открыть '+url.hostname);a.href=url.href;a.rel='noopener noreferrer';a.target='_blank';bar.append(a);}
    }
    const save=action(original?'Сохранить':'Добавить на доску',async()=>{
      const objects=materialObjects(key,input.value);
      if(original)await patch({text:objects[0].text,...(key==='paper-poll'?{h:objects[0].h}:{})});
      else await studio.insert(objects);
    });
    input.onkeydown=e=>{
     if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save.click();}
     if(e.key==='Tab'&&!e.shiftKey&&key==='paper-code'&&e.altKey){e.preventDefault();input.setRangeText('  ',input.selectionStart,input.selectionEnd,'end');input.oninput();}
    };
    input.focus();
  }
  function activityPanel(){
    const a=activity(original);
    const wheel=key==='paper-wheel';
    body.append(node('h3',wheel?'Варианты':a.lines[0]));
    if(wheel){
      body.append(node('p',a.lines.join(' · ')));
      if(a.winner!==-1)body.append(node('p','Выбрано — '+a.lines[a.winner],'mat-result'));
      action('Выбрать случайно',async()=>{
        const winner=spinnerResult(a.lines.length);
        await patch({text:JSON.stringify({lines:a.lines,winner})});
        if(stillHere())toast('Выпало — '+a.lines[winner]);
      });
    }else{
      body.append(node('p','Все видят ответы. Нажмите повторно, чтобы снять свой голос.','mat-help'));
      const me=getMe();
      const counted=a.votes.find(v=>v[0]===me.actor);
      for(let i=0;i<a.counts.length;i++){
        const option=key==='paper-poll'?a.lines[i+1]:String(i+1)+(i===0?' · '+a.lines[1]:i===4?' · '+a.lines[2]:'');
        const b=button(option+'  ·  '+a.counts[i],()=>submit(()=>patch(votePatch(original,me.actor,me.name,i))),'mat-vote');
        b.setAttribute('aria-pressed',String(counted?.[2]===i));b.dataset.answer=i;
        body.append(b);
        const voters=a.votes.filter(v=>v[2]===i).map(v=>v[1]);
        if(voters.length)body.append(node('p',voters.join(', '),'mat-caption'));
      }
    }
    if(!a.votes.length)bar.prepend(button('Изменить варианты',()=>edit(a.lines.join('\n'))));
  }
  function stack(){
    body.append(node('p',original.text,'mat-result'));
    bar.append(button('Изменить текст',()=>edit(original.text)));
    action('Взять стикер',async()=>{
      const id=crypto.randomUUID(),s=store.getState(),existing=Object.values(s.objects);
      const x=original.x+original.w+24,y=original.y;
      let pos;
      for(let i=0;i<60;i++){
       const a=x+i%6*204,b=y+Math.floor(i/6)*140;
       if(!existing.some(o=>o.type!=='layer'&&o.type!=='edge'&&o.shape!=='frame'&&o.x+o.w>a&&o.y+o.h>b&&o.x<a+180&&o.y<b+118)){pos={x:a,y:b};break;}
      }
      if(!pos)throw Error('Освободите место справа от стопки.');
      await store.send({type:'batch',revision:s.revision,changes:[{action:'create',object:{id,type:'sticky',...pos,w:180,h:118,text:original.text,color:'yellow',...(original.layer?{layer:original.layer}:{})}}]});
      if(stillHere())canvas.focus(id);
    });
  }
  if(!dlg.open)dlg.showModal();
  try{
   if(original&&attachment(original)){
      const clean=attachView(original,body);
      dlg.addEventListener('close',clean,{once:true});
      const shutdown=()=>{clean();if(token===epoch&&dlg.open)dlg.close();};
      window.addEventListener('meluet-board',shutdown,{once:true});
      dlg.addEventListener('close',()=>window.removeEventListener('meluet-board',shutdown),{once:true});
   }else if(key==='upload'){
      const input=node('input');input.type='file';input.accept=formats;input.setAttribute('aria-label','Выберите файл');
      input.style.maxWidth='100%';
      body.append(node('p','MP4, WebM, GIF или PDF до 1 МиБ. Файл сохраняется вместе с доской и доступен её участникам.','mat-help'),input);
      action('Добавить файл',async()=>{
       const f=await makeFile(input.files?.[0]);current();await studio.insert([f]);
      });
   }else if(key==='ink'){
      const target=canvas.selectedIds.length===1?canvas.find(canvas.selectedIds[0]):null;
      const shape=recognize(target);
      body.append(node('p','Распознанная форма — '+({rect:'прямоугольник',line:'линия',ellipse:'овал',diamond:'ромб'})[shape.shape]+'. Исходный штрих останется на месте.'));
      action('Добавить фигуру',async()=>{
        if(store.getState().objects[target.id]?.version!==target.version)throw Error('Штрих изменился. Выберите его заново.');
        await studio.insert([shape]);
      });
   }else if(original&&['paper-wheel','paper-scale','paper-poll'].includes(key))activityPanel();
   else if(original&&key==='paper-stack')stack();
   else if(original&&key==='paper-flip'){
     const sides=original.text.split('\n');
     body.append(node('p',sides[0],'mat-result'),node('p','Переворот увидят все участники. Текст второй стороны хранится на доске.','mat-help'));
     if(editor()){
       bar.append(button('Изменить обе стороны',()=>edit(original.text)));
       action('Перевернуть',()=>patch({text:materialObjects(key,sides.slice().reverse().join('\n'))[0].text}));
     }else{
       bar.append(button('Посмотреть оборот',()=>{body.firstChild.textContent=sides[1]||'';}));
     }
   }
   else edit(original?.text??examples[key]);
  }catch(err){alert.textContent=err.message;}
 }
 function launch(key){
  if(!editor())return toast('Для добавления нужны права редактора.');
  studio.close();load(key);
 }
 canvas.cb.onMaterial=id=>{
  const item=store.getState()?.objects[id];
  if(isMaterial(item))load(item.shape,item);
 };
 const menu=node('section','','materials-menu');
 for(const [heading,keys]of groups){
   const section=node('div');section.append(node('h3',heading));
   for(const k of keys){
    const b=button(labels[k],()=>launch(k));b.dataset.material=k;section.append(b);
   }
   menu.append(section);
 }
 const tabs=document.querySelector('#studio .studio-tabs');
 const extra=button('Ещё элементы',()=>{
  studio.open('materials');document.querySelector('#studio .studio-body').replaceChildren(menu);
 });
 extra.dataset.tab='materials';tabs.append(extra);
 document.querySelector('#open-materials').addEventListener('click',()=>extra.click());
 return {open:launch};
}
