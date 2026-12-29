/** Native board objects for product teams. One table is shared by all three views. */
const text = {type:'text'}, date = {type:'date',format:'ru'}, number = {type:'number'};
const choice = (...options)=>({type:'select',options});
const status = choice('В планах','В работе','Проверка','Готово');
const priority = choice('Высокий','Средний','Низкий');
const table = (labels,fields,data,extra={})=>({
  type:'table', id:'records', x:0, y:0, w:Math.max(930,labels.length*175),
  h:Math.min(900,Math.max(228,64*(data.length+1))), tableFields:fields,
  text:JSON.stringify([labels,...data]), ...extra,
});
const iso = (base,offset)=>{
  const d=new Date(base+'T00:00:00Z');
  if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==base)throw Error('Выберите дату начала.');
  d.setUTCDate(d.getUTCDate()+offset);
  if(d.getUTCFullYear()>9999)throw Error('Выберите более ранний год.');
  return d.toISOString().slice(0,10);
};

export function localDay(now=new Date()){
  return [String(now.getFullYear()).padStart(4,'0'),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}

export const products = [
  {id:'backlog',label:'Бэклог и спринт',note:'Статус, приоритет, исполнитель, даты и оценка',hint:'Задачи можно перетаскивать между колонками. Статус и даты остаются в одной таблице.'},
  {id:'rice',label:'Приоритеты RICE',note:'Сравнить идеи по отдаче от работы',hint:'Охват × влияние × уверенность в процентах ÷ 100 ÷ трудозатраты. Сверху окажутся идеи с наибольшим результатом.'},
  {id:'okr',label:'Цели и результаты',note:'Следить за прогрессом по OKR',hint:'Прогресс равен доле пути от старта к цели. Работает и для показателей, которые нужно уменьшить.'},
  {id:'risk',label:'Риски проекта',note:'Вероятность и последствия',hint:'Оцените вероятность и последствия от 1 до 5. Произведение двух чисел помогает выбрать, что разобрать первым.'},
  {id:'journey',label:'Путь клиента',note:'Действия, впечатления и проблемы',hint:'Отметьте, что делает и чувствует человек на каждом этапе. Для трудных мест добавьте идею улучшения.'},
  {id:'retro',label:'Ретроспектива',note:'Собрать обратную связь после спринта',hint:'Заполните стикеры и проголосуйте за изменения. Последняя колонка поможет договориться о следующем шаге.'},
];

export const backlogExample=['Собрать вопросы клиентов','Упростить форму заказа','Проверить оплату','Открыть доступ группе'];
function tasks({lines,start=localDay(),view='kanban',example=false}){
  if(!['grid','kanban','timeline','matrix'].includes(view))throw Error('Выберите представление для задач.');
  const titles=lines.map(s=>s.trim()).filter(Boolean);
  if(!titles.length)throw Error('Напишите хотя бы одну задачу.');
  if(titles.length>60||titles.some(s=>s.length>500))throw Error('За один раз можно добавить до 60 задач, в каждой до 500 символов.');
  const data=titles.map((title,i)=>{
    const lane=example?[3,1,2,0][i%4]:0;
    return [title,status.options[lane],priority.options[example?i%3:1],example?['Лена','Дима','Ася','Марк'][i%4]:'',
      iso(start,Math.floor(i/2)*3),iso(start,Math.floor(i/2)*3+2),example?['2','5','3','1'][i%4]:''];
  });
  const maxLane=Math.max(...status.options.map(k=>data.filter(r=>r[1]===k).length));
  const size=view==='matrix'?Math.max(706,230+maxLane*320):view==='kanban'?Math.max(490,90+maxLane*432):Math.max(275,78*(data.length+1));
  return table(['Задача','Статус','Приоритет','Кто делает','Начало','Окончание','Баллы'],
    [text,status,priority,text,date,date,number],data,{
      tableView:view,tableGroup:1,tableTimeline:{label:0,start:4,end:5},h:Math.min(2800,Math.max(size,695))
    });
}

const examples={
  rice:[['Идея','Охват','Влияние','Уверенность, %','Чел.-мес.','RICE'],
    ['Быстрый заказ','800','1','80','2','320'],
    ['Повтор заказа','420','2','70','3','196'],
    ['Подсказки','250','0.5','90','1','112.5']],
  okr:[['Ключевой результат','Старт','Сейчас','Цель','Прогресс, %'],
    ['Конверсия в заказ, %','10','13','15','60'],
    ['Ожидание, мин','12','8','4','50'],
    ['Оценка поддержки','4','4.4','4.5','80']],
  risk:[['Риск','Вероятность','Последствия','Оценка'],
    ['Перенос поставки','4','5','20'],['Отказ оплаты','3','4','12'],['Ошибка в письме','2','2','4']]
};

function metric(key,example){
  const [head,...rows]=examples[key];
  const options={tableMetric:key};
  if(key!=='okr')options.tableSort={column:head.length-1,direction:'desc'};
  return table(head,head.map((_,i)=>!i?text:i===head.length-1?{...number,precision:2}:number),
               example?rows:[Array(head.length).fill('')],options);
}

function workshop(key,example){
  const journey=key==='journey';
  const columns=journey?['Поиск','Выбор','Заказ','Получение']:['Что помогало','Что мешало','Что попробуем','Кто и когда'];
  const labels=journey?['Действие','Ощущение','Проблема','Что улучшить']:[];
  const notes=journey?[
    ['Ищу подарок','Сравниваю товары','Оплачиваю заказ','Иду за посылкой'],
    ['Интересно','Сомневаюсь','Волнуюсь','Радуюсь'],
    ['Много лишнего','Не вижу разницы','Неясно, прошла ли оплата','Не нахожу вход'],
    ['Фильтр по цене','Сравнение рядом','Статус платежа','Фото входа']
  ]:[
    ['Обсуждали макет вместе','Поздно узнали о сроках','Начинать с проверки рисков','Лена, до вторника'],
    ['Видели отзывы клиентов','Слишком много созвонов','Собирать вопросы письменно','Марк, в пятницу']
  ];
  const offset=journey?200:30;
  const nodes=[{id:'map',type:'shape',shape:'frame',x:0,y:0,w:offset+4*242+16,h:135+notes.length*133,
    text:journey?'Путь клиента':'Ретроспектива спринта',fill:'#ffffff',stroke:'#c4bee0',ink:'#282337',fontSize:21,strokeWidth:1,z:0}];
  function label(id,value,x,y){
    nodes.push({id,type:'text',frame:'map',x,y,w:180,h:48,text:value,fontSize:18,ink:'#403658'});
  }
  columns.forEach((v,i)=>label('col'+i,v,offset+i*242,63));
  labels.forEach((v,j)=>label('row'+j,v,22,141+j*133));
  notes.forEach((row,j)=>row.forEach((value,i)=>{
    nodes.push({id:'slip'+j+'_'+i,type:'sticky',frame:'map',x:offset+i*242,y:107+j*133,w:222,h:115,
      color:['blue','yellow','pink','green'][journey?j:i],text:example?value:''});
  }));
  return nodes;
}

export function projectObjects(kind,opts={}){
  if(kind==='backlog')return [tasks(opts)];
  if(Object.hasOwn(examples,kind))return [metric(kind,opts.example)];
  if(['journey','retro'].includes(kind))return workshop(kind,opts.example);
  throw Error('Выберите инструмент.');
}
