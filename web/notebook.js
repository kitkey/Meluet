import {tr} from './i18n.js';
import {icon} from './icons.js';

const byId=id=>document.getElementById(id);
const small=matchMedia('(max-width: 760px), (max-height: 560px)');
const wrap=matchMedia('(max-width: 1080px)');

export function boardInsets(panel){
  const gap=small.matches?8:16;
  const bars=['tools','zoom','templates-open'].map(id=>byId(id).getBoundingClientRect().top);
  const reader=byId('reader');
  if(reader&&!reader.hidden)bars.push(reader.getBoundingClientRect().top);
  const mobileTop=innerWidth<=560&&innerHeight>460?112:0;
  return {left:gap, right:panel?348:gap,
    top:Math.max(mobileTop,Math.ceil(byId('top').getBoundingClientRect().bottom)+gap),
    bottom:Math.ceil(innerHeight-Math.min(...bars))+gap};
}

function button(label){
  const b=document.createElement('button');
  b.type='button';
  b.textContent=label;
  return b;
}

function sourcePanel(store,showDialog){
  const panel=showDialog(tr('Connect via MCP','Подключить через MCP'));
  const boardId=store.getBoardId();
  const address=new URL(location.origin);
  const title=document.createElement('p');
  title.textContent=tr('Enter the path to the Meluet folder on the computer running your assistant. Copy the configuration into an MCP client that supports stdio. Keep the board server running.','Укажите папку Meluet на компьютере с помощником. Скопируйте конфигурацию в клиент с поддержкой MCP по stdio. Оставьте сервер доски запущенным.');
  const label=document.createElement('label');
  label.textContent=tr('Folder containing mcp_server.py','Папка с mcp_server.py');
  const path=document.createElement('input');
  path.placeholder='D:\\Meluet';
  path.autocomplete='off';
  label.append(path);
  const preview=document.createElement('textarea');
  preview.readOnly=true;
  preview.className='mcp-preview';
  preview.setAttribute('aria-label',tr('MCP configuration','Конфигурация MCP'));
  preview.spellcheck=false;
  const notice=document.createElement('p');
  notice.className='mcp-note';
  notice.textContent=tr('Your assistant can access this board and any others available on the local server. For restricted boards, pass the access token separately through MELUET_ACCESS_TOKEN.','Запуск откроет помощнику локальный сервер, включая другие доступные доски. Для доски с ограниченным доступом передайте ключ отдельно через MELUET_ACCESS_TOKEN.');
  const actions=document.createElement('div');
  actions.className='modal-actions';
  const status=document.createElement('span');
  status.setAttribute('role','status');
  const copy=button(tr('Copy JSON','Скопировать JSON'));
  copy.className='primary';
  const update=()=>{
    const value=path.value.trim().replace(/^"(.*)"$/,'$1').replace(/\\/g,'/');
    const ok=/^(?:[a-z]:\/|\/)/i.test(value)&&!/[<>"|?*\x00-\x1f]/.test(value);
    const dir=ok?value.replace(/\/+$/,''):tr('<Meluet folder>','<папка Meluet>');
    preview.value=JSON.stringify({mcpServers:{meluet:{command:'python',
      args:[dir+'/mcp_server.py','--url',address.origin,'--board',boardId]}}},null,2);
    copy.disabled=!ok;
    status.textContent=value&&!ok?tr('Enter the full path to the folder.','Нужен полный путь к папке.'):'';
  };
  path.addEventListener('input',update);
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(preview.value);
      status.textContent=tr('Copied','Скопировано');
    }catch{
      preview.focus();preview.select();
      status.textContent=tr('Copy the selected text.','Скопируйте выделенный текст.');
    }
  };
  actions.append(status,copy);
  panel.append(title,label,preview,notice,actions);
  update();path.focus();
}

function glyph(node,name,label){
  node.setAttribute('aria-label',label);
  node.title=label;
  node.textContent='';
  node.insertAdjacentHTML('afterbegin',icon(name));
}

