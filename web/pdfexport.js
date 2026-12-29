import {tr} from './i18n.js';
import {boardSVG,downloadFile} from './exchange.js';
import {visibleObjects} from './layers.js';
import {objectBounds} from './studio.js';

/** Local PDF writer: JPEG pages, bounded raster size, no network or dependencies. */
export function pdfDocument(pages){
 if(!pages.length)throw Error(tr('A PDF needs at least one page.', 'Для PDF нужна хотя бы одна страница.'));
 const encoder=new TextEncoder(),chunks=[],offsets=[0];let length=0;
 const add=value=>{const bytes=typeof value==='string'?encoder.encode(value):value;chunks.push(bytes);length+=bytes.length;};
 const object=(id,value)=>{offsets[id]=length;add(`${id} 0 obj\n`);add(value);add('\nendobj\n');};
 const stream=(id,dictionary,data)=>{offsets[id]=length;add(`${id} 0 obj\n<< ${dictionary} /Length ${data.length} >>\nstream\n`);add(data);add('\nendstream\nendobj\n');};
 add('%PDF-1.4\n%Meluet local export\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>`${3+i*3} 0 R`).join(' ')}] >>`);
 pages.forEach((p,i)=>{const page=3+i*3,image=page+2;
  const width=Number(p.width.toFixed(3)),height=Number(p.height.toFixed(3));
  object(page,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im${i} ${image} 0 R >> >> /Contents ${page+1} 0 R >>`);
  stream(page+1,'',encoder.encode(`q\n${width} 0 0 ${height} 0 0 cm\n/Im${i} Do\nQ`));
  stream(image,`/Type /XObject /Subtype /Image /Width ${p.pixelWidth} /Height ${p.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,p.jpeg);
 });
 const start=length,total=3+pages.length*3;add(`xref\n0 ${total}\n0000000000 65535 f \n`);
 for(let i=1;i<total;i++)add(`${String(offsets[i]).padStart(10,'0')} 00000 n \n`);
 add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
 return new Blob(chunks,{type:'application/pdf'});
}

export async function renderBoardPDF(board,{frames=false,onProgress=()=>{}}={}){
 const visible=visibleObjects(board),nodes=visible.filter(o=>!['edge','layer'].includes(o.type));
 if(!nodes.length)throw Error(tr('Add a visible object before exporting the board.', 'Доска пуста. Добавьте объекты перед экспортом.'));
 const ordered=visible.filter(o=>o.type==='shape'&&o.shape==='frame').sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));
 if(frames&&!ordered.length)throw Error(tr('This board has no frames. Add a frame or export the entire board as a PDF.', 'На доске нет кадров. Добавьте фреймы или выберите PDF всей доски.'));
 const bounds=frames?ordered.map(o=>objectBounds([o])):[objectBounds(nodes)];
 if(bounds.length>50)throw Error(tr('You can export up to 50 frames per PDF. Split the presentation across boards.', 'PDF допускает до 50 кадров. Разделите презентацию на несколько досок.'));
 const {source}=await boardSVG(board),xml=new DOMParser().parseFromString(source,'image/svg+xml');
 xml.querySelectorAll('metadata').forEach(n=>n.remove());
 const svg=xml.documentElement,pages=[];let totalBytes=0;
 for(let i=0;i<bounds.length;i++){
  onProgress(i+1,bounds.length);
  const b=bounds[i],w=Math.max(1,b.w),h=Math.max(1,b.h),scale=Math.min(2,2048/Math.max(w,h));
  const pixelWidth=Math.max(1,Math.round(w*scale)),pixelHeight=Math.max(1,Math.round(h*scale));
  svg.setAttribute('viewBox',`${b.x} ${b.y} ${w} ${h}`);svg.setAttribute('width',pixelWidth);svg.setAttribute('height',pixelHeight);
  const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(xml));
  const canvas=document.createElement('canvas');canvas.width=pixelWidth;canvas.height=pixelHeight;
  try{
   const image=new Image();image.src=url;await image.decode();
   const context=canvas.getContext('2d');if(!context)throw Error(tr('Your browser could not prepare the PDF page.', 'Браузер не смог подготовить страницу PDF.'));
   context.fillStyle='#ffffff';context.fillRect(0,0,pixelWidth,pixelHeight);context.drawImage(image,0,0,pixelWidth,pixelHeight);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));if(!blob)throw Error(tr('Could not create the image for this PDF page.', 'Не удалось создать изображение PDF.'));
   const jpeg=new Uint8Array(await blob.arrayBuffer());totalBytes+=jpeg.length;
   if(totalBytes>40*1024*1024)throw Error(tr('The PDF exceeds 40 MB. Export fewer frames or use smaller images.', 'PDF превышает 40 МБ. Уменьшите число кадров или изображения.'));
   // Fit the frame to a readable landscape/portrait sheet without changing aspect.
   const pageScale=720/Math.max(w,h);
   pages.push({width:w*pageScale,height:h*pageScale,pixelWidth,pixelHeight,jpeg});
  }finally{canvas.width=canvas.height=1;}
 }
 const result=pdfDocument(pages);downloadFile(frames?tr('frames.pdf', 'kadry.pdf'):tr('board.pdf', 'doska.pdf'),result,'application/pdf');
 return {pages:pages.length,bytes:result.size};
}
