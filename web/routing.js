import {boxPort} from './boxports.js';
/** Deterministic orthogonal routing around node boxes, with reserved label boxes.
 * Opt-in only. Existing straight/elbow/curve paths keep their historical rules.
 */
const EPS=1e-6,CLEAR=20;
const cache=new WeakMap();
// Canvas builds fresh Maps on every draw. Reuse geometry by content as well,
// with bounded retention; styles/versions cannot invalidate geometry accidentally.
const contentCache=new Map();let retainedBytes=0;
function remember(stamp,state){const bytes=stamp.length*2+[...state.routes.values()].reduce((sum,g)=>sum+(g?.points.length||0)*32+128,0);
 if(bytes>4*1024*1024)return;
 contentCache.set(stamp,{state,bytes});retainedBytes+=bytes;
 while(contentCache.size>8||retainedBytes>4*1024*1024){const key=contentCache.keys().next().value;retainedBytes-=contentCache.get(key).bytes;contentCache.delete(key);}
}
const finite=v=>Number.isFinite(v);
const intersects=(a,b,pad=0)=>a.x<b.x+b.w+pad-EPS&&a.x+a.w>b.x-pad+EPS&&a.y<b.y+b.h+pad-EPS&&a.y+a.h>b.y-pad+EPS;
function rectangle(o,pad=0){const r=(o.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(r)),s=Math.abs(Math.sin(r)),w=o.w*c+o.h*s,h=o.w*s+o.h*c;return{x:o.x+o.w/2-w/2-pad,y:o.y+o.h/2-h/2-pad,w:w+pad*2,h:h+pad*2,id:o.id};}
function inside(p,r){return p.x>r.x+EPS&&p.x<r.x+r.w-EPS&&p.y>r.y+EPS&&p.y<r.y+r.h-EPS;}
function blocked(a,b,boxes){return boxes.some(r=>a.x===b.x?a.x>r.x+EPS&&a.x<r.x+r.w-EPS&&Math.max(a.y,b.y)>r.y+EPS&&Math.min(a.y,b.y)<r.y+r.h-EPS:a.y>r.y+EPS&&a.y<r.y+r.h-EPS&&Math.max(a.x,b.x)>r.x+EPS&&Math.min(a.x,b.x)<r.x+r.w-EPS);}
class Heap{constructor(){this.a=[];}push(v){const a=this.a;a.push(v);let i=a.length-1;while(i){const p=(i-1)>>1;if(a[p].f<=v.f)break;a[i]=a[p];i=p;}a[i]=v;}pop(){const a=this.a,out=a[0],v=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1].f<a[j].f)j++;if(a[j].f>=v.f)break;a[i]=a[j];i=j;}a[i]=v;}return out;}get length(){return this.a.length;}}
function simplify(points){const out=[];for(const p of points){if(out.length&&Math.abs(out.at(-1).x-p.x)<EPS&&Math.abs(out.at(-1).y-p.y)<EPS)continue;while(out.length>1){const a=out.at(-2),b=out.at(-1);if(((Math.abs(a.x-b.x)<EPS&&Math.abs(b.x-p.x)<EPS)||(Math.abs(a.y-b.y)<EPS&&Math.abs(b.y-p.y)<EPS))&&(b.x-a.x)*(p.x-b.x)+(b.y-a.y)*(p.y-b.y)>=0)out.pop();else break;}out.push(p);}return out;}
function congestion(a,b,used){let cost=0;for(const s of used){const c=s.a,d=s.b;
 if(a.x===b.x&&c.y===d.y&&a.x>Math.min(c.x,d.x)+EPS&&a.x<Math.max(c.x,d.x)-EPS&&c.y>=Math.min(a.y,b.y)-EPS&&c.y<=Math.max(a.y,b.y)+EPS)cost+=160;
 else if(a.y===b.y&&c.x===d.x&&a.y>Math.min(c.y,d.y)+EPS&&a.y<Math.max(c.y,d.y)-EPS&&c.x>=Math.min(a.x,b.x)-EPS&&c.x<=Math.max(a.x,b.x)+EPS)cost+=160;
 else if((a.x===b.x&&c.x===d.x&&Math.abs(a.x-c.x)<EPS)||(a.y===b.y&&c.y===d.y&&Math.abs(a.y-c.y)<EPS)){const axis=a.x===b.x?'y':'x';cost+=Math.max(0,Math.min(Math.max(a[axis],b[axis]),Math.max(c[axis],d[axis]))-Math.max(Math.min(a[axis],b[axis]),Math.min(c[axis],d[axis])))*8;}
 }return cost;}
