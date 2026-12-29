import {tr} from './i18n.js';
import {validateTask,taskLines} from './taskdata.js';
import {validBoxPort} from './boxports.js';
import {votingResults} from './session.js';
import {parseTasks,planTasks,taskText} from './meetbot.js';
/** Spreadsheet parser: quoted delimiters, embedded newlines, CRLF and Excel TSV. */
export function parseDelimited(source, delimiter) {
  const text = String(source).replace(/^\uFEFF/, '');
  if (text.length > 2000000) throw new Error(tr('The table exceeds 2 million characters. Split it into smaller files.', 'Таблица больше 2 МБ. Разделите её на несколько файлов.'));
  if (!delimiter) {
    const first = text.split(/\r?\n/, 1)[0];
    delimiter = ['\t', ';', ','].sort((a,b) => first.split(b).length - first.split(a).length)[0];
  }
  const rows = []; let row = [], value = '', quoted = false;
  for (let i=0; i<text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i+1] === '"') { value += '"'; i++; }
      else if (quoted || value === '') quoted = !quoted;
      else value += c;
    } else if (c === delimiter && !quoted) { row.push(value); value=''; }
    else if ((c === '\r' || c === '\n') && !quoted) {
      if (c === '\r' && text[i+1] === '\n') i++;
      row.push(value); if (row.some(cell => cell.trim())) rows.push(row); row=[]; value='';
    } else value += c;
  }
  if (quoted) throw new Error(tr('A quoted field is missing its closing quote. Check the CSV or paste the cells from Excel.', 'Не закрыты кавычки в таблице. Проверьте CSV или вставьте данные из Excel.'));
  row.push(value); if (row.some(cell => cell.trim())) rows.push(row);
  if (rows.length > 1000) throw new Error(tr('Import up to 1,000 rows at a time.', 'Можно добавить до 1000 строк за один импорт.'));
  return rows;
}

