import {tr} from './i18n.js';
// Files travel in the same versioned board snapshot as images. No upload service or external URLs.
const allowed={'video/webm':'WebM','video/mp4':'MP4','application/pdf':'PDF','image/gif':'GIF'};
export const formats=Object.keys(allowed).join(',');
export const attachment=o=>o?.type==='shape'&&['local-clip','local-pdf','local-gif'].includes(o.shape);
function typeFor(shape){return shape==='local-pdf'?'application/pdf':shape==='local-gif'?'image/gif':'video/';}
export async function makeFile(file){
 if(!file||!Object.hasOwn(allowed,file.type))throw Error(tr('Choose an MP4, WebM, GIF or PDF file.', 'Выберите MP4, WebM, GIF или PDF.'));
 if(file.size<12||file.size>1048576)throw Error(tr('Choose a file between 12 bytes and 1 MiB.', 'Для встроенного файла выделен 1 МиБ. Выберите файл меньшего размера.'));
 const url=await new Promise((ok,no)=>{
  const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>no(Error(tr('Could not read the file.', 'Не удалось прочитать файл.')));reader.readAsDataURL(file);
 });
 const shape=file.type==='application/pdf'?'local-pdf':file.type==='image/gif'?'local-gif':'local-clip';
 return {id:'attach',type:'shape',shape,src:url,x:0,y:0,w:460,h:shape==='local-pdf'?116:258,text:file.name.slice(0,200),fill:'#f2effc',stroke:'#c2b9eb',strokeWidth:1};
}
export function attachView(o,parent){
 const match=/^data:(video\/mp4|video\/webm|application\/pdf|image\/gif);base64,/.exec(o.src);
 if(!match||!match[1].startsWith(typeFor(o.shape)))throw Error(tr('The file type doesn\'t match the attachment.', 'Неверный тип файла.'));
 const type=match[1],raw=atob(o.src.slice(match[0].length));
 const src=URL.createObjectURL(new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type}));
 const title=document.createElement('p');title.textContent=o.text;parent.append(title);
 let preview;
 if(o.shape!=='local-pdf'){
   preview=document.createElement(o.shape==='local-clip'?'video':'img');preview.style.cssText='max-width:100%;max-height:46dvh;display:block;margin:10px auto';
   if(o.shape==='local-clip'){preview.controls=true;preview.preload='metadata';preview.playsInline=true;}
   preview.src=o.shape==='local-gif'?o.src:src;preview.setAttribute('aria-label',o.text);parent.append(preview);
 }
 const save=document.createElement('a');save.download=tr('Attachment.', 'Материал.')+allowed[type].toLowerCase();save.textContent=tr('Download · ', 'Скачать · ')+allowed[type];save.href=src;parent.append(save);
 return ()=>{preview?.pause?.();if(preview)preview.removeAttribute('src');URL.revokeObjectURL(src);};
}
// Recognise a single deliberate stroke. Preserve the editable original.
export function recognize(ink){
 if(ink?.shape!=='ink'||!Array.isArray(ink.points)||ink.points.length<3)throw Error(tr('Select a single pen stroke.', 'Выделите один рисунок пером.'));
 const pts=ink.points,dx=ink.w,dy=ink.h,first=pts[0],last=pts.at(-1),dist=(a,b)=>Math.hypot((a[0]-b[0])*dx,(a[1]-b[1])*dy);
 const length=pts.slice(1).reduce((sum,p,i)=>sum+dist(p,pts[i]),0);
 const object={id:'recognized',type:'shape',x:0,y:0,w:Math.max(dx,24),h:Math.max(dy,24),text:'',stroke:ink.stroke||'#6250cf',strokeWidth:2,fill:'none'};
 if(length<22)throw Error(tr('Draw a longer line or a larger closed shape.', 'Нарисуйте линию или замкнутую фигуру крупнее.'));
 if(dist(first,last)>length*.93)return {...object,w:dx,h:dy,shape:'line',points:[first,last]};
 if(dist(first,last)>length*.22||Math.min(dx,dy)<20)throw Error(tr('Close the shape or draw a straighter line.', 'Замкните фигуру или проведите более прямую линию.'));
 const min=i=>Math.min(...pts.map(p=>p[i])),max=i=>Math.max(...pts.map(p=>p[i]));
 const [x0,y0]=[min(0),min(1)],[dw,dh]=[max(0)-x0,max(1)-y0];
 if(dw<.01||dh<.01)throw Error(tr('Could not recognize the shape.', 'Не удалось определить форму.'));
 const scores=[0,0,0],shapes=['ellipse','rect','diamond'];
 for(const [x,y]of pts){
   const u=Math.abs((x-x0)/dw*2-1),v=Math.abs((y-y0)/dh*2-1);
   scores[0]+=Math.abs(Math.hypot(u,v)-1);
   scores[1]+=Math.abs(Math.max(u,v)-1);
   scores[2]+=Math.abs(u+v-1);
 }
 const best=Math.min(...scores);
 if(best>pts.length*.21)throw Error(tr('Try drawing an oval, a rectangle or a diamond.', 'Попробуйте нарисовать овал, прямоугольник или ромб.'));
 return {...object,shape:shapes[scores.indexOf(best)]};
}