function search(starts,ends,boxes,used=[]){return boxes.length<=80?searchGrid(starts,ends,boxes,used,0):searchGrid(starts,ends,boxes,used,160)||searchGrid(starts,ends,boxes,used,640);}
function searchGrid(starts,ends,boxes,used,margin){
 starts=starts.filter(p=>!boxes.some(r=>inside(p,r)));ends=ends.filter(p=>!boxes.some(r=>inside(p,r)));
 if(!starts.length||!ends.length)return null;
 const terminals=[...starts,...ends],region=margin?{left:Math.min(...terminals.map(p=>p.x))-margin,right:Math.max(...terminals.map(p=>p.x))+margin,top:Math.min(...terminals.map(p=>p.y))-margin,bottom:Math.max(...terminals.map(p=>p.y))+margin}:{left:-Infinity,right:Infinity,top:-Infinity,bottom:Infinity};
 boxes=boxes.filter(r=>r.x<region.right&&r.x+r.w>region.left&&r.y<region.bottom&&r.y+r.h>region.top);
 const cx=x=>Math.max(region.left,Math.min(region.right,x)),cy=y=>Math.max(region.top,Math.min(region.bottom,y));
 const xs=[...new Set([...(margin?[region.left,region.right]:[]),...boxes.flatMap(r=>[cx(r.x),cx(r.x+r.w)]),...terminals.map(p=>p.x)])].sort((a,b)=>a-b),ys=[...new Set([...(margin?[region.top,region.bottom]:[]),...boxes.flatMap(r=>[cy(r.y),cy(r.y+r.h)]),...terminals.map(p=>p.y)])].sort((a,b)=>a-b);
 // Bound worst-case grid growth on manually scattered boards. The caller reports
 // the fallback; generated graphs reuse column coordinates and stay much smaller.
 if(xs.length*ys.length>160000)return null;
 const nx=xs.length,goals=new Map(ends.map((p,i)=>[ys.indexOf(p.y)*nx+xs.indexOf(p.x),i])),heap=new Heap(),cost=new Map(),parent=new Map(),origins=new Map();
 // Precompute grid barriers once per search. Testing every box at every
 // expansion made large boards quadratic in obstacles and stalls the UI.
 const xIndex=new Map(xs.map((v,i)=>[v,i])),yIndex=new Map(ys.map((v,i)=>[v,i]));
 const horizontal=new Uint8Array(nx*ys.length),vertical=new Uint8Array(nx*ys.length);
 for(const r of boxes){const x0=xIndex.get(cx(r.x)),x1=xIndex.get(cx(r.x+r.w)),y0=yIndex.get(cy(r.y)),y1=yIndex.get(cy(r.y+r.h));
  for(let yy=y0;yy<=y1;yy++)if(ys[yy]>r.y+EPS&&ys[yy]<r.y+r.h-EPS)for(let xx=x0;xx<x1;xx++)if(xs[xx+1]>r.x+EPS&&xs[xx]<r.x+r.w-EPS)horizontal[yy*nx+xx]=1;
  for(let xx=x0;xx<=x1;xx++)if(xs[xx]>r.x+EPS&&xs[xx]<r.x+r.w-EPS)for(let yy=y0;yy<y1;yy++)if(ys[yy+1]>r.y+EPS&&ys[yy]<r.y+r.h-EPS)vertical[yy*nx+xx]=1;
 }
 const heuristic=(x,y)=>Math.min(...ends.map(p=>Math.abs(p.x-x)+Math.abs(p.y-y)));
 for(let i=0;i<starts.length;i++){const p=starts[i],cell=ys.indexOf(p.y)*nx+xs.indexOf(p.x),key=cell*3;cost.set(key,0);origins.set(key,i);heap.push({key,g:0,f:heuristic(p.x,p.y)});}
 let expanded=0;
 while(heap.length){if(++expanded>12000)return null;const now=heap.pop();if(now.g!==cost.get(now.key))continue;const cell=Math.floor(now.key/3),direction=now.key%3,x=cell%nx,y=Math.floor(cell/nx),a={x:xs[x],y:ys[y]};
  if(goals.has(cell)){const points=[];let key=now.key;while(key!==undefined){const c=Math.floor(key/3);points.push({x:xs[c%nx],y:ys[Math.floor(c/nx)]});key=parent.get(key);}return{points:simplify(points.reverse()),start:starts[origins.get(now.key)],end:ends[goals.get(cell)]};}
  for(const [xx,yy,dir]of [[x-1,y,1],[x+1,y,1],[x,y-1,2],[x,y+1,2]]){if(xx<0||yy<0||xx>=nx||yy>=ys.length)continue;const b={x:xs[xx],y:ys[yy]};if(xx!==x?horizontal[y*nx+Math.min(x,xx)]:vertical[Math.min(y,yy)*nx+x])continue;const key=(yy*nx+xx)*3+dir,g=now.g+Math.abs(a.x-b.x)+Math.abs(a.y-b.y)+(direction&&direction!==dir?28:0)+congestion(a,b,used);if(g+EPS<(cost.get(key)??Infinity)){cost.set(key,g);parent.set(key,now.key);origins.set(key,origins.get(now.key));heap.push({key,g,f:g+heuristic(b.x,b.y)});}}
 }
 return null;
}
function ports(o,offset,anchor,clear,fixed){const attachment=boxPort(o,fixed);
 if(attachment){const p=attachment.point,n=attachment.normal,r=rectangle(o,clear),limits=[];
  if(n.x>EPS)limits.push((r.x+r.w-p.x)/n.x);else if(n.x<-EPS)limits.push((r.x-p.x)/n.x);
  if(n.y>EPS)limits.push((r.y+r.h-p.y)/n.y);else if(n.y<-EPS)limits.push((r.y-p.y)/n.y);
  const distance=Math.max(0,Math.min(...limits))+1;return[{x:p.x+n.x*distance,y:p.y+n.y*distance,anchor:p}];
 }
 const r=rectangle(o,clear),shift=offset/(100+Math.abs(offset)),cx=o.x+o.w/2,cy=o.y+o.h/2;return[{x:r.x+r.w,y:cy+shift*o.h*.3},{x:r.x,y:cy+shift*o.h*.3},{x:cx+shift*o.w*.3,y:r.y},{x:cx+shift*o.w*.3,y:r.y+r.h}].map(p=>({...p,anchor:anchor(o,p)}));}
