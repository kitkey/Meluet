import {tr} from './i18n.js';
/** These widgets remain editable shape/text objects and are exported as vectors.
 * User input only ever becomes text. No embedded scripts, arbitrary HTML or remote fetch.
 */
export const names={
  'paper-flip':tr('Flip card','Двусторонняя карточка'),
  'local-clip':tr('Video','Видео'),'local-gif':'GIF','local-pdf':'PDF',
  'paper-code':tr('Code snippet','Код'),'paper-doc':tr('Document','Документ'),'paper-notes':tr('Meeting notes','Заметки к встрече'),
  'paper-emoji':tr('Emoji','Эмодзи'),'paper-link':tr('Link','Ссылка'),'paper-wheel':tr('Spinner','Колесо выбора'),
  'paper-stack':tr('Sticky note stack','Стопка стикеров'),'paper-scale':tr('Rating scale','Шкала согласия'),'paper-poll':tr('Poll','Опрос'),
};
export const isMaterial=o=>o?.type==='shape'&&Object.hasOwn(names,o.shape);
export const emoji='👍 👎 👏 🙌 😄 🤔 😮 😐 😢 😍 🎉 ⭐ ❤️ 💡 🔥 🚀 👀 🎯 ✅ ❌ 🟢 🟡 🔴 🧭'.split(' ');
export const examples={
 'paper-flip':tr('What should we test first?\nHow easy it is to check out','Что проверяем первым?\nУдобство оформления заказа'),
 'paper-code':'function progress(done, total) {\n  return total ? done / total : 0;\n}',
 'paper-doc':tr('# Hypothesis\nReduce the checkout form from five fields to three.\n## How to measure it\nCompare checkout completion rates over a week.\n- [ ] Choose a test group\n- [ ] Check event tracking','# Гипотеза\nУменьшим число полей заказа с пяти до трёх.\n## Как измерим результат\nСравним долю завершённых заказов за неделю.\n- [ ] Выбрать аудиторию\n- [ ] Проверить события'),
 'paper-notes':tr('# Team meeting\n## Decisions\nShow the mockup to five customers first.\n## Next steps\n- [ ] Recruit participants\n- [ ] Collect questions','# Встреча команды\n## Решили\nСначала показать макет пяти покупателям.\n## Следующие шаги\n- [ ] Найти участников\n- [ ] Собрать вопросы'),
 'paper-emoji':'💡','paper-link':tr('https://example.org/\nProject resources','https://example.org/\nМатериалы проекта'),
 'paper-wheel':tr('Design\nEngineering\nResearch\nSupport','Дизайн\nРазработка\nИсследования\nПоддержка'),
 'paper-stack':tr('Idea','Идея'),'paper-scale':tr('How ready are we to launch?\nNot at all ready\nReady to launch','Насколько мы готовы к запуску?\nСовсем не готовы\nПолностью готовы'),
 'paper-poll':tr('What should we test first?\nPayments\nDelivery\nSearch','Что проверить первым?\nОплата\nДоставка\nПоиск'),
 org:tr('Head of Product\n  Design\n    Research\n  Engineering\n    Web\n    Mobile','Руководитель продукта\n  Дизайн\n    Исследования\n  Разработка\n    Веб\n    Мобильная команда'),
 grid:tr('Hypothesis\tSignal\tNext step\nDemand\tSign-ups\tInterviews\nUsability\tErrors\tNew design','Гипотеза\tСигнал\tРешение\nСпрос\tЗаявки\tИнтервью\nУдобство\tОшибки\tНовый макет')
};
export const inputs={
 'paper-flip':tr('Enter one line per side, front first. Everyone on the board can see both sides.','По строке на каждую сторону. Первая строка будет видна сразу. Обе стороны доступны участникам доски.'),
 'paper-code':tr('Paste your code here. Meluet displays it without running it.','Исходный текст. Код не исполняется.'),
 'paper-doc':tr('Use # and ## for headings. Start tasks with - [ ] or - [x].','Заголовки через # и ##. Для задач используйте - [ ] или - [x].'),
 'paper-notes':tr('Record decisions and check off completed tasks.','Запишите принятые решения и отметьте выполненные пункты.'),
 'paper-link':tr('Put an HTTPS link on the first line and an optional label on the second. The link opens only when you click it.','Первая строка — ссылка HTTPS. Вторая — ваша подпись. Сайт открывается только по нажатию.'),
 'paper-emoji':tr('Pick an emoji or paste your own.','Выберите знак или вставьте свой.'),
 'paper-wheel':tr('Enter one option per line. Double-click the spinner on the board to spin again.','По одному варианту в строке. Откройте колесо на доске двойным щелчком для нового выбора.'),
 'paper-stack':tr('Enter the text for each sticky note. Double-click the stack to take another note.','Укажите текст заготовки. Двойной щелчок по стопке позволит вытянуть ещё один стикер.'),
 'paper-scale':tr('Enter a question, then label each end of the scale on its own line. Everyone can see the responses.','Сначала вопрос, затем крайние значения на отдельных строках. Ответы видны всем.'),
 'paper-poll':tr('Enter a question on the first line, then 2 to 8 options, one per line. Everyone can see the responses.','В первой строке вопрос. Дальше от 2 до 8 вариантов. Ответы видны всем.'),
 org:tr('Enter one person or team per line. Indent direct reports by two spaces per level.','Один сотрудник или отдел в строке. Для подчинённых поставьте два пробела перед именем.'),
 grid:tr('Paste cells from a spreadsheet. The first row becomes the header.','Вставьте ячейки из таблицы. Первая строка станет заголовком.')
};
const dimension={
 'paper-flip':[480,244],
 'paper-code':[620,312],'paper-doc':[580,440],'paper-notes':[520,370],
 'paper-link':[470,115],'paper-emoji':[132,132],'paper-wheel':[416,366],
 'paper-stack':[215,175],'paper-scale':[620,244],'paper-poll':[510,356],
};
const colours=['#6053cc','#147f70','#c56629','#5884ba','#a84672','#537231','#7f6bdc','#b57922'];
export function safeLink(text){
 const raw=String(text).split('\n')[0].trim();
 try{const u=new URL(raw);if(u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048)return u;}
 catch{}
 return null;
}
export function activity(o){
 let value;
 try{value=JSON.parse(o.text);}catch{}
 if(!value||typeof value!=='object'||!Array.isArray(value.lines)||value.lines.some(v=>typeof v!=='string')||value.lines.length>24)throw Error(tr('Could not read the options.','Не удалось прочитать варианты.'));
 const size=o.shape==='paper-scale'?5:o.shape==='paper-poll'?value.lines.length-1:value.lines.length;
 if(size<2||size>24)throw Error(tr('Add at least two options.','Не хватает вариантов.'));
 const votes=Array.isArray(value.votes)?value.votes.filter(v=>Array.isArray(v)&&typeof v[0]==='string'&&typeof v[1]==='string'&&Number.isInteger(v[2])&&v[2]>=0&&v[2]<size):[];
 const winner=Number.isInteger(value.winner)&&value.winner>=0&&value.winner<size?value.winner:-1;
 const counts=Array.from({length:size},(_,i)=>votes.filter(v=>v[2]===i).length);
 return {lines:value.lines,votes,winner,counts};
}
export function votePatch(o,actor,caption,choice){
 const state=activity(o);
 if(!Number.isInteger(choice)||choice<0||choice>=state.counts.length)throw Error(tr('Choose one option.','Выберите один вариант.'));
 const votes=state.votes.filter(v=>v[0]!==actor);
 if(!state.votes.some(v=>v[0]===actor&&v[2]===choice))votes.push([actor,String(caption).slice(0,70),choice]);
 return {text:JSON.stringify({lines:state.lines,votes})};
}
export function spinnerResult(size){
 if(!Number.isInteger(size)||size<2||size>24)throw Error(tr('Enter 2 to 24 options.','Нужно от 2 до 24 вариантов.'));
 let v=new Uint32Array(1);
 do{crypto.getRandomValues(v);}while(v[0]>=Math.floor(4294967296/size)*size);
 return v[0]%size;
}

