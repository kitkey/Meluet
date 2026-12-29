import {tr, locale} from './i18n.js';
/** Shared calendar geometry for the live table and vector export. UTC date-only. */
const NS='http://www.w3.org/2000/svg';
export function calendarDay(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return null;const t=Date.parse(value+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?t/86400000:null;}
export function timelineData(o,records){
 const config=o.tableTimeline;if(!config)return {tasks:[],invalid:0,configured:false};const tasks=[];let invalid=0;
 for(const r of records.slice(1)){if(!r.cells.some(v=>v.trim()))continue;const start=calendarDay(r.cells[config.start]),end=calendarDay(r.cells[config.end]);if(start===null||end===null||end<start){invalid++;continue;}tasks.push({index:r.index,label:r.cells[config.label]||tr('Untitled','Без названия'),start,end});}
 return {tasks,invalid,configured:true,min:tasks.length?Math.min(...tasks.map(t=>t.start)):0,max:tasks.length?Math.max(...tasks.map(t=>t.end))+1:1};
}
export function createTimelineSVG(o,records){
 const make=(tag,attrs={},text)=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;},data=timelineData(o,records),w=o.w,h=o.h,labelWidth=Math.min(240,w*.34),plotWidth=w-labelWidth-22,root=make('svg',{viewBox:`0 0 ${w} ${h}`,width:w,height:h,role:'img','aria-label':tr('Task timeline','Календарный план задач')});
 root.append(make('rect',{width:w,height:h,fill:'#fff',stroke:'#bbc9d3'}));
 const text=(x,y,t,size=13,fill='#29372d')=>root.append(make('text',{x,y,'font-family':'Segoe UI,sans-serif','font-size':size,fill},t));
 if(!data.configured||!data.tasks.length){text(14,32,!data.configured?tr('Choose start and end columns in table settings.','Выберите столбцы начала и конца в параметрах таблицы.'):tr('No tasks have a valid date range.','Нет задач с корректным диапазоном дат.'));if(data.invalid)text(14,56,tr(`Rows skipped: ${data.invalid}`,`Пропущено строк: ${data.invalid}`));return root;}
 const fmt=day=>new Date(day*86400000).toLocaleDateString(locale,{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}),span=data.max-data.min;
 text(12,24,tr('Task','Задача'));text(labelWidth,24,fmt(data.min));const end=make('text',{x:w-10,y:24,'text-anchor':'end','font-family':'Segoe UI,sans-serif','font-size':12,fill:'#29372d'},fmt(data.max-1));root.append(end);
 const rowHeight=Math.max(22,Math.min(54,(h-65)/data.tasks.length));
 for(const[tIndex,t]of data.tasks.entries()){const y=44+tIndex*rowHeight;if(y+rowHeight>h-15)break;const title=make('title',{},`${t.label}: ${fmt(t.start)} — ${fmt(t.end)}`),label=make('text',{x:12,y:y+17,'font-family':'Segoe UI,sans-serif','font-size':13,fill:'#29372d'},Array.from(t.label).slice(0,Math.max(4,Math.floor(labelWidth/8)-3)).join('')+(t.label.length>labelWidth/8-3?'…':''));label.append(title);root.append(label);root.append(make('line',{x1:labelWidth,y1:y+rowHeight-3,x2:w-10,y2:y+rowHeight-3,stroke:'#e1e6dc'}));const x=labelWidth+(t.start-data.min)/span*plotWidth,bw=Math.max(3,(t.end-t.start+1)/span*plotWidth);const bar=make('rect',{x,y:y+3,width:bw,height:Math.max(12,rowHeight-13),rx:3,fill:'#6250cf','data-timeline-row':t.index});bar.append(make('title',{},`${t.label}: ${fmt(t.start)} — ${fmt(t.end)}`));root.append(bar);}
 const capacity=Math.max(0,Math.floor((h-59)/rowHeight)),hidden=Math.max(0,data.tasks.length-capacity);if(hidden)text(12,h-5,tr(`Increase the table height to see ${hidden} more ${hidden===1?'task':'tasks'}.`,`Ещё ${hidden} задач: увеличьте высоту таблицы`),11);else if(data.invalid)text(12,h-5,tr(`Rows skipped due to invalid dates: ${data.invalid}`,`Пропущено строк с неверными датами: ${data.invalid}`),11,'#8a3543');return root;
}
