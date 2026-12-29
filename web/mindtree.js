import {tr} from './i18n.js';
/** Structural mindmap editing over ordinary nodes and connectors. */
export function branchNodes(state,id){
 const all=Object.values(state.objects),children=new Map();for(const o of all)if(o.mindParent){if(!children.has(o.mindParent))children.set(o.mindParent,[]);children.get(o.mindParent).push(o);}
 const out=[],seen=new Set();function visit(key){if(seen.has(key))throw Error(tr('The mind map contains a loop.', 'Карта содержит цикл.'));seen.add(key);const o=state.objects[key];if(!o||!('mindParent'in o))throw Error(tr('This node no longer exists.', 'Узел карты больше не существует.'));out.push(o);for(const n of children.get(key)||[])visit(n.id);}visit(id);return out;
}
export function layoutBranch(state,id){
 const nodes=branchNodes(state,id);if(nodes.length>400)throw Error(tr('Split the map into branches of up to 400 nodes.', 'Разделите карту на ветви до 400 узлов.'));const children=new Map(nodes.map(o=>[o.id,[]]));for(const n of nodes)children.get(n.mindParent)?.push(n);
 const root=nodes[0],extent=new Map(),positions=new Map();
 const size=n=>{const list=children.get(n.id);const h=Math.max(n.h,list.reduce((v,c)=>v+size(c),0)+Math.max(0,list.length-1)*32);extent.set(n.id,h);return h;};size(root);
 function place(n,x,top){const height=extent.get(n.id);positions.set(n.id,{x,y:top+height/2-n.h/2});let y=top;for(const c of children.get(n.id)){place(c,x+n.w+100,y);y+=extent.get(c.id)+32;}}
 place(root,root.x,root.y+root.h/2-extent.get(root.id)/2);
 return nodes.map(o=>({action:'update',id:o.id,version:o.version,patch:positions.get(o.id)}));
}
export function initMindTree({store,canvas,toast}){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const panel=el('section');panel.className='table-editor mindtree-editor wb-local-ui';panel.hidden=true;panel.setAttribute('aria-label',tr('Mind map branch', 'Ветка карты мыслей'));document.body.append(panel);let id=null;
 const locked=o=>o.locked||store.getState()?.objects[o.layer]?.locked;
 async function commit(changes,selected){const state=store.getState();try{await store.send({type:'batch',revision:state.revision,changes});if(selected)canvas.select(selected);render();}catch(e){toast(e.message);}}
 function create(sibling=false){
  const state=store.getState(),current=state.objects[id];if(!current)return;if(locked(current))return toast(tr('Unlock the node and its layer first.', 'Сначала разблокируйте узел и слой.'));
  const parent=sibling?state.objects[current.mindParent]:current;if(!parent)return toast(tr('The root node has no siblings. Add a child node instead.', 'У главного узла нет соседнего. Добавьте дочерний узел.'));if(locked(parent))return toast(tr('The parent node is locked.', 'Родительский узел заблокирован.'));
  const children=Object.values(state.objects).filter(o=>o.mindParent===parent.id),key=crypto.randomUUID(),edge=crypto.randomUUID(),node={id:key,type:'shape',shape:'round',x:parent.x+parent.w+100,y:children.length?Math.max(...children.map(o=>o.y+o.h))+32:parent.y,w:244,h:70,text:tr('New idea', 'Новая мысль'),fill:'#ffffff',stroke:parent.stroke||'#6250cf',ink:parent.ink||'#252431',fontSize:parent.fontSize||16,align:'center',strokeWidth:1.5,mindParent:parent.id,mindCollapsed:false,layer:parent.layer||''};
  const changes=[{action:'create',object:node},{action:'create',object:{id:edge,type:'edge',from:parent.id,to:key,route:'elbow',arrow:'none',stroke:node.stroke,strokeWidth:2,layer:node.layer}}];if(parent.mindCollapsed)changes.push({action:'update',id:parent.id,version:parent.version,patch:{mindCollapsed:false}});commit(changes,key);
 }
 function collapse(){const o=store.getState().objects[id];if(o)commit([{action:'update',id:o.id,version:o.version,patch:{mindCollapsed:!o.mindCollapsed}}]);}
 function arrange(){try{const state=store.getState(),nodes=branchNodes(state,id);if(nodes.some(locked))return toast(tr('Unlock all nodes in the branch first.', 'В ветке есть заблокированные узлы. Сначала разблокируйте их.'));commit(layoutBranch(state,id));}catch(e){toast(e.message);}}
 function close(){panel.hidden=true;canvas.host.focus();}
 function render(){if(panel.hidden)return;const state=store.getState(),o=state?.objects[id];if(!o||!('mindParent'in o)){close();return;}panel.replaceChildren();const head=el('header'),h=el('h2',tr('Mind map branch', 'Ветка карты')),dismiss=el('button',tr('Close', 'Закрыть'));dismiss.type='button';dismiss.onclick=close;head.append(h,dismiss);panel.append(head);const name=el('p',o.text||tr('No text', 'Без текста'));name.className='table-help';panel.append(name);const count=branchNodes(state,id).length;panel.append(el('p',tr(`${count} ${count===1?'node':'nodes'} in this branch`, `${count} узлов в ветке`)));
  for(const [text,fn,disabled]of [[tr('Add child · Tab', 'Дочерний узел · Tab'),()=>create(false),locked(o)],[tr('Add sibling · Shift+Tab', 'Соседний узел · Shift+Tab'),()=>create(true),locked(o)||!o.mindParent],[o.mindCollapsed?tr('Expand branch', 'Развернуть ветвь'):tr('Collapse branch', 'Свернуть ветвь'),collapse,locked(o)],[tr('Arrange branch', 'Разложить ветвь'),arrange,locked(o)],[tr('Edit text', 'Редактировать текст'),()=>{close();canvas.edit(id);},locked(o)]]){const b=el('button',text);b.type='button';b.disabled=!!disabled;b.onclick=fn;b.style.margin='6px 6px 6px 0';panel.append(b);}
  const help=el('p',tr('Press Tab to add a child or Shift+Tab to add a sibling. Collapsing a branch affects everyone. Arrange changes only this branch and takes one step to undo.', 'Tab добавляет дочернюю мысль, Shift+Tab — соседнюю. Сворачивание общее для всех. Раскладка меняет только эту ветвь и отменяется одним действием.'));help.className='table-help';panel.append(help);
 }
 canvas.cb.onMindTree=key=>{id=key;panel.hidden=false;render();panel.querySelector('button').focus();};panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();}};
 window.addEventListener('keydown',e=>{if(e.key!=='Tab'||e.ctrlKey||e.altKey||e.metaKey||!canvas.host.contains(document.activeElement)||document.activeElement.closest('input,textarea,select,[contenteditable=true],.wb-local-ui'))return;const selected=canvas.selection;if(selected.length!==1||!('mindParent'in selected[0]))return;e.preventDefault();e.stopImmediatePropagation();id=selected[0].id;create(e.shiftKey);},true);
 return {update:render,close};
}