function labelSize(text){const width=Math.min(520,Math.max(60,String(text).length*8))+12;const height=Math.max(34,Math.ceil(String(text).length/24)*19+8);return{w:width,h:height};}
function placeLabel(points,size,boxes){const options=[];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],len=Math.abs(a.x-b.x)+Math.abs(a.y-b.y);for(const t of [.5,.25,.75,.1,.9]){const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;options.push({x,y,len});}}options.sort((a,b)=>b.len-a.len);for(const p of options){const box={x:p.x-size.w/2,y:p.y-size.h/2,...size};if(!boxes.some(r=>intersects(box,r,10)))return{point:{x:p.x,y:p.y},box};}return null;}
const edgesBudget=reserved=>Math.min(40,reserved.length+2);
function routeOne(edge,nodes,nodeBoxes,reserved,anchor,index,history){
 const a=nodes.get(edge.from),b=nodes.get(edge.to);if(!a||!b)return null;
 const used=history.filter(s=>![edge.from,edge.to].some(k=>k===s.from||k===s.to));
 const clear=16+index/(index+35)*12,nodePadding=clear-CLEAR;
 nodeBoxes=nodeBoxes.map(r=>({...r,x:r.x-nodePadding,y:r.y-nodePadding,w:r.w+2*nodePadding,h:r.h+2*nodePadding}));
 const offset=finite(edge.curveOffset)?edge.curveOffset:0,starts=ports(a,offset,anchor,clear,edge.fromPort),ends=ports(b,offset,anchor,clear,edge.toPort),boxes=[...nodeBoxes,...reserved.map(r=>({...r,x:r.x-clear/2,y:r.y-clear/2,w:r.w+clear,h:r.h+clear}))];
 let found=search(starts,ends,boxes,used),label=null,status='ok';
 const size=labelSize(edge.text||'');
 if(found&&edge.text)label=placeLabel(found.points,size,boxes);
 if(edge.text&&(!found||!label)){
  const extents=nodeBoxes.length?nodeBoxes:[...nodes.values()].map(o=>rectangle(o));
  const right=Math.max(...extents.map(r=>r.x+r.w)),top=Math.min(...extents.map(r=>r.y)),bottom=Math.max(...extents.map(r=>r.y+r.h));
  const rows=Math.max(1,Math.floor(Math.max(400,bottom-top)/(size.h+32))),preferred=(a.y+a.h/2+b.y+b.h/2)/2;
  const rowOrder=Array.from({length:rows},(_,i)=>i).sort((a,b)=>Math.abs(top+(a+.5)*(size.h+32)-preferred)-Math.abs(top+(b+.5)*(size.h+32)-preferred));
  // Pack labelled buses beside the graph, instead of an ever-growing tower.
  outer:for(let col=0;col<edgesBudget(reserved);col++)for(const row of rowOrder){
   const x=right+48+col*(size.w+48),y=top+(row+.5)*(size.h+32),p1={x,y},p2={x:x+size.w+32,y},labelBox={x:x+16,y:y-size.h/2,...size};
   if(boxes.some(r=>intersects(labelBox,r,16)))continue;
   const busBox={x:labelBox.x-10,y:labelBox.y-10,w:size.w+20,h:size.h+20};
   const first=search(starts,[p1],[...boxes,busBox],used),last=search([p2],ends,[...boxes,busBox],used);
   if(first&&last){found={points:simplify([...first.points,p2,...last.points]),start:first.start,end:last.end};label={point:{x:(p1.x+p2.x)/2,y},box:labelBox};break outer;}
  }
 }
 if(!found){status='blocked';const p=boxPort(a,edge.fromPort)?.point||anchor(a,{x:b.x+b.w/2,y:b.y+b.h/2}),q=boxPort(b,edge.toPort)?.point||anchor(b,{x:a.x+a.w/2,y:a.y+a.h/2});let points=[p,q];
  if((edge.fromPort||edge.toPort)&&Math.hypot(p.x-q.x,p.y-q.y)<EPS){const extents=[rectangle(a),rectangle(b),...nodeBoxes],roof=Math.min(...extents.map(r=>r.y))-32,right=Math.max(...extents.map(r=>r.x+r.w))+32;points=[p,{x:p.x,y:roof},{x:right,y:roof},{x:right,y:q.y},q];}
  found={points};}
 const points=simplify([...(found.start?.anchor?[found.start.anchor]:[]),...found.points,...(found.end?.anchor?[found.end.anchor]:[])]);
 if(!label)label={point:points[Math.floor(points.length/2)]};
 if(label.box)reserved.push(label.box);
 const extents=[...points,...(label.box?[{x:label.box.x,y:label.box.y},{x:label.box.x+label.box.w,y:label.box.y+label.box.h}]:[])],xs=extents.map(p=>p.x),ys=extents.map(p=>p.y);
 return{d:points.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(''),p:points[0],q:points.at(-1),points,label:label.point,labelBounds:label.box,status,bounds:{x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)}};
}
export function routeAvoiding(edge,objects,anchor,key=objects){
 const all=[...objects.values()],nodes=new Map(all.filter(o=>o.type!=='edge'&&o.type!=='layer'&&finite(o.x)&&finite(o.y)&&finite(o.w)&&finite(o.h)).map(o=>[o.id,o]));
 const edges=all.filter(o=>o.type==='edge'&&o.route==='avoid'&&o.id!==edge.id);edges.push(edge);edges.sort((a,b)=>String(a.id).localeCompare(String(b.id),'en'));
 const stamp=JSON.stringify([...nodes.values()].sort((a,b)=>a.id.localeCompare(b.id,'en')).map(o=>[o.id,o.x,o.y,o.w,o.h,o.rotation,o.shape,o.shape==='line'?[!!o.text,o.z,o.strokeWidth]:null]).concat(edges.map(o=>[o.id,o.from,o.to,o.text,o.curveOffset,o.fromPort?.side,o.fromPort?.offset,o.toPort?.side,o.toPort?.offset])));
 let state=cache.get(key);
 if(!state||state.stamp!==stamp){const retained=contentCache.get(stamp);if(retained){contentCache.delete(stamp);contentCache.set(stamp,retained);state=retained.state;cache.set(key,state);return state.routes.get(edge.id);}}
 if(!state||state.stamp!==stamp){const boxes=[...nodes.values()].filter(o=>o.shape!=='frame'&&!(o.shape==='line'&&!o.text&&o.z===0&&(o.strokeWidth??2)<=1)).map(o=>rectangle(o,CLEAR)),reserved=[],routes=new Map(),history=[];for(let i=0;i<edges.length;i++){const route=routeOne(edges[i],nodes,boxes,reserved,anchor,i,edges.length<=80?history:[]);routes.set(edges[i].id,route);if(route)for(let j=1;j<route.points.length;j++)history.push({a:route.points[j-1],b:route.points[j],from:edges[i].from,to:edges[i].to});}state={stamp,routes};cache.set(key,state);remember(stamp,state);}
 return state.routes.get(edge.id);
}
