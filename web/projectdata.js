import {tr, lang} from './i18n.js';
/** Native board objects for product teams. One table is shared by all three views. */
const text = {type:'text'}, date = {type:'date',format:lang==='ru'?'ru':'iso'}, number = {type:'number'};
const choice = (...options)=>({type:'select',options});
const status = choice(tr('Planned','В планах'),tr('In progress','В работе'),tr('In review','Проверка'),tr('Done','Готово'));
const priority = choice(tr('High','Высокий'),tr('Medium','Средний'),tr('Low','Низкий'));
const table = (labels,fields,data,extra={})=>({
  type:'table', id:'records', x:0, y:0, w:Math.max(930,labels.length*175),
  h:Math.min(900,Math.max(228,64*(data.length+1))), tableFields:fields,
  text:JSON.stringify([labels,...data]), ...extra,
});
const iso = (base,offset)=>{
  const d=new Date(base+'T00:00:00Z');
  if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==base)throw Error(tr('Choose a start date.','Выберите дату начала.'));
  d.setUTCDate(d.getUTCDate()+offset);
  if(d.getUTCFullYear()>9999)throw Error(tr('Choose an earlier year.','Выберите более ранний год.'));
  return d.toISOString().slice(0,10);
};

export function localDay(now=new Date()){
  return [String(now.getFullYear()).padStart(4,'0'),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}

export const products = [
  {id:'backlog',
    label:tr('Backlog and sprint','Бэклог и спринт'),
    note:tr('Track status, priority, assignee, dates and points','Статус, приоритет, исполнитель, даты и оценка'),
    hint:tr('Drag tasks between columns. Each view uses the same table for status and dates.','Задачи можно перетаскивать между колонками. Статус и даты остаются в одной таблице.')},
  {id:'rice',
    label:tr('RICE prioritization','Приоритеты RICE'),
    note:tr('Compare impact against effort','Сравнить идеи по отдаче от работы'),
    hint:tr('Multiply reach by impact and confidence, then divide by effort. Enter confidence as a percentage. Highest scores come first.','Охват × влияние × уверенность в процентах ÷ 100 ÷ трудозатраты. Сверху окажутся идеи с наибольшим результатом.')},
  {id:'okr',
    label:tr('Objectives and key results','Цели и результаты'),
    note:tr('Track progress on OKRs','Следить за прогрессом по OKR'),
    hint:tr('Progress shows how far you have come from the start to the target, even when lower values are better.','Прогресс равен доле пути от старта к цели. Работает и для показателей, которые нужно уменьшить.')},
  {id:'risk',
    label:tr('Project risks','Риски проекта'),
    note:tr('Likelihood and impact','Вероятность и последствия'),
    hint:tr('Rate likelihood and impact from 1 to 5. Multiply them to see which risks to address first.','Оцените вероятность и последствия от 1 до 5. Произведение двух чисел помогает выбрать, что разобрать первым.')},
  {id:'journey',
    label:tr('Customer journey','Путь клиента'),
    note:tr('Map actions, feelings and pain points','Действия, впечатления и проблемы'),
    hint:tr('Describe what customers do and how they feel at each step. Suggest a fix for each problem.','Отметьте, что делает и чувствует человек на каждом этапе. Для трудных мест добавьте идею улучшения.')},
  {id:'retro',
    label:tr('Retrospective','Ретроспектива'),
    note:tr('Gather feedback after a sprint','Собрать обратную связь после спринта'),
    hint:tr('Fill in the sticky notes and vote on changes. Use the last column to agree on next steps.','Заполните стикеры и проголосуйте за изменения. Последняя колонка поможет договориться о следующем шаге.')},
];

export const backlogExample=[tr('Collect customer questions','Собрать вопросы клиентов'),tr('Simplify the checkout form','Упростить форму заказа'),tr('Test payments','Проверить оплату'),tr('Give the group access','Открыть доступ группе')];
function tasks({lines,start=localDay(),view='kanban',example=false}){
  if(!['grid','kanban','timeline','matrix'].includes(view))throw Error(tr('Choose a task view.','Выберите представление для задач.'));
  const titles=lines.map(s=>s.trim()).filter(Boolean);
  if(!titles.length)throw Error(tr('Enter at least one task.','Напишите хотя бы одну задачу.'));
  if(titles.length>60||titles.some(s=>s.length>500))throw Error(tr('Add up to 60 tasks at a time, with up to 500 characters each.','За один раз можно добавить до 60 задач, в каждой до 500 символов.'));
  const data=titles.map((title,i)=>{
    const lane=example?[3,1,2,0][i%4]:0;
    return [title,status.options[lane],priority.options[example?i%3:1],example?[tr('Lena','Лена'),tr('Dima','Дима'),tr('Asya','Ася'),tr('Mark','Марк')][i%4]:'',
      iso(start,Math.floor(i/2)*3),iso(start,Math.floor(i/2)*3+2),example?['2','5','3','1'][i%4]:''];
  });
  const maxLane=Math.max(...status.options.map(k=>data.filter(r=>r[1]===k).length));
  const size=view==='matrix'?Math.max(706,230+maxLane*320):view==='kanban'?Math.max(490,90+maxLane*432):Math.max(275,78*(data.length+1));
  return table([tr('Task','Задача'),tr('Status','Статус'),tr('Priority','Приоритет'),tr('Assignee','Кто делает'),tr('Start','Начало'),tr('End','Окончание'),tr('Points','Баллы')],
    [text,status,priority,text,date,date,number],data,{
      tableView:view,tableGroup:1,tableTimeline:{label:0,start:4,end:5},h:Math.min(2800,Math.max(size,695))
    });
}

const examples={
  rice:[[tr('Idea','Идея'),tr('Reach','Охват'),tr('Impact','Влияние'),tr('Confidence (%)','Уверенность, %'),tr('Person-months','Чел.-мес.'),'RICE'],
    [tr('Quick checkout','Быстрый заказ'),'800','1','80','2','320'],
    [tr('Reorder','Повтор заказа'),'420','2','70','3','196'],
    [tr('Tooltips','Подсказки'),'250','0.5','90','1','112.5']],
  okr:[[tr('Key result','Ключевой результат'),tr('Start','Старт'),tr('Current','Сейчас'),tr('Target','Цель'),tr('Progress (%)','Прогресс, %')],
    [tr('Conversion rate (%)','Конверсия в заказ, %'),'10','13','15','60'],
    [tr('Wait time (min)','Ожидание, мин'),'12','8','4','50'],
    [tr('Support rating','Оценка поддержки'),'4','4.4','4.5','80']],
  risk:[[tr('Risk','Риск'),tr('Likelihood','Вероятность'),tr('Impact','Последствия'),tr('Score','Оценка')],
    [tr('Late delivery','Перенос поставки'),'4','5','20'],[tr('Payment failure','Отказ оплаты'),'3','4','12'],[tr('Email error','Ошибка в письме'),'2','2','4']]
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
  const columns=journey?[tr('Search','Поиск'),tr('Choose','Выбор'),tr('Order','Заказ'),tr('Pick up','Получение')]:[tr('What helped','Что помогало'),tr('What got in the way','Что мешало'),tr('What to try','Что попробуем'),tr('Who and when','Кто и когда')];
  const labels=journey?[tr('Action','Действие'),tr('Feeling','Ощущение'),tr('Problem','Проблема'),tr('What to improve','Что улучшить')]:[];
  const notes=journey?[
    [tr('Looking for a gift','Ищу подарок'),tr('Comparing products','Сравниваю товары'),tr('Paying for my order','Оплачиваю заказ'),tr('Picking up my package','Иду за посылкой')],
    [tr('Curious','Интересно'),tr('Unsure','Сомневаюсь'),tr('Nervous','Волнуюсь'),tr('Happy','Радуюсь')],
    [tr('Too many irrelevant results','Много лишнего'),tr('Hard to tell the difference','Не вижу разницы'),tr('Did the payment go through?','Неясно, прошла ли оплата'),tr('Where is the entrance?','Не нахожу вход')],
    [tr('Filter by price','Фильтр по цене'),tr('Side-by-side comparison','Сравнение рядом'),tr('Payment status','Статус платежа'),tr('Photo of the entrance','Фото входа')]
  ]:[
    [tr('We reviewed the mockup together','Обсуждали макет вместе'),tr('We found out about deadlines too late','Поздно узнали о сроках'),tr('Check risks first','Начинать с проверки рисков'),tr('Lena, by Tuesday','Лена, до вторника')],
    [tr('We saw customer feedback','Видели отзывы клиентов'),tr('Too many calls','Слишком много созвонов'),tr('Collect questions in writing','Собирать вопросы письменно'),tr('Mark, on Friday','Марк, в пятницу')]
  ];
  const offset=journey?200:30;
  const nodes=[{id:'map',type:'shape',shape:'frame',x:0,y:0,w:offset+4*242+16,h:135+notes.length*133,
    text:journey?tr('Customer journey','Путь клиента'):tr('Sprint retrospective','Ретроспектива спринта'),fill:'#ffffff',stroke:'#c4bee0',ink:'#282337',fontSize:21,strokeWidth:1,z:0}];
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
  throw Error(tr('Choose a tool.','Выберите инструмент.'));
}