export function toCSV(rows,numberColumns=[]) {
  return '\uFEFF' + rows.map((row,ri) => row.map((value,ci) => {
    let text = String(value ?? '');
    // Keep imported spreadsheet formulas inert when the CSV is opened in Excel.
    const provenNumber=ri>0&&numberColumns.includes(ci)&&/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(text)&&Number.isFinite(Number(text))&&Math.abs(Number(text))<=1e15;
    if (!provenNumber&&/^[\s]*[=+@-]/.test(text) && text!=='=') text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n');
}

export function downloadFile(name, data, mime='application/json') {
  const blob = data instanceof Blob ? data : new Blob([data], {type:mime+';charset=utf-8'});
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href=url; link.download=name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Host supplies the board operations; imported content is never inserted as HTML. */
export function captureExportSnapshot(store,{allowPending=false,hasLocalEdits=()=>false,boardId=store.getBoardId?.()}={}) {
  if(store.getBoardId?.()!==boardId)throw Error(tr('You switched boards. Open Export again.', 'Выбрана другая доска. Откройте экспорт заново.'));
  if(!allowPending&&(store.hasPending?.()||hasLocalEdits()))throw Error(tr('Some edits are still pending. Wait for them to save or choose the last confirmed version.', 'Не все правки подтверждены. Дождитесь сохранения или явно выберите последнюю полученную версию.'));
  const {title,objects,voting,revision}=store.getState();
  // Rendering SVG/PNG/PDF can await fonts or images. Keep every format on one snapshot.
  return {boardId,revision,board:JSON.parse(JSON.stringify({title,objects,voting}))};
}

export function initExchange({root=document.body,store,toast=()=>{},getViewportCenter=()=>({x:0,y:0}),fit=()=>{},hasLocalEdits=()=>false,canConfirm=()=>true,getWriteFailures=()=>0}) {
  const importBoard=async(board,revision)=>{if(window.MeluetAccess&&window.MeluetAccess.role!=='owner')throw Error(tr('Only the owner can replace the board from a backup. You can still add a table to this board.', 'Замена доски из резервной копии доступна владельцу. Табличные данные можно добавить без замены.'));await store.send({type:'replace',revision,board});};
  const addNotes=async(notes,{layout,origin})=>{
    if(notes.length>500)throw new Error(tr('You can add up to 500 sticky notes at once. Split the table into smaller batches.', 'Можно добавить до 500 стикеров за один раз. Разделите таблицу на части.'));
    const groups=[...new Set(notes.map(note=>note.group))];
    const offsets=new Map();
    const changes=notes.map((note,index)=>{
      let column=layout==='column'?0:index%4,row=layout==='column'?index:Math.floor(index/4);
      if(layout==='groups'){column=groups.indexOf(note.group);row=offsets.get(note.group)||0;offsets.set(note.group,row+1);}
      return {action:'create',object:{id:crypto.randomUUID(),type:'sticky',x:origin.x+column*210,y:origin.y+row*146,w:182,h:118,text:[note.title,note.text].filter(Boolean).join('\n'),color:['yellow','pink','blue','green','lilac','orange'][layout==='groups'?column%6:0]}};
    });
    await store.send({type:'batch',changes});fit();
  };
  const dialog = document.createElement('dialog');
  dialog.className='exchange-dialog';
  dialog.dataset.testid='exchange-dialog';
  dialog.setAttribute('aria-labelledby','exchange-title');
  root.append(dialog);
  let previousFocus,exportTimer,exchangeSession=0;
  const invalidateImport=()=>{exchangeSession++;};
  window.addEventListener('meluet-board',invalidateImport);
  function stopExportWatch(){clearInterval(exportTimer);exportTimer=undefined;}
  function close() { exchangeSession++;stopExportWatch();dialog.close(); previousFocus?.focus(); }
  dialog.addEventListener('close',stopExportWatch);
  dialog.addEventListener('cancel',()=>{exchangeSession++;});
  function shell(title) {
    exchangeSession++;
    stopExportWatch();
    previousFocus=document.activeElement;
    dialog.replaceChildren();
    const header=element('header','exchange-heading');
    const heading=element('h2','',title); heading.id='exchange-title';
    const dismiss=button(tr('Close', 'Закрыть'), close); dismiss.className='exchange-close';
    header.append(heading,dismiss); dialog.append(header);
    if (!dialog.open) dialog.showModal();
  }
  dialog.addEventListener('click', event=>{if(event.target===dialog && (event.offsetX<0 || event.offsetY<0 || event.offsetX>dialog.clientWidth || event.offsetY>dialog.clientHeight))close();});
  function openImport(initial='') {
    shell(tr('Add to board', 'Добавить на доску'));
    const session=exchangeSession,sourceBoard=store.getBoardId?.();let fileSelection=0;
    const help=element('p','exchange-help',tr('Paste cells from Excel, CSV or TSV. Editors can add tables and meeting tasks alongside existing work. Owners can restore an editable board from a Meluet JSON, SVG or PNG export. You\'ll be asked to confirm before replacing the board.', 'Вставьте Excel, CSV или TSV. Владелец может восстановить JSON, SVG или PNG со всеми редактируемыми объектами; замена потребует подтверждения. Редактор добавляет таблицы и задачи Протоколиста рядом с существующей работой.'));
    const input=element('textarea','exchange-input'); input.dataset.testid='table-input'; input.rows=5; input.placeholder=tr('Title\tDescription\nSimplify sign-up\tRemove extra fields', 'Название\tОписание\nУпростить регистрацию\tУбрать лишние поля'); input.value=initial; input.setAttribute('aria-label',tr('Table from clipboard', 'Таблица из буфера обмена'));
    const error=element('p','exchange-error'); error.setAttribute('role','alert');
    const preview=element('div','exchange-preview');
    const settings=element('div','exchange-settings');
    const file=document.createElement('input'); file.type='file'; file.accept='.csv,.tsv,.txt,.json,.svg,.png,.jpg,.jpeg,.webp'; file.id='exchange-file';
    const fileLabel=element('label','exchange-file-label',tr('Choose file', 'Выбрать файл')); fileLabel.htmlFor=file.id;
    file.className='exchange-file';
    const headers=document.createElement('input'); headers.type='checkbox'; headers.checked=true;
    const headersLabel=element('label','exchange-check'); headersLabel.append(headers,document.createTextNode(tr('Use the first row as headers', 'Первая строка — заголовки')));
    const titleSelect=document.createElement('select'), bodySelect=document.createElement('select'), groupSelect=document.createElement('select'), layout=document.createElement('select');
    [['grid',tr('Grid', 'Сеткой')],['column',tr('Single column', 'Одним столбцом')],['groups',tr('By group', 'По группам')]].forEach(([v,t])=>layout.add(new Option(t,v)));
    settings.append(labelled(tr('Sticky note title', 'Название стикера'),titleSelect),labelled(tr('Description', 'Описание'),bodySelect),labelled(tr('Group', 'Группа'),groupSelect),labelled(tr('Layout', 'Размещение'),layout));
    let rows=[],meeting=null,meetingRevision=null;
    const apply=button(tr('Add sticky notes', 'Добавить стикеры'),async()=>{
      try {
        if(meeting){
          const state=store.getState();
          if(state.revision!==meetingRevision)throw Error(tr('The board changed after the preview. Select the file again.', 'Доска изменилась после предпросмотра. Загрузите файл заново.'));
          const plan=planTasks(meeting,state,getViewportCenter());
          if(plan.conflicts.length)throw Error(tr('Tasks with these IDs have changed. Import stopped. Existing notes are intact.', 'Задачи с этими id изменены. Импорт остановлен; существующие стикеры сохранены.'));
          if(!plan.changes.length)throw Error(tr('All these tasks are already on this board.', 'Все задачи уже на этой доске.'));
          apply.disabled=true;
          await store.send({type:'batch',revision:meetingRevision,changes:plan.changes});
          close();fit();toast(tr(`Added ${plan.changes.length} ${plan.changes.length === 1 ? 'task' : 'tasks'}. Undo the import in one step.`, `Добавлено задач: ${plan.changes.length}. Отменить можно одной командой.`));return;
        }
        const data=headers.checked?rows.slice(1):rows;
        const notes=data.map(row=>({title:row[Number(titleSelect.value)]||'',text:bodySelect.value===''?'':row[Number(bodySelect.value)]||'',group:groupSelect.value===''?'':row[Number(groupSelect.value)]||''})).filter(note=>note.title.trim()||note.text.trim());
        if(!notes.length) throw new Error(tr('The selected columns are empty. Choose another column.', 'В выбранных столбцах нет текста. Выберите другой столбец.'));
        apply.disabled=true;
        await addNotes(notes,{layout:layout.value,origin:getViewportCenter()});
        close(); toast(tr(`Added ${notes.length} sticky ${notes.length === 1 ? 'note' : 'notes'}`, `Добавлено стикеров: ${notes.length}`));
      }catch(e){error.textContent=e.message;apply.disabled=false;}
    });
    apply.className='exchange-primary'; apply.disabled=true;
    apply.dataset.testid='table-apply';
    const insertTable=button(tr('Insert table', 'Вставить таблицу'),async()=>{
      try{
        if(!rows.length)throw new Error(tr('Paste your table first.', 'Вставьте данные таблицы.'));
        const origin=getViewportCenter(),cols=Math.max(...rows.map(row=>row.length));
        if(rows.length>300||cols>20||rows.some(row=>row.some(cell=>cell.length>500))||JSON.stringify(rows).length>100000)throw new Error(tr('Tables can have up to 300 rows, 20 columns and 500 characters per cell. Use a smaller table or add sticky notes.', 'Для таблицы: до 300 строк, 20 столбцов и 500 символов в ячейке. Уменьшите данные или добавьте стикеры.'));
        await store.send({type:'batch',changes:[{action:'create',object:{id:crypto.randomUUID(),type:'table',text:JSON.stringify(rows),color:'blue',w:Math.max(180,cols*180),h:rows.length*44,x:origin.x,y:origin.y}}]});
        close();fit();toast(tr('Table added to the board', 'Таблица добавлена на доску'));
      }catch(e){error.textContent=e.message;}
    });insertTable.dataset.testid='table-insert';
    function render() {
      meeting=null;input.hidden=false;settings.hidden=false;headersLabel.hidden=false;insertTable.hidden=false;
      error.textContent=''; preview.replaceChildren();
      try { rows=parseDelimited(input.value); }catch(e){rows=[];error.textContent=e.message;}
      const count=rows.length-(headers.checked?1:0);
      apply.disabled=count<=0||count>500;
      if(count>500)error.textContent=tr('Use up to 500 rows at a time for sticky notes. Split your data into smaller batches.', 'Для стикеров — до 500 строк за один раз. Разделите данные на части.');
      insertTable.disabled=!rows.length;
      apply.textContent=count>0?tr(`Add sticky notes · ${count}`, `Добавить стикеры · ${count}`):tr('Add sticky notes', 'Добавить стикеры');
      const width=Math.max(0,...rows.map(row=>row.length));
      for(const select of [titleSelect,bodySelect,groupSelect]) {
        const old=select.value;
        select.replaceChildren();
        if(select!==titleSelect)select.add(new Option(tr('Skip', 'Не использовать'),''));
        for(let i=0;i<width;i++){
          const label=(headers.checked && rows[0][i]) || tr(`Column ${i+1}`, `Столбец ${i+1}`);
          select.add(new Option(label,String(i)));
        }
        if([...select.options].some(option=>option.value===old))select.value=old;
      }
      if(bodySelect.value==='' && width>1 && !bodySelect.dataset.chosen)bodySelect.value='1';
      if(!rows.length){preview.append(element('p','exchange-help',tr('Your preview will appear here.', 'Предпросмотр появится здесь.')));return;}
      const caption=element('p','exchange-help',tr(`${count} ${count === 1 ? 'row' : 'rows'} · ${width} ${width === 1 ? 'column' : 'columns'}. Previewing up to 5 rows.`, `${Math.max(0,count)} строк · ${width} столбцов. Показаны первые 5 строк.`));
      const table=element('table','exchange-table');
      rows.slice(0,headers.checked?6:5).forEach((row,index)=>{
        const previewRow=document.createElement('tr');
        for(let i=0;i<width;i++)previewRow.append(element(headers.checked&&index===0?'th':'td','',row[i]||'—'));
        table.append(previewRow);
      });preview.append(caption,table);
    }
    bodySelect.addEventListener('change',()=>bodySelect.dataset.chosen='1');
    input.addEventListener('input',render); headers.addEventListener('change',render);
    file.addEventListener('change',async()=>{
      const selection=++fileSelection,revision=store.getState()?.revision;
      const current=()=>session===exchangeSession&&selection===fileSelection&&dialog.open&&store.getBoardId?.()===sourceBoard;
      try{
        if(!current())return;
        const selected=file.files[0];if(!selected)return;
        if(selected.size>64000000)throw new Error(tr('This file exceeds 64 MB. Choose a smaller file.', 'Файл больше 64 МБ. Выберите меньшую копию.'));
        if(/\.(svg|png|jpe?g|webp)$/i.test(selected.name)){
          let restored;
          try{restored=await readBoardFile(selected);}catch(error){
            if(!current())return;
            if(!/^image\/(png|jpeg|webp)$/.test(selected.type))throw error;
            if(selected.type==='image/png'&&error.code!=='no-board-metadata')throw error;
            const {imageObject}=await import('./media.js');if(!current())return;
            const object=await imageObject(selected,getViewportCenter());
            if(!current())return;
            await store.send({type:'batch',changes:[{action:'create',object}]});if(!current())return;close();fit();toast(tr('Image added to the board.', 'Изображение добавлено на доску.'));return;
          }
          if(!current())return;
          if(!confirm(tr('Restore the board from this image? This replaces the current board. Save a copy first.', 'Восстановить доску из изображения? Текущая доска будет заменена. Сначала сохраните её копию.')))return;
          if(!current())return;
          await importBoard(restored,revision);if(!current())return;close();fit();toast(tr('Board restored. You can now edit the objects.', 'Доска восстановлена. Все элементы можно редактировать.'));return;
        }
        if(selected.size>4000000)throw new Error(tr('This text file exceeds 4 MB. Choose a smaller file.', 'Текстовый файл больше 4 МБ. Выберите меньшую копию.'));
        const text=await selected.text();
        if(!current())return;
        if(selected.name.toLowerCase().endsWith('.json')) {
          const parsed=readJSON(text);
          if(parsed?.format==='meetbot-tasks'){
            meeting=parseTasks(parsed);meetingRevision=revision;
            const plan=planTasks(meeting,store.getState(),getViewportCenter());
            preview.replaceChildren();error.textContent='';settings.hidden=true;headersLabel.hidden=true;insertTable.hidden=true;
            input.value='';input.hidden=true;
            preview.append(element('p','exchange-help',tr(`${plan.changes.length} new · ${plan.duplicates.length} already on the board · ${plan.conflicts.length} changed. New tasks go to the right of existing objects.`, `Новых: ${plan.changes.length}. Уже есть: ${plan.duplicates.length}. Изменены: ${plan.conflicts.length}. Текущая доска сохраняется. Размещение справа от объектов.`)));
            for(const task of meeting)preview.append(element('p','meeting-preview',taskText(task)));
            if(plan.conflicts.length)error.textContent=tr('Changed tasks: ', 'Изменённые задачи: ')+plan.conflicts.join(', ')+tr('. Import stopped. Nothing was replaced.', '. Ничего не заменяем. Импорт остановлен.');
            apply.textContent=tr(`Add tasks · ${plan.changes.length}`, `Добавить задачи · ${plan.changes.length}`);apply.disabled=!!plan.conflicts.length||!plan.changes.length;return;
          }
          const board=validateBoardData(parsed);
          if(!confirm(tr('Replace the current board with the contents of this file? Save a copy of the current board first.', 'Заменить текущую доску содержимым файла? Сохраните текущую доску перед заменой.')))return;
          if(!current())return;
          await importBoard(board,revision);if(!current())return;close();fit();toast(tr('Board restored from file', 'Доска восстановлена из файла'));return;
        }
        input.value=text;render();
      }catch(e){if(!current())return;meeting=null;apply.disabled=true;error.textContent=e.message;}
    });
    const footer=element('footer','exchange-footer');footer.append(fileLabel,file,insertTable,apply);
    dialog.append(help,input,headersLabel,settings,preview,error,footer);render();input.focus();
  }
  function openExport() {
    shell(tr('Export board', 'Сохранить результат'));
    dialog.append(element('p','exchange-help',tr('JSON keeps all objects and connections. SVG and PNG exports also include the board data, so you can import either image into Meluet and keep editing. CSV saves the voting results.', 'JSON сохраняет все объекты и связи. SVG — векторное изображение, PNG — растровое. Оба изображения содержат исходную доску: импортируйте их обратно в Meluet, чтобы продолжить редактирование. CSV — итоги голосования.')));
    const boardId=store.getBoardId?.(),offered=captureExportSnapshot(store,{allowPending:true,boardId}),failureCount=getWriteFailures();
    const actions=element('div','exchange-export-actions');
    const status=element('p','exchange-error');status.setAttribute('role','status');status.dataset.exportStatus='';
    const choices=element('div','exchange-export-actions');
    const blocked=()=>Boolean(store.hasPending?.()||hasLocalEdits()||!canConfirm()||getWriteFailures()!==failureCount);
    let selected=blocked()?null:offered,cached=false,waitingUntil=0,busy=false,notice='',progress='';
    const wait=button(tr('Wait for changes to save', 'Дождаться подтверждения'),()=>{selected=null;cached=false;notice='';waitingUntil=Date.now()+5000;refresh();});wait.dataset.exportWait='';
    const saved=button(tr(`Use version ${offered.revision}`, `Полученная версия ${offered.revision}`),()=>{selected=offered;cached=true;waitingUntil=0;notice='';refresh();});saved.dataset.exportCached='';
    choices.append(wait,saved);
    function refresh(){
      const changed=store.getBoardId?.()!==boardId,pending=blocked();
      if(getWriteFailures()!==failureCount)waitingUntil=0;
      if(!cached&&pending)selected=null;
      if(!changed&&waitingUntil&&!pending){selected=captureExportSnapshot(store,{hasLocalEdits,boardId});waitingUntil=0;}
      if(waitingUntil&&Date.now()>=waitingUntil){waitingUntil=0;notice=tr('Still waiting for confirmation. Try again or choose the last confirmed version.', 'Подтверждение пока не получено. Можно повторить ожидание или выбрать полученную версию.');}
      const message=changed?tr('You switched boards. Close this window and open Export again.', 'Выбрана другая доска. Закройте окно и откройте экспорт заново.'):busy?(progress||tr('Preparing file…', 'Подготовка файла…')):notice||(
        cached?tr(`"${selected.board.title}", confirmed version ${selected.revision}. This export excludes pending edits and local drafts.`, `«${selected.board.title}», полученная версия ${selected.revision}. Ожидающие правки и локальные черновики в файл не входят.`):
        selected?tr(`"${selected.board.title}", version ${selected.revision}. Choose a format.`, `«${selected.board.title}», версия ${selected.revision}. Выберите формат.`):
        getWriteFailures()!==failureCount?tr('The server rejected an edit. Check your draft. You can still export the last confirmed version.', 'Правка отклонена. Ожидание не означает сохранение: проверьте черновик. Можно явно выгрузить полученную версию.'):
        waitingUntil?tr('Waiting up to 5 seconds for edits to save…', 'Ждём подтверждения правок, не дольше 5 секунд…'):tr('Some edits are still pending. Wait for them to save or choose the last confirmed version.', 'Не все правки подтверждены. Дождитесь сохранения или явно выберите последнюю полученную версию.'));
      // Avoid feeding the shared permission observer with unchanged text nodes.
      if(status.textContent!==message)status.textContent=message;
      wait.disabled=changed||busy||Boolean(waitingUntil);saved.disabled=changed||busy;
      choices.hidden=Boolean(selected&&!cached&&!pending);
      for(const control of actions.children)control.disabled=changed||busy||!selected||(!cached&&pending);
    }
    async function run(action){
      if(busy)return;
      try{
        if(store.getBoardId?.()!==boardId)throw Error(tr('You switched boards. Open Export again.', 'Выбрана другая доска. Откройте экспорт заново.'));
        if(!selected||!cached&&blocked())throw Error(tr('Some edits are still pending. Choose a version to export.', 'Не все правки подтверждены. Выберите, какую версию сохранить.'));
        const snapshot=selected;busy=true;notice='';progress='';refresh();await action(snapshot.board);
        notice=tr(`Exported version ${snapshot.revision}${cached?' without pending edits':''}. Check your browser's downloads.`, `Файл подготовлен из версии ${snapshot.revision}${cached?' без ожидающих правок':''}. Проверьте загрузки браузера.`);
      }catch(e){notice=e.message;}finally{busy=false;progress='';refresh();}
    }
    actions.append(button(tr('Board · JSON', 'Доска · JSON'),()=>run(board=>downloadFile(tr('board.json', 'doska.json'),serializeBoard(board)))),button(tr('Voting results · CSV', 'Итоги · CSV'),()=>run(board=>downloadFile(tr('votes.csv', 'itogi.csv'),toCSV(resultsCSVRows(board)),'text/csv'))));
    actions.append(button(tr('Image · PNG', 'Изображение · PNG'),()=>run(renderBoardPNG)));
    actions.append(button(tr('Vector image · SVG', 'Вектор · SVG'),()=>run(renderBoardSVG)));
    const pdf=frames=>run(async board=>{const {renderBoardPDF}=await import('./pdfexport.js');await renderBoardPDF(board,{frames,onProgress:(i,n)=>{progress=tr(`Preparing PDF page ${i} of ${n}`, `Подготовка PDF: ${i} из ${n}`);refresh();}});});
    actions.append(button(tr('Entire board · PDF', 'Вся доска · PDF'),()=>pdf(false)),button(tr('Frames · PDF', 'Кадры · PDF'),()=>pdf(true)));
    for(const control of actions.children)control.dataset.exportFormat='';
    dialog.append(element('p','exchange-help',tr('PDF captures visible objects as images. When you export frames, each gets its own page, ordered from top to bottom and left to right. The limit is 50 pages. Save a JSON copy for editing.', 'PDF сохраняет видимые объекты как изображения. Каждый кадр — отдельная страница, в порядке сверху вниз и слева направо. Максимум 50 страниц. Для редактирования сохраните JSON.')));
    dialog.append(status,choices,actions);refresh();exportTimer=setInterval(refresh,100);
  }
  return {openImport,openExport,openTable:openImport,destroy(){exchangeSession++;window.removeEventListener('meluet-board',invalidateImport);stopExportWatch();dialog.remove();}};
}

function element(tag,className='',text=''){const node=document.createElement(tag);node.className=className;node.textContent=text;return node;}
function button(text,action){const node=element('button','',text);node.type='button';node.addEventListener('click',action);return node;}
function labelled(text,control){const label=element('label','exchange-field',text);label.append(control);return label;}

export function serializeBoard(board){return JSON.stringify({format:'sbor-board',version:1,exportedAt:new Date().toISOString(),board},null,2);}
export function resultsCSVRows(state){
  const results=votingResults(state);
  return [[tr('Rank', 'Место'),tr('Idea', 'Идея'),tr('Votes', 'Голоса')],...results.map((o,i)=>[i&&o.count===results[i-1].count?'=':i+1,o.text||tr('Empty sticky note', 'Стикер без текста'),o.count])];
}
function readJSON(source){
  try{return JSON.parse(source);}catch{throw new Error(tr('Invalid JSON. Choose a board file exported from Meluet.', 'JSON повреждён. Выберите файл доски, сохранённый в этом приложении.'));}
}
export function validateBoard(source){
  return validateBoardData(typeof source==='string'?readJSON(source):source);
}
function validateBoardData(data){
  if(data?.format && (data.format!=='sbor-board'||data.version!==1))throw new Error(tr('Unknown board format. Use a version 1 JSON file from Meluet.', 'Неизвестный формат доски. Нужен JSON версии 1 из этого приложения.'));
  const board=data?.format?data.board:data;
  if(!board||typeof board.title!=='string'||!board.title.trim()||board.title.length>160||!board.objects||Array.isArray(board.objects)||typeof board.objects!=='object')throw new Error(tr('The file is missing the board title or objects.', 'В файле отсутствуют название или объекты доски.'));
  if(Object.keys(board.objects).length>3000)throw new Error(tr('The file contains more than 3,000 objects.', 'Слишком много объектов в файле.'));
  for(const [id,o] of Object.entries(board.objects)){
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!o||o.id!==id||!['sticky','text','matrix','edge','table','shape','layer','task'].includes(o.type))throw new Error(tr('The file contains an unknown object.', 'В файле есть неизвестный объект.'));
    if('frameFit'in o&&(o.type!=='shape'||o.shape!=='frame'||typeof o.frameFit!=='boolean'))throw Error(tr('A frame has an invalid fit setting.', 'Некорректный режим охвата кадра.'));
    if(o.type==='layer'){if(typeof o.name!=='string'||!o.name.trim()||typeof o.visible!=='boolean'||typeof o.locked!=='boolean')throw Error(tr('The file contains an invalid layer.', 'Повреждён слой.'));continue;}
    if(o.type==='edge'){if(!validBoxPort(o.fromPort)||!validBoxPort(o.toPort))throw Error(tr('A connector has an invalid attachment point.', 'Повреждён порт привязки связи.'));if(o.from===o.to||!board.objects[o.from]||!board.objects[o.to]||board.objects[o.from].type==='edge'||board.objects[o.to].type==='edge')throw new Error(tr('A connector points to a missing object.', 'Связь указывает на отсутствующий объект.'));}
    else if(!['x','y','w','h'].every(key=>Number.isFinite(o[key]))||o.w<2||o.h<2||typeof o.text!=='string')throw new Error(tr('An object has an invalid size, position or text.', 'У объекта повреждены размер, положение или текст.'));
    if(o.type==='task')validateTask(o);
    if(o.type==='shape'&&(!/^[a-z][a-z0-9_-]{0,80}$/.test(o.shape)||o.points&&(!Array.isArray(o.points)||o.points.length<2||o.points.length>1024||o.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))))throw new Error(tr('A shape has an invalid type or points.', 'У фигуры повреждены форма или точки.'));
    if('rotation'in o&&(!Number.isFinite(o.rotation)||Math.abs(o.rotation)>360))throw new Error(tr('An object has an invalid rotation angle.', 'У объекта повреждён угол поворота.'));
  }
  return board;
}

/** Wrap at word boundaries; split only tokens wider than the whole line. */
export function wrapText(text,max,measure){
  const lines=[];
  for(const paragraph of String(text).split('\n')){
    let line='';
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      const candidate=line?line+' '+word:word;
      if(measure(candidate)<=max){line=candidate;continue;}
      if(line){lines.push(line);line='';}
      for(const char of word){
        if(line&&measure(line+char)>max){lines.push(line);line='';}
        line+=char;
      }
    }
    lines.push(line);
  }
  return lines;
}

// One SVG renderer powers both vector and bitmap export, preserving all shapes.
const SVGNS='http://www.w3.org/2000/svg';
const svgNode=(tag,attrs={})=>{const n=document.createElementNS(SVGNS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
const STOCK={yellow:'#ffe776',green:'#a4ebca',blue:'#abdafa',pink:'#ffbcd6',lilac:'#d3c3ff',orange:'#ffc28b'};
let exportIcons;
async function iconsForExport(){return exportIcons??=fetch('/tabler.json').then(r=>r.ok?r.json():{}).catch(()=>({}));}
export async function boardSVG(board){
  await document.fonts?.ready;
  const {createShapeSVG,connectorGeometry}=await import('./shapes.js');
  const {objectBounds}=await import('./studio.js');
  const icons=await iconsForExport();const {visibleObjects}=await import('./layers.js');const objects=visibleObjects(board),nodes=objects.filter(o=>o.type!=='edge');
  if(!nodes.length)throw Error(tr('Make at least one object visible before exporting an image.', 'На доске пока нет видимых объектов для изображения.'));
  const b=objectBounds(nodes),edgeGeometry=new Map();let x=b.x-48,y=b.y-48,right=b.x+b.w+48,bottom=b.y+b.h+48;
  for(const o of objects.filter(o=>o.type==='edge')){const g=connectorGeometry(o,board.objects);if(g){edgeGeometry.set(o.id,g);const r=g.bounds;x=Math.min(x,r.x-48);y=Math.min(y,r.y-48);right=Math.max(right,r.x+r.w+48);bottom=Math.max(bottom,r.y+r.h+48);}}
  const w=right-x,h=bottom-y,root=svgNode('svg',{xmlns:SVGNS,viewBox:`${x} ${y} ${w} ${h}`,width:w,height:h});
  const metadata=svgNode('metadata',{id:'meluet-board'});metadata.textContent=serializeBoard(board);root.append(metadata);
  root.append(svgNode('rect',{x,y,width:w,height:h,fill:'#f8f8fb'}));
  const defs=svgNode('defs');root.append(defs);
  const {objectOrder}=await import('./layers.js');const ordered=[...objects].sort((a,b)=>objectOrder(board,a)-objectOrder(board,b));
  const measure=document.createElement('canvas').getContext('2d');
  function text(parent,value,xx,yy,width,height,size=16,ink='#252431',align='left',weight=400,center=false){
    measure.font=`${weight} ${size}px "Segoe UI",sans-serif`;const lines=wrapText(value,Math.max(1,width),s=>measure.measureText(s).width),lineHeight=size*1.35;
    const group=svgNode('svg',{x:xx,y:yy,width,height,overflow:'hidden'}),t=svgNode('text',{'font-family':'Segoe UI, sans-serif','font-size':size,'font-weight':weight,fill:ink,'text-anchor':align==='center'?'middle':align==='right'?'end':'start'});
    const tx=align==='center'?width/2:align==='right'?width:0,start=center?Math.max(size,(height-lines.length*lineHeight)/2+size):size;
    lines.forEach((v,i)=>{const span=svgNode('tspan',{x:tx,y:start+i*lineHeight});span.textContent=v;t.append(span);});group.append(t);parent.append(group);
  }
  for(const o of ordered){
    if(o.type==='edge'){
      const g=edgeGeometry.get(o.id);if(!g)continue;const color=o.stroke||'#5d5a77',id='export-'+o.id;
      const marker=svgNode('marker',{id,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto-start-reverse'});marker.append(svgNode('path',{d:'M0 0L10 5L0 10Z',fill:color}));defs.append(marker);
      const path=svgNode('path',{d:g.d,fill:'none',stroke:color,'stroke-width':o.strokeWidth??2});if(o.dash)path.setAttribute('stroke-dasharray','7 5');
      if(!['none','start'].includes(o.arrow))path.setAttribute('marker-end',`url(#${id})`);if(['start','both'].includes(o.arrow))path.setAttribute('marker-start',`url(#${id})`);root.append(path);
      if(o.text){const len=Math.min(520,Math.max(60,o.text.length*8));root.append(svgNode('rect',{x:g.label.x-len/2-5,y:g.label.y-15,width:len+10,height:30,fill:'#f8f8fb',rx:4}));text(root,o.text,g.label.x-len/2,g.label.y-11,len,28,13,o.ink||'#615f70','center');}continue;
    }
    const group=svgNode('g');if(o.rotation)group.setAttribute('transform',`rotate(${o.rotation} ${o.x+o.w/2} ${o.y+o.h/2})`);root.append(group);
    if(o.type==='shape'){
      const {isMedia,mediaSVG}=await import('./media.js');
      const n=isMedia(o)?mediaSVG(o):createShapeSVG(o,{icons,includeText:true,idPrefix:'export-'+o.id});n.setAttribute('x',o.x);n.setAttribute('y',o.y);group.append(n);continue;
    }
    if(o.type==='task'){
      group.append(svgNode('rect',{x:o.x,y:o.y,width:o.w,height:o.h,rx:8,fill:o.fill||'#ffffff',stroke:o.stroke||'#c6c4d2','stroke-width':o.strokeWidth??1}));
      const lines=taskLines(o),meta=lines.slice(o.taskDescription?3:2);
      text(group,lines[0],o.x+16,o.y+12,o.w-32,24,13,o.ink||'#424b3d');
      text(group,o.text,o.x+16,o.y+40,o.w-32,50,19,o.ink||'#252431','left',650);
      text(group,o.taskDescription||tr('No description', 'Описание не добавлено'),o.x+16,o.y+98,o.w-32,56,14,o.ink||'#424b3d');
      text(group,meta.join('\n'),o.x+16,o.y+166,o.w-32,Math.max(20,o.h-182),13,o.ink||'#424b3d');continue;
    }
    if(o.type==='matrix'){
      group.append(svgNode('rect',{x:o.x,y:o.y,width:o.w,height:o.h,rx:4,fill:o.fill||'#fff',stroke:o.stroke||'#bcbccf','stroke-width':o.strokeWidth??1.4}));
      text(group,o.text,o.x+40,o.y+16,o.w-80,38,24,o.ink||'#252431','left',600);
      const gx=o.x+40,gy=o.y+65,gw=o.w-64,gh=o.h-104;
      group.append(svgNode('path',{d:`M${gx} ${gy}V${gy+gh}H${gx+gw}`,fill:'none',stroke:'#898a9e','stroke-width':1.6}),svgNode('path',{d:`M${gx+gw/2} ${gy}V${gy+gh}M${gx} ${gy+gh/2}H${gx+gw}`,stroke:'#aaaabc','stroke-dasharray':'4 3',fill:'none'}));
      [[tr('Quick wins', 'Быстрые победы'),0,0],[tr('Major projects', 'Большие проекты'),1,0],[tr('Small tasks', 'Мелкие задачи'),0,1],[tr('Defer', 'Отложить'),1,1]].forEach(([v,xx,yy])=>text(group,v,gx+xx*gw/2+17,gy+yy*gh/2+12,gw/2-34,34,12,'#58576c','left',600));
      text(group,tr('Effort →', 'Затраты →'),o.x+o.w*.46,o.y+o.h-26,130,24,13,'#535269');const ax=svgNode('g',{transform:`translate(${o.x+18} ${o.y+o.h*.6}) rotate(-90)`});text(ax,tr('Impact ↑', 'Эффект ↑'),0,0,150,22,13,'#535269');group.append(ax);continue;
    }
    if(o.type==='table'){
      const {tableRows}=await import('./tableops.js');const {formatCell,fieldAt}=await import('./tabletypes.js');const rows=tableRows(o).map(r=>r.cells),cols=Math.max(...rows.map(r=>r.length)),cw=o.w/cols,ch=o.h/rows.length;
      if(o.tableView==='matrix'){const {exportMatrix}=await import('./projectmatrix.js');exportMatrix(group,o,tableRows(o),svgNode,text);continue;}
      if(o.tableView==='timeline'){const {createTimelineSVG}=await import('./timeline.js');const chart=createTimelineSVG(o,tableRows(o));chart.setAttribute('x',o.x);chart.setAttribute('y',o.y);group.append(chart);continue;}
      if(o.tableView==='kanban'){
        // Match Canvas: configured select options survive empty/filtered records.
        const by=o.tableGroup||0,field=fieldAt(o,by),lanes=new Map((field.type==='select'?field.options:o.tableGroups||[]).map(v=>[v,[]]));for(const row of JSON.parse(o.text).slice(1))lanes.set(row[by]||'',[]);for(const row of rows.slice(1)){const key=row[by]||'';if(!lanes.has(key))lanes.set(key,[]);lanes.get(key).push(row);}
        group.append(svgNode('rect',{x:o.x,y:o.y,width:o.w,height:o.h,fill:'#edf0e7',stroke:'#bbc9d3'}));
        const laneWidth=o.w/Math.max(1,lanes.size);let lane=0;
        for(const [name,items]of lanes){const xx=o.x+lane++*laneWidth+10;
          text(group,(name||tr('No value', 'Без значения'))+' · '+items.length,xx,o.y+10,laneWidth-20,28,16,o.ink||'#29372d','left',600);
          const cardHeight=Math.min(150,Math.max(40,(o.h-56)/Math.max(1,items.length)-8));
          items.forEach((row,i)=>{const yy=o.y+46+i*(cardHeight+8);group.append(svgNode('rect',{x:xx,y:yy,width:laneWidth-20,height:cardHeight,rx:5,fill:'#fff',stroke:'#b8c2ae'}));const fields=row.map((v,c)=>c===by?null:(rows[0][c]||tr('Column ', 'Столбец ')+(c+1))+': '+formatCell(o,c,v)).filter(v=>v!==null);text(group,fields.join('\n'),xx+9,yy+8,laneWidth-38,cardHeight-16,o.fontSize||14,o.ink||'#29372d');});
        }continue;
      }
      rows.forEach((r,ri)=>{for(let ci=0;ci<cols;ci++){const xx=o.x+ci*cw,yy=o.y+ri*ch;group.append(svgNode('rect',{x:xx,y:yy,width:cw,height:ch,fill:ri===0?o.fill||'#abdafa':'#fff',stroke:o.stroke||'#d6dfe4','stroke-width':1}));text(group,ri===0?r[ci]||'':formatCell(o,ci,r[ci]||''),xx+13,yy+11,cw-26,ch-16,o.fontSize||13,o.ink||'#252431','left',ri===0?600:400);}});continue;
    }
    const votes=Object.values(board.voting?.votes||{}).filter(ids=>ids.includes(o.id)).length,badge=o.type==='sticky'&&(votes||board.voting?.phase==='open');
    if(o.type==='sticky'||o.fill&&o.fill!=='none')group.append(svgNode('rect',{x:o.x,y:o.y,width:o.w,height:o.h,rx:2,fill:o.fill||STOCK[o.color]||STOCK.yellow,stroke:o.stroke||'none','stroke-width':o.strokeWidth??1}));
    const pad=o.type==='text'?8:16;
    text(group,o.text,o.x+pad,o.y+10,o.w-pad*2,o.h-(badge?52:20),o.fontSize||(o.type==='text'?22:18),o.ink||'#252431',o.align||'left',o.type==='sticky'?550:400,o.type==='sticky');
    if(badge){group.append(svgNode('rect',{x:o.x+o.w-48,y:o.y+o.h-35,width:30,height:26,rx:13,fill:'#ffffff',stroke:'#6d784d'}));text(group,String(votes),o.x+o.w-46,o.y+o.h-32,26,22,13,'#29372d','center',600);}
  }
  return {source:new XMLSerializer().serializeToString(root),width:w,height:h};
}
export async function renderBoardSVG(board){const {source}=await boardSVG(board);downloadFile(tr('board.svg', 'doska.svg'),source,'image/svg+xml');}
function crc32(bytes){let crc=-1;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^-1)>>>0;}
function pngMetadata(bytes,source){
  const head=new TextEncoder().encode('meluet-board\0\0\0\0\0'),content=new TextEncoder().encode(source),data=new Uint8Array(head.length+content.length);data.set(head);data.set(content,head.length);
  const chunk=new Uint8Array(data.length+12),view=new DataView(chunk.buffer);view.setUint32(0,data.length);chunk.set([105,84,88,116],4);chunk.set(data,8);view.setUint32(data.length+8,crc32(chunk.subarray(4,data.length+8)));
  const result=new Uint8Array(bytes.length+chunk.length);result.set(bytes.subarray(0,bytes.length-12));result.set(chunk,bytes.length-12);result.set(bytes.subarray(bytes.length-12),bytes.length-12+chunk.length);return result;
}
export async function renderBoardPNG(board){
  const{source,width,height}=await boardSVG(board),scale=Math.min(2,8192/Math.max(width,height),Math.sqrt(24000000/(width*height))),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(width*scale));canvas.height=Math.max(1,Math.ceil(height*scale));
  const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source);
  try{const img=new Image();img.src=url;await img.decode();const ctx=canvas.getContext('2d');if(!ctx)throw Error(tr('Could not create the image.', 'Не удалось создать изображение.'));ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error(tr('Could not create the PNG. Try again later.', 'Не удалось создать PNG. Повторите позже.'));
    const bytes=pngMetadata(new Uint8Array(await blob.arrayBuffer()),serializeBoard(board));downloadFile(tr('board.png', 'doska.png'),new Blob([bytes],{type:'image/png'}),'image/png');
  }finally{URL.revokeObjectURL(url);}
}
export async function readBoardFile(file){
  if(file.size>64000000)throw Error(tr('This file exceeds 64 MB. Choose a smaller file.', 'Файл больше 64 МБ. Выберите меньший файл.'));
  const ext=file.name.toLowerCase();
  if(ext.endsWith('.svg')){const xml=new DOMParser().parseFromString(await file.text(),'image/svg+xml');if(xml.querySelector('parsererror'))throw Error(tr('This SVG is damaged.', 'SVG повреждён.'));const meta=xml.querySelector('metadata[id="meluet-board"],metadata[id="svod-board"]');if(!meta)throw Error(tr('This SVG has no board data. Choose an SVG exported from Meluet.', 'В SVG нет объектов доски. Нужен экспорт Meluet.'));return validateBoard(meta.textContent);}
  if(ext.endsWith('.png')){const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length<20||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71)throw Error(tr('This PNG is damaged.', 'PNG повреждён.'));
    const view=new DataView(bytes.buffer);let offset=8;
    while(offset+12<=bytes.length){const size=view.getUint32(offset);if(size>bytes.length-offset-12)throw Error(tr('Invalid PNG chunk length.', 'Некорректная длина PNG.'));const type=new TextDecoder().decode(bytes.subarray(offset+4,offset+8)),payload=bytes.subarray(offset+8,offset+8+size);
      if(type==='iTXt'){const zero=payload.indexOf(0),key=new TextDecoder().decode(payload.subarray(0,zero));if(key==='meluet-board'||key==='svod-board'){
        if(crc32(bytes.subarray(offset+4,offset+8+size))!==view.getUint32(offset+8+size))throw Error(tr('The board data in this PNG is damaged.', 'Данные доски в PNG повреждены.'));
        if(zero<0||payload[zero+1]!==0)throw Error(tr('Meluet can\'t read compressed metadata.', 'Сжатые метаданные не поддерживаются.'));let pos=zero+3;for(let i=0;i<2;i++){const end=payload.indexOf(0,pos);if(end<0)throw Error(tr('The PNG metadata is damaged.', 'Метаданные PNG повреждены.'));pos=end+1;}return validateBoard(new TextDecoder('utf-8',{fatal:true}).decode(payload.subarray(pos)));}}
      offset+=size+12;
    }const error=Error(tr('This PNG has no board data. Choose a PNG exported from Meluet.', 'В PNG нет объектов доски. Нужен экспорт Meluet.'));error.code='no-board-metadata';throw error;
  }return validateBoard(await file.text());
}