export function organization(text){
 const list=text.replace(/\t/g,'  ').split('\n').filter(l=>l.trim());
 if(!list.length||list.length>42)throw Error(tr('Enter 1 to 42 lines for the org chart.','Для схемы нужно от 1 до 42 строк.'));
 const nodes=[],edges=[],stack=[],children=new Map();
 list.forEach((s,i)=>{
  const depth=s.match(/^ */)[0].length/2;
  if(!Number.isInteger(depth)||depth>stack.length||depth>8||(i>0&&!depth))throw Error(tr(`Check line ${i+1}. Use two spaces per level and a single top-level entry.`,`Строка ${i+1}. Проверьте двухпробельный отступ и единственный корневой узел.`));
  const parent=stack[depth-1],id='person'+i;
  const n={id,type:'shape',shape:'rect',x:0,y:depth*146,w:208,h:78,text:s.trim(),fill:depth?depth===1?'#e7e2ff':'#ffffff':'#4932ac',ink:depth?'#2d2750':'#ffffff',stroke:depth?'#9786df':'#4932ac',strokeWidth:1,fontSize:16};
  if(n.text.length>95)throw Error(tr(`Shorten the label on line ${i+1} to 95 characters or fewer.`,`Сократите подпись в строке ${i+1} до 95 знаков.`));
  if(parent){
   children.get(parent.id).push(n);
   edges.push({id:'reports'+i,type:'edge',from:parent.id,to:id,route:'elbow',arrow:'none',stroke:'#8778be',strokeWidth:2,text:''});
  }
  children.set(id,[]);nodes.push(n);stack.length=depth;stack.push(n);
 });
 let leaf=0;
 function arrange(node){
  const subs=children.get(node.id);
  if(!subs.length)node.x=leaf++*235;
  else{subs.forEach(arrange);node.x=(subs[0].x+subs.at(-1).x)/2;}
 }
 arrange(nodes[0]);return [...nodes,...edges];
}
export function materialObjects(shape,text){
 text=String(text).replace(/\r\n?/g,'\n').trimEnd();
 if(!text.trim()||text.length>19500)throw Error(tr('Enter up to 19,500 characters.','Заполните поле. Максимум 19 500 знаков.'));
 if(shape==='org')return organization(text);
 if(shape==='grid'){
  const rows=text.split('\n').map(l=>l.split('\t')),cols=Math.max(...rows.map(r=>r.length));
  if(rows.length>150||cols>20||rows.some(r=>r.some(c=>c.length>500)))throw Error(tr('Split the data into tables of up to 150 rows and 20 columns. Each cell can hold up to 500 characters.','Разделите данные на таблицы до 150 строк и 20 столбцов, по 500 знаков в ячейке.'));
  rows.forEach(r=>{while(r.length<cols)r.push('');});
  return [{id:'grid',type:'table',x:0,y:0,w:Math.max(500,cols*175),h:Math.max(160,rows.length*60),text:JSON.stringify(rows)}];
 }
 if(!Object.hasOwn(names,shape))throw Error(tr('Unknown element type.','Неизвестный материал.'));
 const [w,h]=dimension[shape],lines=text.split('\n').map(l=>l.trim()).filter(Boolean);
 if(shape==='paper-flip'){
  const sides=text.split('\n').map(s=>s.trim());
  if(sides.length!==2||sides.some(s=>!s||Array.from(s).length>160))throw Error(tr('Enter one line on each side, up to 160 characters per side.','Заполните обе стороны. На каждой нужна одна строка до 160 знаков.'));
  text=sides.join('\n');
 }
 if(shape==='paper-link'&&(!safeLink(text)||text.split('\n').length>2))throw Error(tr('Enter an HTTPS link without a username or password. You can add a label on the next line.','Нужны ссылка HTTPS без логина и пароля и необязательная подпись.'));
 if(['paper-wheel','paper-scale','paper-poll'].includes(shape)){
  if((shape==='paper-wheel'&&(lines.length<2||lines.length>24))||(shape==='paper-scale'&&lines.length!==3)||(shape==='paper-poll'&&(lines.length<3||lines.length>9))||lines.some(v=>v.length>125))throw Error(tr('Check the number of lines. Use up to 125 characters per line.','Проверьте число строк. В одной строке до 125 знаков.'));
  if(shape!=='paper-scale'&&new Set(lines.slice(shape==='paper-poll'?1:0)).size!==lines.length-(shape==='paper-poll'?1:0))throw Error(tr('Use a different value for each option.','Укажите разные варианты.'));
  text=JSON.stringify({lines});
 }
 if(shape==='paper-emoji'&&Array.from(text).length>12)throw Error(tr('Enter a single emoji.','Оставьте один эмодзи.'));
 return [{id:'material',type:'shape',shape,text,x:0,y:0,w,h:shape==='paper-poll'?106+40*(lines.length-1):h,fill:'#ffffff',stroke:'#d7d4e5',strokeWidth:1,ink:'#262436',fontSize:16}];
}
const NS='http://www.w3.org/2000/svg';
function svg(tag,attrs={},label){
 const n=document.createElementNS(NS,tag);
 for(const [key,value]of Object.entries(attrs))n.setAttribute(key,String(value));
 if(label!==undefined)n.textContent=label;
 return n;
}
export function materialSVG(o){
 const w=o.w,h=o.h,k=o.shape,root=svg('svg',{viewBox:'0 0 '+w+' '+h,width:w,height:h,'aria-label':names[k],role:'img',overflow:'hidden'});
 const add=(...args)=>{const n=svg(...args);root.append(n);return n;};
 const rectangle=(x,y,w,h,fill,rx=10,stroke='none')=>add('rect',{x,y,width:Math.max(0,w),height:Math.max(0,h),rx,fill,stroke});
 function line(x,y,value,size=16,fill='#282337',weight=400,anchor='start',limit,face='Segoe UI, sans-serif'){
  let text=String(value),max=limit??Math.max(1,Math.floor((w-x-10)/(size*.58)));
  if(Array.from(text).length>max)text=Array.from(text).slice(0,Math.max(1,max-1)).join('')+'…';
  return add('text',{x,y,'text-anchor':anchor,fill,'font-size':size,'font-weight':weight,'font-family':face,'xml:space':'preserve'},text);
 }
 if(['local-clip','local-gif','local-pdf'].includes(k)){
  rectangle(1,1,w-2,h-2,k==='local-pdf'?'#f7f5ff':'#24233e',12,'#d7d4e5');
  line(20,34,names[k],16,k==='local-pdf'?'#5645ba':'#c6bef3',600);
  if(k!=='local-pdf'){add('circle',{cx:w/2,cy:h/2-13,r:36,fill:'#6250ce'});add('path',{d:'M '+(w/2-8)+' '+(h/2-28)+' l 23 15 -23 15 Z',fill:'#ffffff'});}
  line(20,h-48,o.text,18,k==='local-pdf'?'#2d2946':'#ffffff',600);
  line(20,h-21,k==='local-pdf'?tr('Double-click to download','Двойной щелчок для скачивания'):tr('Double-click to view','Двойной щелчок для просмотра'),14,k==='local-pdf'?'#575079':'#d6ceff');
  return root;
 }
 if(k==='paper-flip'){
  rectangle(1,1,w-2,h-2,'#eeebff',14,'#b8abf0');
  line(20,29,tr('Flip card','Две стороны'),14,'#534294',600);
  const front=String(o.text).split('\n')[0];
  const size=Math.max(12,Math.min(25,Math.sqrt(Math.max(1,w-40)*Math.max(1,h-86)/Math.max(1,Array.from(front).length)*.85)));
  const max=Math.max(2,Math.floor((w-44)/(size*.65))),limit=Math.max(1,Math.floor((h-72)/(size*1.35)));
  let words=Array.from(front),rows=[];
  while(words.length&&rows.length<limit){
   const end=words.length>max?words.slice(0,max+1).lastIndexOf(' '):0;
   rows.push(words.splice(0,end>max*.5?end+1:max).join('').trim());
  }
  if(words.length)rows[rows.length-1]+='…';
  rows.forEach((s,i)=>line(w/2,h/2+size*(.35+(i-(rows.length-1)/2)*1.35),s,size,'#262043',600,'middle',max+1));
  line(20,h-18,tr('Double-click to flip','Двойной щелчок, чтобы перевернуть'),14,'#534294',400);
  return root;
 }
 if(k==='paper-emoji'){line(w/2,h*.75,o.text,Math.min(w,h)*.69,'#292438',400,'middle',16,'Segoe UI Emoji, sans-serif');return root;}
 if(k==='paper-stack'){
  for(let i=2;i>=0;i--)rectangle(2+i*6,2+(2-i)*6,w-18,h-18,['#ffe776','#ffda64','#ffd158'][i],4,'#dec06a');
  line(20,54,o.text,20,'#4b3822',600);line(20,h-26,tr('+ Take a sticky','+ Взять стикер'),14,'#5b402d');return root;
 }
 const code=k==='paper-code';
 rectangle(1,1,w-2,h-2,code?'#202337':'#ffffff',12,code?'#3d4055':'#d7d4e5');
 const title=names[k];
 line(20,30,title,14,code?'#bebaf9':'#5a43c6',650);
 if(k==='paper-link'){
  const url=safeLink(o.text);
  line(20,65,o.text.split('\n')[1]||url?.hostname||tr('Invalid link','Неверная ссылка'),21,'#282337',640);
  line(20,91,url?.hostname||'',15,'#605a72');return root;
 }
 if(['paper-doc','paper-code','paper-notes'].includes(k)){
  let y=63;const raw=o.text.split('\n');
  for(let i=0;i<raw.length;i++){
   let word=raw[i];
   if(y>h-15){line(18,h-7,'…',14,code?'#d9d4e0':'#564587');break;}
   if(code){
    line(38,y,i+1,13,'#9b9ebe',400,'end',5);
    line(54,y,word,15,/^\s*(#|\/\/)/.test(word)?'#9ed7bc':/^\s*(function|def|const|import|class|let)\b/.test(word)?'#e0c3ff':'#f3f5ff',400,'start',undefined,'Consolas, monospace');
    y+=22;continue;
   }
   const head=/^#{1,2} /.test(word),size=head?21:16,cap=Math.max(2,Math.floor((w-45)/(size*.6)));
   word=word.replace(/^#{1,2} /,'').replace(/^- \[ \] /,'☐ ').replace(/^- \[x\] /i,'☑ ').replace(/^- /,'• ');
   const chars=Array.from(word);
   for(let j=0;j<Math.max(1,chars.length)&&y<h-15;j+=cap){line(20,y,chars.slice(j,j+cap).join(''),size,'#282337',head?650:400);y+=head?30:23;}
  }return root;
 }
 try{
  const {lines,counts,winner}=activity(o);
  if(k==='paper-wheel'){
   const cx=w/2,cy=h*.47,r=Math.min(w*.39,h*.33),n=lines.length;
   for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n,b=2*Math.PI*(i+1)/n,t=(a+b)/2;
    add('path',{d:['M',cx,cy,'L',cx+r*Math.cos(a),cy+r*Math.sin(a),'A',r,r,0,0,1,cx+r*Math.cos(b),cy+r*Math.sin(b),'Z'].join(' '),fill:colours[i%8],stroke:'#fff'});
    line(cx+.61*r*Math.cos(t),cy+.61*r*Math.sin(t)+5,n<7?lines[i]:i+1,n<7?13:11,'#ffffff',600,'middle',n<7?11:3);
   }
   line(cx,h-23,winner===-1?tr('Double-click to spin','Двойной щелчок для выбора'):lines[winner],17,'#4836a6',620,'middle',Math.max(3,Math.floor(w/11)));return root;
  }
  line(20,66,lines[0],19,'#2d2448',650);
  if(k==='paper-poll'){
   for(let i=0;i<counts.length;i++){const y=85+40*i;rectangle(18,y,w-36,32,'#f2f0fa',5);rectangle(18,y,(w-36)*counts[i]/Math.max(1,...counts),32,'#dcd6fd',5);
    line(29,y+22,lines[i+1],15,'#2f2447',500,'start',Math.max(2,Math.floor((w-98)/9)));line(w-28,y+22,counts[i],15,'#463395',650,'end',5);}
  }else{
   const total=counts.reduce((x,y)=>x+y,0);
   counts.forEach((value,i)=>{const x=50+(w-100)*i/4;add('circle',{cx:x,cy:128,r:24,fill:['#ffe0e4','#ffedcf','#eeedfa','#d4f3ed','#c1ece0'][i]});line(x,134,i+1,17,'#282337',600,'middle',5);line(x,173,value,14,'#514079',600,'middle',5);});
   line(20,204,lines[1],14,'#585066',600,'start',26);line(w-20,204,lines[2],14,'#585066',600,'end',26);line(20,h-13,tr('Responses · ','Ответов · ')+total,12,'#585066');
  }
 }catch{line(20,68,tr('Check the data for this item.','Проверьте данные элемента.'));}
 return root;
}
