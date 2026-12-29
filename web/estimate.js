/** Private task estimates. Server roles and scoped cookies authorize every action. */
export function initEstimate({store,canvas,toast=()=>{},onTool=()=>{}}){
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,action,cls)=>{const b=node('button',text,cls);b.type='button';b.onclick=action;return b;};
 const dialog=node('dialog',undefined,'estimate-dialog');dialog.setAttribute('aria-labelledby','estimate-title');document.body.append(dialog);
 const drafts=new Map();let state=null,context='',epoch=0,busy=false,pending=null,notice='',problem=false,confirming=false,finalChoice=null,nextScale='points',timer=null;
 const board=()=>store.getBoardId?.()||new URLSearchParams(location.search).get('board')||'default';
 const key=()=>context+':'+(state?.sessionId||'');
 const current=(origin,version)=>dialog.open&&context===origin&&board()===origin&&epoch===version;
 async function request(origin,body){
  const response=await fetch('/api/estimate?board='+encodeURIComponent(origin),{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body,cache:'no-store'});
  const data=await response.json();if(!response.ok){const e=Error(data.error||'Оценка не сохранена. Повторите запрос.');e.status=response.status;throw e;}return data;
 }
 function close(){epoch++;clearInterval(timer);timer=null;dialog.close();}
 async function refresh(){
  if(busy||!dialog.open)return;const origin=context,version=epoch;
  try{const next=await request(origin);if(!current(origin,version))return;problem=false;if(!state||next.revision!==state.revision||next.role!==state.role||next.targetCurrent!==state.targetCurrent){state=next;render();}}
  catch(e){if(current(origin,version)){notice=e.message;problem=true;render();}}
 }
 async function open(){
  epoch++;context=board();state=null;notice='Подключение к оценке…';problem=false;confirming=false;finalChoice=null;nextScale='points';
  if(!dialog.open)dialog.showModal();render();const origin=context,version=epoch;
  try{let next=await request(origin);if(current(origin,version)&&['owner','editor'].includes(next.role))next=await request(origin,JSON.stringify({action:'join'}));if(current(origin,version)){state=next;notice='';render();}}
  catch(e){if(current(origin,version)){notice=e.message;problem=true;render();}}
  if(current(origin,version)){clearInterval(timer);timer=setInterval(()=>void refresh(),2000);}
 }
 async function send(payload,repeat=false){
  if(busy||board()!==context)return;
  if(pending&&!repeat){notice='Сначала проверьте предыдущий запрос. Он не будет изменён или перенесён на другую доску.';render();return;}
  if(repeat&&pending?.board!==context){notice='Повторите запрос на исходной доске.';render();return;}
  const origin=context,version=epoch,localKey=origin+':'+(payload.sessionId||''),choice=payload.value;
  const operation=repeat?pending:{board:origin,body:JSON.stringify({...payload,...(payload.action==='join'?{}:{opId:crypto.randomUUID()})})};
  pending=operation;busy=true;notice='Ожидаем подтверждения сервера…';render();
  try{
   const next=await request(origin,operation.body);if(pending===operation)pending=null;
   if(payload.action==='score'&&drafts.get(localKey)===choice)drafts.delete(localKey);
   if(current(origin,version)){state=next;notice='Подтверждено сервером.';problem=false;confirming=false;render();}
  }catch(e){
   if(e.status&&e.status<500&&pending===operation)pending=null;
   if(current(origin,version)){notice=e.message;problem=true;render();}
  }finally{busy=false;if(dialog.open&&context===board())render();}
 }
 function selection(){const selected=canvas.selection||[];return selected.length===1?store.getState()?.objects?.[selected[0].id]:null;}
 function render(){
  dialog.replaceChildren();const head=node('header');head.append(node('h2','Оценка задачи','estimate-title'),button('Закрыть',close));head.firstChild.id='estimate-title';dialog.append(head);
  const status=node('p',notice,'estimate-notice');status.setAttribute('role',problem?'alert':'status');status.setAttribute('aria-live','polite');dialog.append(status);
  if(pending){const same=pending.board===context&&board()===context;dialog.append(node('p',same?'Ответ на предыдущий запрос ещё не подтверждён. Повтор отправит тот же запрос.':'Неподтверждённый запрос остался на исходной доске. На эту доску он не переносится.'));if(same)dialog.append(button('Проверить тот же запрос',()=>void send(JSON.parse(pending.body),true)));}
  if(!state){
   if(problem){dialog.append(node('p','Скрытые оценки работают при включённом безопасном обмене. В локальном режиме сначала настройте доступ участников.'));dialog.append(button('Открыть «Поделиться»',()=>{close();document.querySelector('#share-open')?.click();toast('Включите безопасный обмен и выдайте участникам ссылки редакторов.');}));dialog.append(button('Повторить подключение',()=>void open()));}if(drafts.size)dialog.append(node('p','Локальный выбор остался только в этой вкладке.'),button('Отбросить локальный выбор',()=>{drafts.clear();render();}));return;
  }
  const owner=state.role==='owner',canScore=['owner','editor'].includes(state.role),phase={idle:'Раунд ещё не начат',collecting:'Собираем скрытые оценки',revealed:'Оценки раскрыты',finalized:'Итог зафиксирован',cancelled:'Раунд отменён'};
  dialog.append(node('p',phase[state.phase]||'Оценка','estimate-phase'));
  const tshirt=state.scaleId==='tshirt';
  dialog.append(node('p','Шкала раунда: '+(state.scaleLabel||'Story points'),'estimate-scale'),node('p',state.scaleDescription||'Относительная сложность в баллах.','estimate-scale-help'));

  if(state.task){dialog.append(node('h3',state.task.title),node('p','Задача: '+state.task.id,'estimate-source'));if(!state.targetCurrent)dialog.append(node('p','Исходная задача изменена или удалена. Результаты остаются привязаны к прежней версии; итог для другой задачи не сохранится.','estimate-warning'));}
  if(state.phase==='collecting'){
   dialog.append(node('p','До раскрытия каждый видит только свой балл. Даже владелец не получает чужие оценки. Вкладки с общей cookie считаются одним участником.'));
   if(canScore){
    dialog.append(button('Подключиться к раунду',()=>void send({action:'join'})));
    const choices=node('div',undefined,'estimate-choices');choices.setAttribute('role','group');choices.setAttribute('aria-label',tshirt?'Размер задачи по шкале T-shirt':'Ваша оценка в баллах');
    const chosen=drafts.has(key())?drafts.get(key()):state.own?.value;
    for(const value of state.scale){const b=button(String(value),()=>{drafts.set(key(),value);render();});b.setAttribute('aria-pressed',String(chosen===value));b.setAttribute('aria-label',value==='?'?'Пока не могу оценить':tshirt?'Размер '+value:value+' баллов');choices.append(b);}dialog.append(choices);
    dialog.append(node('p',drafts.has(key())?'Выбор пока только в этой вкладке.':state.own?(tshirt?'Ваш размер подтверждён сервером: ':'Ваш балл подтверждён сервером: ')+state.own.value:'Выберите балл и подтвердите отправку.','estimate-saved'));
    const save=button(tshirt?'Сохранить мой размер':'Сохранить мой балл',()=>void send({action:'score',sessionId:state.sessionId,value:drafts.get(key()),version:state.own?.version||0}),'estimate-primary');save.disabled=!drafts.has(key());dialog.append(save);
   }else dialog.append(node('p','По ссылке просмотра можно увидеть результат после раскрытия. Для своего балла нужна ссылка редактора.'));
   if(owner){const actions=node('div',undefined,'estimate-actions');actions.append(button('Раскрыть оценки',()=>{confirming=true;render();}),button('Отменить раунд',()=>void send({action:'cancel',sessionId:state.sessionId,revision:state.revision})));dialog.append(actions);if(confirming)dialog.append(node('p','Все сохранённые баллы станут видны участникам. Продолжить?'),button('Да, раскрыть сохранённые баллы',()=>void send({action:'reveal',sessionId:state.sessionId,revision:state.revision}),'estimate-primary'),button('Продолжить сбор',()=>{confirming=false;render();}));}
  }else if(state.result){
   const result=state.result,table=node('table');const cap=node('caption','Распределение раскрытых оценок');table.append(cap);const head=node('tr');head.append(node('th',tshirt?'Размер':'Баллы'),node('th','Ответы'));table.append(head);
   for(const item of result.histogram){const row=node('tr');row.append(node('td',String(item.value)),node('td',String(item.count)));table.append(row);}dialog.append(table);
   if(tshirt)dialog.append(node('p','Медиана — центральный размер; для двух разных центральных размеров показан интервал. Среднее в баллах для T-shirt не вычисляется.','estimate-scale-help'));
   dialog.append(node('p',result.count?`Ответов: ${result.count}. Медиана: ${result.median??(tshirt?'нет оценок размера':'нет числовых оценок')}. Диапазон: ${result.minimum??'—'}–${result.maximum??'—'}. «Не могу оценить»: ${result.unknown}.`:'Пока нет сохранённых оценок.'));
   if(state.phase==='finalized')dialog.append(node('p','Итог для этой задачи: '+result.final+(tshirt?' (T-shirt)':' баллов'),'estimate-final'));
   else if(owner){const label=node('label',tshirt?'Итоговый размер':'Итоговый балл');const select=node('select');select.setAttribute('aria-label',tshirt?'Итоговый размер':'Итоговый балл');const empty=node('option','Выберите итог');empty.value='';select.append(empty);for(const value of state.scale.filter(x=>x!=='?')){const option=node('option',String(value));option.value=String(value);select.append(option);}select.value=finalChoice===null?'':String(finalChoice);select.onchange=()=>{finalChoice=select.value===''?null:tshirt?select.value:Number(select.value);render();};label.append(select);dialog.append(label);const finalize=button(tshirt?'Зафиксировать размер в раунде':state.task?.type==='task'?'Зафиксировать итог в задаче':'Зафиксировать итог',()=>void send({action:'finalize',sessionId:state.sessionId,revision:state.revision,value:finalChoice}),'estimate-primary');finalize.disabled=finalChoice===null||!state.targetCurrent;dialog.append(finalize);}
  }
  if(owner&&state.phase!=='collecting'){
   const scaleLabel=node('label','Шкала следующего раунда'),scaleSelect=node('select');scaleSelect.setAttribute('aria-label','Шкала следующего раунда');
   for(const [id,title] of [['points','Story points — баллы'],['tshirt','T-shirt — размеры']]){const option=node('option',title);option.value=id;scaleSelect.append(option);}scaleSelect.value=nextScale;scaleSelect.onchange=()=>{nextScale=scaleSelect.value;render();};scaleLabel.append(scaleSelect);dialog.append(scaleLabel);
   dialog.append(node('p',nextScale==='tshirt'?'Новый раунд: XS, S, M, L, XL, XXL. Размер не превращается в числовые баллы карточки.':'Новый раунд: 0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89 баллов.','estimate-scale-help'));

   const selected=selection(),valid=selected&&['sticky','text','task'].includes(selected.type);dialog.append(node('p',valid?'Выбрана задача: '+(selected.text||selected.id).slice(0,160):'Выберите одну задачу, заметку или текст на холсте.'));
   dialog.append(button('Выбрать задачу на холсте',()=>{close();onTool('select');toast('Выберите одну заметку или текст, затем откройте «Оценка задачи».');}));
   const start=button('Начать новый скрытый раунд',()=>void send({action:'start',scaleId:nextScale,revision:state.revision,objectId:selected.id,objectVersion:selected.version}),'estimate-primary');start.disabled=!valid;dialog.append(start);
  }
  if([...drafts.keys()].some(k=>k!==key()))dialog.append(node('p','Локальный выбор из другого раунда сохранён в памяти этой вкладки и не отправится в новый раунд.'));
  if(drafts.size)dialog.append(button('Отбросить локальный выбор',()=>{drafts.clear();render();}));
  if(busy)for(const b of dialog.querySelectorAll('button,select'))if(b.textContent!=='Закрыть')b.disabled=true;
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 window.addEventListener('meluet-board',()=>{if(dialog.open){epoch++;state=null;notice='Доска сменилась. Откройте оценку заново.';clearInterval(timer);render();}});
 window.addEventListener('beforeunload',event=>{if(pending||drafts.size){event.preventDefault();event.returnValue='';}});
 return {open};
}
