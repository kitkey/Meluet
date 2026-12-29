import {tr, locale, apiFetch} from './i18n.js';
/** Private task estimates. Server roles and scoped cookies authorize every action. */
export function initEstimate({store,canvas,toast=()=>{},onTool=()=>{}}){
 const closeTitle=tr('Close', 'Закрыть');
 const nextScaleTitle=tr('Scale for the next round', 'Шкала следующего раунда');
 const discardTitle=tr('Discard local selection', 'Отбросить локальный выбор');
 const plural=new Intl.PluralRules(locale);
 const points=value=>{
  const endings={one:' балл',few:' балла',many:' баллов'};
  return value+tr(value===1?' point':' points', endings[plural.select(value)]||' баллов');
 };
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,action,cls)=>{const b=node('button',text,cls);b.type='button';b.onclick=action;return b;};
 const dialog=node('dialog',undefined,'estimate-dialog');dialog.setAttribute('aria-labelledby','estimate-title');document.body.append(dialog);
 const drafts=new Map();let state=null,context='',epoch=0,busy=false,pending=null,notice='',problem=false,confirming=false,finalChoice=null,nextScale='points',timer=null;
 const board=()=>store.getBoardId?.()||new URLSearchParams(location.search).get('board')||'default';
 const key=()=>context+':'+(state?.sessionId||'');
 const current=(origin,version)=>dialog.open&&context===origin&&board()===origin&&epoch===version;
 async function request(origin,body){
  const response=await apiFetch('/api/estimate?board='+encodeURIComponent(origin),{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body,cache:'no-store'});
  const data=await response.json();if(!response.ok){const e=Error(data.error||tr('Could not save your estimate. Try again.', 'Оценка не сохранена. Повторите запрос.'));e.status=response.status;throw e;}return data;
 }
 function close(){epoch++;clearInterval(timer);timer=null;dialog.close();}
 async function refresh(){
  if(busy||!dialog.open)return;const origin=context,version=epoch;
  try{const next=await request(origin);if(!current(origin,version))return;problem=false;if(!state||next.revision!==state.revision||next.role!==state.role||next.targetCurrent!==state.targetCurrent){state=next;render();}}
  catch(e){if(current(origin,version)){notice=e.message;problem=true;render();}}
 }
 async function open(){
  epoch++;context=board();state=null;notice=tr('Joining estimation round…', 'Подключение к оценке…');problem=false;confirming=false;finalChoice=null;nextScale='points';
  if(!dialog.open)dialog.showModal();render();const origin=context,version=epoch;
  try{let next=await request(origin);if(current(origin,version)&&['owner','editor'].includes(next.role))next=await request(origin,JSON.stringify({action:'join'}));if(current(origin,version)){state=next;notice='';render();}}
  catch(e){if(current(origin,version)){notice=e.message;problem=true;render();}}
  if(current(origin,version)){clearInterval(timer);timer=setInterval(()=>void refresh(),2000);}
 }
 async function send(payload,repeat=false){
  if(busy||board()!==context)return;
  if(pending&&!repeat){notice=tr('Check your previous request first. It still belongs to the original board.', 'Сначала проверьте предыдущий запрос. Он не будет изменён или перенесён на другую доску.');render();return;}
  if(repeat&&pending?.board!==context){notice=tr('Retry this request on the original board.', 'Повторите запрос на исходной доске.');render();return;}
  const origin=context,version=epoch,localKey=origin+':'+(payload.sessionId||''),choice=payload.value;
  const operation=repeat?pending:{board:origin,body:JSON.stringify({...payload,...(payload.action==='join'?{}:{opId:crypto.randomUUID()})})};
  pending=operation;busy=true;notice=tr('Waiting for the server…', 'Ожидаем подтверждения сервера…');render();
  try{
   const next=await request(origin,operation.body);if(pending===operation)pending=null;
   if(payload.action==='score'&&drafts.get(localKey)===choice)drafts.delete(localKey);
   if(current(origin,version)){state=next;notice=tr('The server confirmed your change.', 'Подтверждено сервером.');problem=false;confirming=false;render();}
  }catch(e){
   if(e.status&&e.status<500&&pending===operation)pending=null;
   if(current(origin,version)){notice=e.message;problem=true;render();}
  }finally{busy=false;if(dialog.open&&context===board())render();}
 }
 function selection(){const selected=canvas.selection||[];return selected.length===1?store.getState()?.objects?.[selected[0].id]:null;}
 function render(){
  dialog.replaceChildren();const head=node('header'),closeButton=button(closeTitle,close);
  head.append(node('h2',tr('Task estimation', 'Оценка задачи'),'estimate-title'),closeButton);head.firstChild.id='estimate-title';dialog.append(head);
  const status=node('p',notice,'estimate-notice');status.setAttribute('role',problem?'alert':'status');status.setAttribute('aria-live','polite');dialog.append(status);
  if(pending){
   const same=pending.board===context&&board()===context;
   dialog.append(node('p',same?
    tr('The server has not confirmed your last request. Retrying sends the same request again.', 'Ответ на предыдущий запрос ещё не подтверждён. Повтор отправит тот же запрос.'):
    tr('A request on the original board is still pending. Reopen that board to check it.', 'Неподтверждённый запрос остался на исходной доске. На эту доску он не переносится.')));
   if(same)dialog.append(button(tr('Retry the same request', 'Проверить тот же запрос'),()=>void send(JSON.parse(pending.body),true)));
  }
  if(!state){
   if(problem){
    dialog.append(node('p',tr('To keep estimates private, enable secure sharing and invite participants.', 'Скрытые оценки работают при включённом безопасном обмене. В локальном режиме сначала настройте доступ участников.')));
    dialog.append(button(tr('Open sharing settings', 'Открыть «Поделиться»'),()=>{
     close();document.querySelector('#share-open')?.click();
     toast(tr('Enable secure sharing and send each participant an editor link.', 'Включите безопасный обмен и выдайте участникам ссылки редакторов.'));
    }));
    dialog.append(button(tr('Reconnect', 'Повторить подключение'),()=>void open()));
   }
   if(drafts.size)dialog.append(node('p',tr('Your unsaved selection is still in this tab.', 'Локальный выбор остался только в этой вкладке.')),button(discardTitle,()=>{drafts.clear();render();}));
   return;
  }
  const owner=state.role==='owner',canScore=['owner','editor'].includes(state.role),phase={
   idle:tr('Waiting to start', 'Раунд ещё не начат'),
   collecting:tr('Collecting private estimates', 'Собираем скрытые оценки'),
   revealed:tr('Estimates revealed', 'Оценки раскрыты'),
   finalized:tr('Final estimate saved', 'Итог зафиксирован'),
   cancelled:tr('Round canceled', 'Раунд отменён')
  };
  dialog.append(node('p',phase[state.phase]||tr('Estimate', 'Оценка'),'estimate-phase'));
  const tshirt=state.scaleId==='tshirt';
  dialog.append(node('p',tr('Scale · ', 'Шкала раунда: ')+(state.scaleLabel||'Story points'),'estimate-scale'),node('p',state.scaleDescription||tr('Story points measure relative effort.', 'Относительная сложность в баллах.'),'estimate-scale-help'));

  if(state.task){
   dialog.append(node('h3',state.task.title),node('p',tr('Task · ', 'Задача: ')+state.task.id,'estimate-source'));
   if(!state.targetCurrent)dialog.append(node('p',tr(
    'The original task changed or was deleted. These estimates belong to its previous version. Start a new round to estimate a different task.',
    'Исходная задача изменена или удалена. Результаты остаются привязаны к прежней версии; итог для другой задачи не сохранится.'),'estimate-warning'));
  }
  if(state.phase==='collecting'){
   dialog.append(node('p',tr('Until estimates are revealed, each participant can see only their own estimate. This includes the owner. Tabs that share a browser cookie count as one participant.', 'До раскрытия каждый видит только свой балл. Даже владелец не получает чужие оценки. Вкладки с общей cookie считаются одним участником.')));
   if(canScore){
    dialog.append(button(tr('Join round', 'Подключиться к раунду'),()=>void send({action:'join'})));
    const choices=node('div',undefined,'estimate-choices');choices.setAttribute('role','group');choices.setAttribute('aria-label',tshirt?tr('Task size (T-shirt sizing)', 'Размер задачи по шкале T-shirt'):tr('Your estimate in story points', 'Ваша оценка в баллах'));
    const chosen=drafts.has(key())?drafts.get(key()):state.own?.value;
    for(const value of state.scale){const b=button(String(value),()=>{drafts.set(key(),value);render();});b.setAttribute('aria-pressed',String(chosen===value));b.setAttribute('aria-label',value==='?'?tr('Unable to estimate yet', 'Пока не могу оценить'):tshirt?tr('Size ', 'Размер ')+value:points(value));choices.append(b);}dialog.append(choices);
    dialog.append(node('p',drafts.has(key())?tr('Your selection is still local to this tab.', 'Выбор пока только в этой вкладке.'):state.own?(tshirt?tr('Saved size · ', 'Ваш размер подтверждён сервером: '):tr('Saved estimate · ', 'Ваш балл подтверждён сервером: '))+state.own.value:tr('Choose an estimate and save it.', 'Выберите балл и подтвердите отправку.'),'estimate-saved'));
    const save=button(tshirt?tr('Save my size', 'Сохранить мой размер'):tr('Save my estimate', 'Сохранить мой балл'),()=>void send({action:'score',sessionId:state.sessionId,value:drafts.get(key()),version:state.own?.version||0}),'estimate-primary');save.disabled=!drafts.has(key());dialog.append(save);
   }else dialog.append(node('p',tr('You can see the results after the reveal. Ask for an editor link to submit an estimate.', 'По ссылке просмотра можно увидеть результат после раскрытия. Для своего балла нужна ссылка редактора.')));
   if(owner){
    const actions=node('div',undefined,'estimate-actions');
    actions.append(
     button(tr('Reveal estimates', 'Раскрыть оценки'),()=>{confirming=true;render();}),
     button(tr('Cancel round', 'Отменить раунд'),()=>void send({action:'cancel',sessionId:state.sessionId,revision:state.revision})));
    dialog.append(actions);
    if(confirming)dialog.append(
     node('p',tr('All participants will see the saved estimates. Continue?', 'Все сохранённые баллы станут видны участникам. Продолжить?')),
     button(tr('Yes, reveal estimates', 'Да, раскрыть сохранённые баллы'),()=>void send({action:'reveal',sessionId:state.sessionId,revision:state.revision}),'estimate-primary'),
     button(tr('Keep collecting estimates', 'Продолжить сбор'),()=>{confirming=false;render();}));
   }
  }else if(state.result){
   const result=state.result,table=node('table');const cap=node('caption',tr('Estimates by value', 'Распределение раскрытых оценок'));table.append(cap);const head=node('tr');head.append(node('th',tshirt?tr('Size', 'Размер'):tr('Points', 'Баллы')),node('th',tr('Responses', 'Ответы')));table.append(head);
   for(const item of result.histogram){const row=node('tr');row.append(node('td',String(item.value)),node('td',String(item.count)));table.append(row);}dialog.append(table);
   if(tshirt)dialog.append(node('p',tr('The median is the middle size. If the two middle sizes differ, the median shows a range. T-shirt sizes have no numerical average.', 'Медиана — центральный размер; для двух разных центральных размеров показан интервал. Среднее в баллах для T-shirt не вычисляется.'),'estimate-scale-help'));
   if(result.count){
    const median=typeof result.median==='number' ? result.median.toLocaleString(locale)
     : result.median??(tshirt?tr('no sizes', 'нет оценок размера'):tr('no point estimates', 'нет числовых оценок'));
    const range=[result.minimum,result.maximum].map(v=>v??'—').join('–');
    dialog.append(node('p',tr(
     `Responses: ${result.count}. Median: ${median}. Range: ${range}. Unable to estimate: ${result.unknown}.`,
     `Ответов: ${result.count}. Медиана: ${median}. Диапазон: ${range}. «Не могу оценить»: ${result.unknown}.`
    )));
   }else dialog.append(node('p',tr('No saved estimates yet.', 'Пока нет сохранённых оценок.')));
   if(state.phase==='finalized')dialog.append(node('p',tr('Final estimate · ', 'Итог для этой задачи: ')+(tshirt?result.final+' (T-shirt)':points(result.final)),'estimate-final'));
   else if(owner){
    const text=tshirt?tr('Final size', 'Итоговый размер'):tr('Final estimate', 'Итоговый балл');
    const label=node('label',text),select=node('select');
    select.setAttribute('aria-label',text);
    const empty=node('option',tr('Choose a value', 'Выберите итог'));empty.value='';select.append(empty);
    for(const value of state.scale.filter(x=>x!=='?')){
     const option=node('option',String(value));option.value=String(value);select.append(option);
    }
    select.value=finalChoice===null?'':String(finalChoice);
    select.onchange=()=>{finalChoice=select.value===''?null:tshirt?select.value:Number(select.value);render();};
    label.append(select);dialog.append(label);
    const saveTitle=tshirt?tr('Save size for this round', 'Зафиксировать размер в раунде'):
     state.task?.type==='task'?tr('Save estimate to task', 'Зафиксировать итог в задаче'):tr('Save final estimate', 'Зафиксировать итог');
    const finalize=button(saveTitle,()=>void send({action:'finalize',sessionId:state.sessionId,revision:state.revision,value:finalChoice}),'estimate-primary');
    finalize.disabled=finalChoice===null||!state.targetCurrent;dialog.append(finalize);
   }
  }
  if(owner&&state.phase!=='collecting'){
   const scaleLabel=node('label',nextScaleTitle,'estimate-next-scale'),scaleSelect=node('select');scaleSelect.setAttribute('aria-label',nextScaleTitle);
   for(const [id,title] of [['points',tr('Story points', 'Story points — баллы')],['tshirt',tr('T-shirt sizes', 'T-shirt — размеры')]]){const option=node('option',title);option.value=id;scaleSelect.append(option);}scaleSelect.value=nextScale;scaleSelect.onchange=()=>{nextScale=scaleSelect.value;render();};scaleLabel.append(scaleSelect);dialog.append(scaleLabel);
   dialog.append(node('p',nextScale==='tshirt'?tr('Choose XS, S, M, L, XL or XXL. Sizes leave the points on the task card unchanged.', 'Новый раунд: XS, S, M, L, XL, XXL. Размер не превращается в числовые баллы карточки.'):tr('Choose 0, 1, 2, 3, 5, 8, 13, 21, 34, 55 or 89 points.', 'Новый раунд: 0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89 баллов.'),'estimate-scale-help'));

   const selected=selection(),valid=selected&&['sticky','text','task'].includes(selected.type);dialog.append(node('p',valid?tr('Selected task · ', 'Выбрана задача: ')+(selected.text||selected.id).slice(0,160):tr('Select a single task, sticky note or text block on the board.', 'Выберите одну задачу, заметку или текст на холсте.')));
   dialog.append(button(tr('Select a task on the board', 'Выбрать задачу на холсте'),()=>{close();onTool('select');toast(tr('Select a task, sticky note or text block, then reopen Task estimation.', 'Выберите одну заметку или текст, затем откройте «Оценка задачи».'));}));
   const start=button(tr('Start a private round', 'Начать новый скрытый раунд'),()=>void send({action:'start',scaleId:nextScale,revision:state.revision,objectId:selected.id,objectVersion:selected.version}),'estimate-primary');start.disabled=!valid;dialog.append(start);
  }
  if([...drafts.keys()].some(k=>k!==key()))dialog.append(node('p',tr('Your unsaved selection from another round stays in this tab. The new round starts with no selection.', 'Локальный выбор из другого раунда сохранён в памяти этой вкладки и не отправится в новый раунд.')));
  if(drafts.size)dialog.append(button(discardTitle,()=>{drafts.clear();render();}));
  if(busy)for(const b of dialog.querySelectorAll('button,select'))if(b!==closeButton)b.disabled=true;
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 window.addEventListener('meluet-board',()=>{if(dialog.open){epoch++;state=null;notice=tr('The board changed. Reopen Task estimation.', 'Доска сменилась. Откройте оценку заново.');clearInterval(timer);render();}});
 const hasDraft=()=>busy||pending||drafts.size;
 window.addEventListener('meluet-before-language-change',event=>{if(hasDraft())event.preventDefault();});
 window.addEventListener('beforeunload',event=>{if(hasDraft()){event.preventDefault();event.returnValue='';}});
 return {open};
}
