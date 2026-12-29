import {tr} from './i18n.js';
/** Explicit frame ownership and opt-in viewport fitting. Never changes geometry. */
import {visibleObjects} from './layers.js';
import {objectBounds} from './studio.js';
import {connectorGeometry} from './shapes.js';
export function frameMemberIds(board,id){
 const selected=new Set([id]);let changed=true;
 while(changed){changed=false;for(const o of Object.values(board.objects)){if(selected.has(o.id)||o.type==='edge')continue;if(selected.has(o.frame)||o.shape==='comment'&&selected.has(o.anchor)){selected.add(o.id);changed=true;}}}
 for(const o of Object.values(board.objects))if(o.type==='edge'&&selected.has(o.from)&&selected.has(o.to))selected.add(o.id);
 return selected;
}
export function frameViewBounds(board,id,{raw=false}={}){
 const frame=board.objects[id];if(frame?.shape!=='frame')throw Error(tr('This frame no longer exists.', 'Кадр больше не существует.'));
 const base=raw?{x:frame.x,y:frame.y,w:frame.w,h:frame.h}:objectBounds([frame]);
 if(frame.frameFit!==true)return base;
 const ids=frameMemberIds(board,id),visible=visibleObjects(board),members=visible.filter(o=>ids.has(o.id)),nodes=members.filter(o=>o.type!=='edge');
 const boxes=[base,...nodes.map(o=>objectBounds([o]))];
 // Use the same complete rendering context as boardSVG/Canvas. A frame-only
 // exporter and opt-in presentation pass the same owned subset.
 for(const edge of members.filter(o=>o.type==='edge')){
  const g=connectorGeometry(edge,board.objects);if(!g)continue;boxes.push(g.bounds);
  if(edge.text){const len=Math.min(520,Math.max(60,edge.text.length*8));boxes.push({x:g.label.x-len/2-5,y:g.label.y-15,w:len+10,h:30});if(g.labelBounds)boxes.push(g.labelBounds);}
 }
 const pad=24,x=Math.min(base.x,...boxes.map(b=>b.x-pad)),y=Math.min(base.y,...boxes.map(b=>b.y-pad)),right=Math.max(base.x+base.w,...boxes.map(b=>b.x+b.w+pad)),bottom=Math.max(base.y+base.h,...boxes.map(b=>b.y+b.h+pad));
 return{x,y,w:right-x,h:bottom-y};
}