export function setupNotebook({canvas,store,showDialog}){
  for(const id of ['mcp-open','file-mcp']){
    byId(id).onclick=()=>sourcePanel(store,showDialog);
  }
  const dock=byId('tools');
  const media=document.querySelector('.media-toolbar');
  const drawing=media.querySelector('.media-drawing-disclosure');
  const comment=media.querySelector('[data-media=comment]');
  const photo=media.querySelector('.media-upload');
  glyph(drawing,'sketch',tr('Draw','Рисование'));
  glyph(comment,'comment',tr('Add comment','Добавить комментарий'));
  glyph(photo,'photo',tr('Image','Изображение'));
  byId('comments-open').setAttribute('title',tr('Comments','Обсуждения'));
  byId('meeting').prepend(byId('comments-open'));
  const shapes=canvas.launcher;
  byId('zoom').prepend(canvas.snapToggle);
  shapes.title=tr('Shapes','Фигуры');
  shapes.setAttribute('aria-label',tr('Shapes','Фигуры'));
  shapes.replaceChildren(shapes.querySelector('svg'));
  dock.querySelector('[data-tool=connect]').before(shapes);
  const extra=document.createElement('div');
  extra.id='extra-tools';
  const more=button('');
  more.id='more-tools';
  glyph(more,'ellipsis',tr('More tools','Другие инструменты'));
  more.setAttribute('aria-controls',extra.id);
  dock.querySelectorAll('hr')[1]?.remove();
  extra.append(media,document.createElement('hr'),dock.querySelector('[data-tool=matrix]'),
    dock.querySelector('[data-tool=table]'),byId('search'));
  dock.append(more,extra);
  const expand=open=>{
    extra.classList.toggle('is-open',open);
    more.setAttribute('aria-expanded',String(open));
  };
  expand(false);
  more.onclick=()=>expand(!extra.classList.contains('is-open'));
  document.addEventListener('pointerdown',e=>{
    if(!extra.contains(e.target)&&!more.contains(e.target))expand(false);
  },true);
  extra.addEventListener('click',e=>{
    if(e.target.closest('button')&&!e.target.closest('.media-drawing-tools,.media-drawing-disclosure'))expand(false);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&extra.classList.contains('is-open')){
      expand(false);more.focus({preventScroll:true});
    }
  });
  wrap.addEventListener('change',()=>expand(false));
}

// The full board stays in view on a phone. Read one branch without rearranging shared objects.
export function branchReader({canvas,fit,goTo}){
  const narrow=matchMedia('(max-width:560px) and (min-height:600px)');
  const reader=document.createElement('section');
  reader.id='reader';reader.hidden=true;reader.setAttribute('aria-label',tr('Map branches','Ветки карты'));
  const launch=button(tr('Read map','Читать карту'));
  launch.id='read-map';launch.hidden=true;launch.setAttribute('aria-controls',reader.id);
  const title=document.createElement('h2');
  const counter=document.createElement('span');
  const header=document.createElement('header');
  const rows=document.createElement('div');
  const prev=button(''),next=button(''),close=button('');
  glyph(prev,'down',tr('Previous branch','Предыдущая ветка'));
  glyph(next,'down',tr('Next branch','Следующая ветка'));
  glyph(close,'close',tr('Close reader','Закрыть чтение'));
  header.append(counter,title,prev,next,close);
  title.setAttribute('aria-live','polite');
  reader.append(header,rows);
  document.body.append(reader,launch);
  let branches=[],current='',enabled=true;
  const draw=()=>{
    launch.hidden=!branches.length||!narrow.matches||enabled;
    reader.hidden=!branches.length||!narrow.matches||!enabled;
    launch.setAttribute('aria-expanded',String(!reader.hidden));
    if(reader.hidden){rows.replaceChildren();return;}
    const idx=Math.max(0,branches.findIndex(b=>b.parent.id===current));
    const {parent,children}=branches[idx];
    current=parent.id;
    title.textContent=parent.text.trim()||tr('Branch','Ветка');
    counter.textContent=(idx+1)+' / '+branches.length;
    prev.disabled=next.disabled=branches.length<2;
    rows.replaceChildren(...children.map(o=>{
      const item=button('');
      const marker=document.createElement('i');
      const label=document.createElement('span');
      marker.className='color-'+(o.color||'yellow');
      label.textContent=o.text.trim();
      item.append(marker,label);
      item.insertAdjacentHTML('beforeend',icon('down'));
      item.onclick=()=>{hide();goTo(o.id);canvas.host.focus({preventScroll:true});};
      return item;
    }));
    rows.scrollTop=0;
  };
  const hide=()=>{
    if(reader.hidden)return;
    enabled=false;draw();
    canvas.setInsets(boardInsets(false));
  };
  const advance=step=>{
    if(!branches.length)return;
    const pos=branches.findIndex(b=>b.parent.id===current);
    current=branches[(pos+step+branches.length)%branches.length].parent.id;
    draw();
  };
  prev.onclick=()=>advance(-1);
  next.onclick=()=>advance(1);
  close.onclick=()=>{hide();fit();launch.focus();};
  launch.onclick=()=>{canvas.select(null);enabled=true;draw();fit();close.focus();};
  narrow.addEventListener('change',()=>{draw();if(branches.length)fit();});
  for(const name of ['pointerdown','wheel'])canvas.host.addEventListener(name,hide,{passive:true,capture:true});
  for(const id of ['tools','scale','zoom-in','zoom-out','session-toggle']){
    byId(id).addEventListener('click',hide,true);
  }
  return {
    hide,
    reset(){current='';branches=[];enabled=true;draw();},
    refresh(first){
      const groups=new Map();
      for(const o of canvas.objects){
        if(!o.mindParent||!o.text?.trim())continue;
        if(!groups.has(o.mindParent))groups.set(o.mindParent,[]);
        groups.get(o.mindParent).push(o);
      }
      const parents=canvas.objects.filter(o=>groups.has(o.id));
      const nested=parents.filter(o=>o.mindParent);
      branches=(nested.length?nested:parents).map(parent=>({parent,children:groups.get(parent.id)}));
      if(first){enabled=true;current='';}
      const wasOpen=!reader.hidden;
      draw();
      if(!first&&wasOpen===reader.hidden)fit();
    }
  };
}
