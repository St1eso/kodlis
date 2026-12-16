import {icon} from './icons.js';
import {newProgramState,weekProgress} from './program-state.js';
import {programMarkdown} from './program-ui.js?v=6';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const inline=value=>esc(value).replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
const unique=values=>[...new Set(values)];
const list=values=>'<ul class="rm-list">'+values.map(value=>'<li>'+inline(value)+'</li>').join('')+'</ul>';
const minutes=value=>Number.isFinite(value)?value+' мин':'';
const hours=value=>Number.isInteger(value/60)?value/60+' ч':Math.floor(value/60)+' ч '+value%60+' мин';
const safeURL=value=>{try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};

function context(data,options={}){
 const given=options.state||{},defaults=newProgramState();
 const state={...given,completed:given.completed||{},program:{...defaults,...(given.program||{})}};
 for(const field of ['tasks','checks'])state.program[field]=given.program?.[field]||{};
 const lessons=options.lessons instanceof Map?options.lessons:new Map((options.lessons||[]).map(lesson=>[lesson.id,lesson]));
 const program=options.programData||{weeks:[],phases:[]};
 return {state,lessons,program,weeks:new Map(program.weeks.map(week=>[week.id,week])),sources:new Map((data.sources||[]).map(source=>[source.id,source]))};
}

function progressFor(data,ctx){
 const ids=new Set(data.phases.flatMap(phase=>phase.weekIds));
 const weeks=ctx.program.weeks.filter(week=>ids.has(week.id));
 const weekly=new Map(weeks.map(week=>[week.id,weekProgress(week,ctx.state)]));
 const lessonIds=unique(weeks.flatMap(week=>week.lessonIds));
 const phases=data.phases.map(phase=>{
  const phaseWeeks=phase.weekIds.map(id=>ctx.weeks.get(id)).filter(Boolean);
  const phaseLessons=unique(phaseWeeks.flatMap(week=>week.lessonIds));
  const doneWeeks=phaseWeeks.filter(week=>weekly.get(week.id)?.complete).length;
  return {id:phase.id,weekIds:phaseWeeks.map(week=>week.id),lessonIds:phaseLessons,
   doneWeeks,totalWeeks:phaseWeeks.length,doneLessons:phaseLessons.filter(id=>ctx.state.completed[id]).length,totalLessons:phaseLessons.length,
   complete:phaseWeeks.length>0&&doneWeeks===phaseWeeks.length,percent:phaseWeeks.length?Math.round(doneWeeks/phaseWeeks.length*100):0};
 });
 const next=weeks.find(week=>!weekly.get(week.id).complete)||null;
 const doneWeeks=weeks.filter(week=>weekly.get(week.id).complete).length;
 return {doneWeeks,totalWeeks:weeks.length,doneLessons:lessonIds.filter(id=>ctx.state.completed[id]).length,totalLessons:lessonIds.length,
  percent:weeks.length?Math.round(doneWeeks/weeks.length*100):0,complete:weeks.length>0&&doneWeeks===weeks.length,
  nextWeekId:next?.id||null,nextWeekNumber:next?.number||null,
  activePhaseId:phases.find(phase=>phase.weekIds.includes(next?.id))?.id||phases.at(-1)?.id||null,phases};
}

/** Read-only projection of existing lesson completions and the weekly checklist. */
export function roadmapProgress(data,options={}){
 return progressFor(data,context(data,options));
}

function weekRange(weekIds,ctx){
 const numbers=weekIds.map(id=>ctx.weeks.get(id)?.number).filter(Number.isInteger);
 if(!numbers.length)return '';
 return numbers.length===1?'Неделя '+numbers[0]:'Недели '+numbers[0]+'–'+numbers.at(-1);
}

function weekLink(id,ctx,label){
 const week=ctx.weeks.get(id);
 return week?'<a class="rm-week-link" href="#week/'+esc(id)+'">'+icon('calendar','sm')+esc(label||'Неделя '+week.number)+'</a>':'';
}

function weekLinks(ids,ctx){
 return '<div class="rm-week-links">'+ids.map(id=>weekLink(id,ctx)).join('')+'</div>';
}

function lessonLinks(ids,ctx){
 return '<div class="rm-lesson-links">'+unique(ids).map(id=>{
  const lesson=ctx.lessons.get(id);
  if(!lesson)return '';
  const done=!!ctx.state.completed[id],cyber=lesson.track==='cyber'||id.startsWith('cy-');
  return '<button type="button" class="rm-lesson'+(done?' is-done':'')+'" data-action="lesson" data-id="'+esc(id)+'" aria-label="'+esc((done?'Повторить завершённый урок: ':'Открыть урок: ')+lesson.title)+'">'+
   '<span class="rm-lesson-icon">'+icon(done?'check':cyber?'shield':'code','sm')+'</span><span><strong>'+esc(lesson.title)+'</strong><small>'+esc(id)+' · '+(cyber?'Безопасность':'Python')+' · '+esc(minutes(lesson.minutes))+(done?' · Пройдено':'')+'</small></span>'+icon('play','sm')+'</button>';
 }).join('')+'</div>';
}

function sourceLinks(ids,ctx){
 return '<div class="rm-source-links">'+ids.map(id=>{
  const source=ctx.sources.get(id);
  if(!source)return '';
  const url=safeURL(source.url);
  return url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+icon('book','sm')+esc(source.title)+icon('external','sm')+'</a>':'<span>'+esc(source.title)+'</span>';
 }).join('')+'</div>';
}

function budgetText(budget){
 return 'Python '+hours(budget.pythonMinutes)+' · системы и безопасность '+hours(budget.cyberMinutes)+' · проверка и объяснение '+hours(budget.reviewMinutes)+'.';
}

function slotsHTML(slots){
 return '<ol class="rm-slots">'+slots.map(slot=>'<li><span class="rm-time">'+esc(minutes(slot.minutes))+'</span><div><h4>'+esc(slot.title)+'</h4><p>'+inline(slot.body)+'</p></div></li>').join('')+'</ol>';
}

function rhythmHTML(data,ctx){
 const rhythm=data.rhythm,exam=rhythm.exam;
 return '<section class="rm-section" aria-labelledby="rm-rhythm-title"><div class="rm-section-heading"><div><span class="eyebrow">ОДНА УЧЕБНАЯ НЕДЕЛЯ</span><h2 id="rm-rhythm-title">'+esc(rhythm.title)+'</h2></div><button type="button" class="btn secondary" data-action="program-settings">'+icon('settings','sm')+'Мой темп</button></div><p class="rm-caption">'+inline(rhythm.note)+'</p>'+
  '<div class="rm-rhythm-grid"><article class="rm-card"><div class="rm-card-heading"><h3>Основная часть · '+esc(hours(rhythm.coreMinutes))+'</h3><span class="rm-badge">'+esc(minutes(rhythm.coreMinutes))+'</span></div>'+slotsHTML(rhythm.coreSlots)+'<div class="rm-optional"><h4>'+esc(rhythm.optional.title)+'</h4><p>'+inline(rhythm.optional.body)+'</p></div></article>'+
  '<article class="rm-card rm-exam'+(ctx.state.program.weeklyHours===4?' is-current':'')+'"><div class="rm-card-heading"><h3>'+esc(exam.title)+'</h3><span class="rm-badge">'+exam.minimumMinutes+'–'+exam.maximumMinutes+' мин</span></div>'+slotsHTML(exam.slots)+'<p class="rm-emphasis">Ещё '+exam.optionalMinutes+' минут при наличии времени — на продолжение той же задачи.</p><p>'+inline(exam.body)+'</p></article></div>'+
  '<p class="rm-caption rm-total">За 78 учебных недель: <strong>468 основных часов</strong> и до <strong>156 дополнительных</strong>. Чтение, практика, повторение и подготовка портфолио уже входят в эти часы.</p></section>';
}

function firstWeekHTML(entry,ctx,open){
 const week=ctx.weeks.get(entry.weekId);
 if(!week)return '';
 return '<details class="rm-card rm-first-week"'+(open?' open':'')+'><summary><span class="rm-summary-copy"><span class="eyebrow">НЕДЕЛЯ '+week.number+'</span><strong>'+esc(week.title)+'</strong></span>'+icon('chevron','sm')+'</summary><div class="rm-disclosure-body"><p>'+inline(entry.intro)+'</p><p class="rm-emphasis">'+inline(entry.sessionHint)+'</p>'+list(entry.notes)+
  '<h4>Уроки этой недели</h4>'+lessonLinks(week.lessonIds,ctx)+
  '<h4>Те же задания, что в программе</h4><ol class="rm-first-tasks">'+week.tasks.map(task=>'<li><div class="rm-card-heading"><h5>'+esc(task.title)+'</h5><span class="rm-badge">'+esc(minutes(task.minutes))+'</span></div><ol>'+task.instructions.map(item=>'<li>'+inline(item)+'</li>').join('')+'</ol><p><strong>Сохранить:</strong> '+inline(task.deliverable)+'</p>'+list(task.acceptance)+'</li>').join('')+'</ol>'+
  '<div class="rm-gate"><h4>Результат недели</h4>'+list(week.checkpoint.criteria)+'</div><p><strong>Дополнительно · '+esc(hours(week.extension.minutes))+':</strong> '+esc(week.extension.title)+'. Полная инструкция — в неделе.</p>'+
  '<a class="btn" href="#week/'+esc(week.id)+'">Открыть задания недели '+week.number+'</a></div></details>';
}

function stepHTML(step,ctx){
 const done=step.lessonIds.filter(id=>ctx.state.completed[id]).length;
 return '<li class="rm-step"><div class="rm-step-heading"><span class="rm-badge">'+esc(weekRange(step.weekIds,ctx))+'</span><h4>'+esc(step.title)+'</h4></div><div class="rm-two-lanes"><div><h5>'+icon('code','sm')+'Python</h5><p>'+inline(step.python)+'</p></div><div><h5>'+icon('shield','sm')+'Кибербезопасность</h5><p>'+inline(step.cyber)+'</p></div></div>'+
  '<div class="rm-shared-work"><h5>Одна общая работа</h5><p>'+inline(step.practice)+'</p></div><h5>Что показать перед следующим шагом</h5>'+list(step.checks)+weekLinks(step.weekIds,ctx)+
  '<details class="rm-step-lessons"><summary>'+icon('book','sm')+'Уроки этого отрезка <span>'+done+' / '+step.lessonIds.length+' пройдено</span>'+icon('chevron','sm')+'</summary>'+lessonLinks(step.lessonIds,ctx)+'</details></li>';
}

function weekIndexHTML(phase,ctx){
 return '<details class="rm-week-index"><summary>'+icon('calendar','sm')+'Все недели этапа и их результаты'+icon('chevron','sm')+'</summary><div class="rm-week-index-list">'+phase.weekIds.map(id=>{
  const week=ctx.weeks.get(id);
  if(!week)return '';
  const progress=weekProgress(week,ctx.state);
  return '<article class="rm-week-index-item"><a href="#week/'+esc(id)+'"><span class="rm-week-number">'+(progress.complete?icon('check','sm'):week.number)+'</span><span><strong>'+esc(week.title)+'</strong><small>'+progress.doneLessons+'/'+week.lessonIds.length+' уроков · '+progress.doneTasks+'/'+week.tasks.length+' задач · '+progress.doneCriteria+'/'+week.checkpoint.criteria.length+' критериев</small></span>'+icon('play','sm')+'</a><p>'+inline(week.summary)+'</p>'+list(week.checkpoint.criteria)+'</article>';
 }).join('')+'</div></details>';
}

function phaseHTML(phase,index,progress,ctx){
 const status=progress.phases.find(item=>item.id===phase.id),current=phase.id===progress.activePhaseId,source=ctx.program.phases.find(item=>item.id===phase.phaseId);
 const first=phase.weekIds.find(id=>{const week=ctx.weeks.get(id);return week&&!weekProgress(week,ctx.state).complete;})||phase.weekIds[0];
 const months=source?.months||[];
 const gate=source?.gate;
 return '<details class="rm-card rm-phase'+(current?' is-current':'')+(status.complete?' is-complete':'')+'" data-roadmap-phase="'+esc(phase.id)+'"'+(current?' open':'')+'><summary><span class="rm-phase-number">'+String(index+1).padStart(2,'0')+'</span><span class="rm-summary-copy"><span class="eyebrow">'+esc(weekRange(phase.weekIds,ctx))+(months.length?' · МЕСЯЦЫ '+months[0]+'–'+months.at(-1):'')+'</span><strong>'+esc(phase.title)+'</strong><span class="rm-phase-count">'+status.doneWeeks+'/'+status.totalWeeks+' недель по чек-листу · '+status.doneLessons+'/'+status.totalLessons+' связанных уроков'+(status.complete?' · Все недели отмечены':current?' · Текущий этап':'')+'</span></span>'+icon('chevron','sm')+'</summary>'+
  '<div class="rm-disclosure-body"><p>'+inline(phase.intro)+'</p><div class="rm-parallel"><h4>Как совмещать направления</h4><p>'+inline(phase.parallel)+'</p></div><div class="rm-budget"><strong>Ориентир внутри 6 часов:</strong><p>'+esc(budgetText(phase.budget))+'</p><p>Это оценочное распределение для этапа. На конкретной неделе следуй её заданиям и указанным минутам. Дополнительные '+esc(hours(phase.budget.optionalMinutes))+' — по желанию.</p></div>'+
  '<ol class="rm-steps">'+phase.steps.map(step=>stepHTML(step,ctx)).join('')+'</ol>'+
  (gate?'<section class="rm-gate"><span class="eyebrow">РУБЕЖ ИСХОДНОЙ ПРОГРАММЫ</span><h4>'+esc(gate.title)+'</h4><p>Проверь результат самостоятельно и сохрани доказательства в заданиях недели '+ctx.weeks.get(phase.weekIds.at(-1)).number+'. Отдельных отметок для карты нет.</p>'+list(gate.criteria)+'<h5>Что сохранить</h5>'+list(gate.deliverables)+'<a class="rm-week-link" href="#week/'+esc(phase.weekIds.at(-1))+'">'+icon('target','sm')+'Открыть неделю рубежа</a></section>':'')+
  '<h4 class="rm-source-heading">Первичные материалы для этапа</h4>'+sourceLinks(phase.sourceIds,ctx)+weekIndexHTML(phase,ctx)+
  '<a class="btn secondary rm-phase-action" href="#week/'+esc(first)+'">'+(status.complete?'Повторить':'Открыть')+' неделю '+ctx.weeks.get(first)?.number+'</a></div></details>';
}

function labGateHTML(gate,ctx){
 return '<details class="rm-card rm-lab-gate"><summary><span class="rm-summary-copy"><span class="eyebrow">'+esc(weekRange(gate.targetWeekIds,ctx))+'</span><strong>'+esc(gate.title)+'</strong></span>'+icon('chevron','sm')+'</summary><div class="rm-disclosure-body"><h4>До самостоятельной практики</h4>'+list(gate.checks)+'<h4>Где собрать необходимую основу</h4>'+weekLinks(gate.preparationWeekIds,ctx)+lessonLinks(gate.lessonIds,ctx)+'<h4>Как начать саму лабораторную</h4><p>'+inline(gate.next)+'</p><div class="rm-return"><h4>Если пока трудно</h4><p>'+inline(gate.ifNotReady)+'</p></div><a class="btn secondary" href="#week/'+esc(gate.targetWeekIds[0])+'">К началу блока: неделя '+ctx.weeks.get(gate.targetWeekIds[0])?.number+'</a></div></details>';
}

/** No independent tracking: all controls reuse the existing application actions. */
export function renderRoadmap(data,options={}){
 const ctx=context(data,options);
 if(!data?.phases?.length||!ctx.program.weeks.length)return '<section class="rm-page rm-card"><h1>Дорожная карта</h1><p>Для карты нужна загруженная недельная программа.</p><a class="btn" href="#program">Открыть программу</a></section>';
 const progress=progressFor(data,ctx),next=ctx.weeks.get(progress.nextWeekId),current=data.phases.find(phase=>phase.id===progress.activePhaseId);
 const primaryLink=next?'#week/'+next.id:'#readiness',primaryText=next?'Открыть неделю '+next.number:'Перейти к готовности к стажировке';
 return '<div class="rm-page"><nav class="rm-top-links" aria-label="Разделы учебной программы"><a href="#program">'+icon('path','sm')+'Программа</a><a href="#learn">'+icon('book','sm')+'Все уроки</a><a href="#readiness">'+icon('target','sm')+'Готовность к стажировке</a></nav>'+
  '<header class="page-heading"><div><div class="eyebrow">'+esc(data.audience)+'</div><h1>'+esc(data.title)+'</h1><p>'+inline(data.subtitle)+'</p></div></header>'+
  '<section class="rm-hero"><div><span class="rm-badge">18 месяцев · 78 недель · 6–8 ч в неделю</span><h2>Одна программа.<br>Два связанных направления.</h2><p>'+inline(data.intro)+'</p><p>'+inline(data.scheduleNote)+'</p><div class="rm-actions"><a class="btn" href="'+esc(primaryLink)+'">'+icon('play','sm')+esc(primaryText)+'</a><button type="button" class="btn secondary" data-action="roadmap-download">'+icon('download','sm')+'Вся дорожная карта .md</button></div></div>'+
  '<aside class="rm-now" aria-label="Прогресс по существующей программе"><span class="eyebrow">'+(progress.complete?'ВСЕ НЕДЕЛИ ОТМЕЧЕНЫ':'ТВОЙ ТЕКУЩИЙ ЭТАП')+'</span><h3>'+esc(current?.title||'Начало маршрута')+'</h3><dl class="rm-progress-stats"><div><dt>Недель по чек-листу</dt><dd>'+progress.doneWeeks+'<span> / '+progress.totalWeeks+'</span></dd></div><div><dt>Уникальных уроков пройдено</dt><dd>'+progress.doneLessons+'<span> / '+progress.totalLessons+'</span></dd></div></dl><div class="rm-progress-track" role="progressbar" aria-label="Завершённые недели" aria-valuenow="'+progress.doneWeeks+'" aria-valuemin="0" aria-valuemax="'+progress.totalWeeks+'"><span style="width:'+progress.percent+'%"></span></div><p>'+inline(data.progressNote)+'</p></aside></section>'+
  '<section class="rm-calendar-note"><h3>Как понимать срок и цель</h3><p>'+inline(data.calendarNote)+'</p></section>'+
  '<section class="rm-section" aria-labelledby="rm-how-title"><div class="rm-section-heading"><h2 id="rm-how-title">Как пользоваться картой</h2></div><div class="rm-how-grid">'+data.howTo.map((item,index)=>'<article class="rm-card"><span class="rm-small-number">'+(index+1)+'</span><h3>'+esc(item.title)+'</h3><p>'+inline(item.body)+'</p></article>').join('')+'</div></section>'+
  '<section class="rm-section" aria-labelledby="rm-order-title"><div class="rm-section-heading"><div><span class="eyebrow">ПОСЛЕДОВАТЕЛЬНОСТЬ ПЕРВОГО ОСВОЕНИЯ</span><h2 id="rm-order-title">В каком порядке учить Python</h2></div></div><p class="rm-caption">Это указатель тем в тех же 78 неделях. Уроки и задачи открываются по ссылкам; подробное сочетание с безопасностью раскрыто в шести этапах ниже.</p><ol class="rm-sequence">'+data.pythonSequence.map((item,index)=>'<li><div class="rm-sequence-head"><span class="rm-small-number">'+(index+1)+'</span><span class="rm-badge">'+esc(weekRange(item.weekIds,ctx))+'</span></div><h3>'+esc(item.title)+'</h3><p>'+inline(item.body)+'</p>'+weekLink(item.weekIds[0],ctx,'К началу: неделя '+ctx.weeks.get(item.weekIds[0])?.number)+'<details class="rm-sequence-lessons"><summary>Опорные уроки'+icon('chevron','sm')+'</summary>'+lessonLinks(item.lessonIds,ctx)+'</details></li>').join('')+'</ol></section>'+
  rhythmHTML(data,ctx)+
  '<section class="rm-section" aria-labelledby="rm-first-title"><div class="rm-section-heading"><div><span class="eyebrow">КОНКРЕТНЫЙ СТАРТ</span><h2 id="rm-first-title">Первые две недели</h2></div></div><p class="rm-caption">Пример показывает, как выполнять задания основной программы. Время и содержание берутся из тех же недель; это уже учтённая часть маршрута.</p><div class="rm-first-weeks">'+data.firstWeeks.map(entry=>firstWeekHTML(entry,ctx,entry.weekId===progress.nextWeekId)).join('')+'</div></section>'+
  '<section class="rm-section" aria-labelledby="rm-phases-title"><div class="rm-section-heading"><div><span class="eyebrow">78 НЕДЕЛЬ ОТ ПЕРВОГО КОДА ДО ЗАЩИТЫ</span><h2 id="rm-phases-title">Шесть этапов общей подготовки</h2></div></div><p class="rm-caption">Все этапы доступны. Раскрой нужный, прочитай порядок работы и перейди к уроку или неделе. Повторяющийся урок использует уже сохранённое завершение.</p><div class="rm-phases">'+data.phases.map((phase,index)=>phaseHTML(phase,index,progress,ctx)).join('')+'</div></section>'+
  '<section class="rm-section" aria-labelledby="rm-labs-title"><div class="rm-section-heading"><div><span class="eyebrow">КОГДА ПЕРЕХОДИТЬ К САМОСТОЯТЕЛЬНОЙ ПРАКТИКЕ</span><h2 id="rm-labs-title">Что нужно перед лабораторной</h2></div></div><p class="rm-caption">Это проверка понимания и среды. Доступ к материалам остаётся открытым, а ссылки помогают вернуться к нужной основе.</p><div class="rm-lab-gates">'+data.labGates.map(gate=>labGateHTML(gate,ctx)).join('')+'</div></section>'+
  '<section class="rm-section" aria-labelledby="rm-rules-title"><div class="rm-section-heading"><h2 id="rm-rules-title">Как сохранять общий фокус</h2></div><div class="rm-rules-grid">'+data.learningRules.map(rule=>'<article class="rm-card"><h3>'+esc(rule.title)+'</h3><p>'+inline(rule.body)+'</p></article>').join('')+'</div></section>'+
  '<section class="rm-card rm-finish"><div><span class="eyebrow">ПРОВЕРКА ПО РАБОТАМ</span><h2>Что сможешь показать к откликам</h2><p>Код с тестами, сетевой или системный разбор, отчёт с доказательствами и объяснение собственных решений. Сопоставь их с требованиями выбранной стажировки.</p></div><a class="btn" href="#readiness">'+icon('target','sm')+'Открыть критерии готовности</a></section>'+
  '<details class="rm-card rm-sources"><summary>'+icon('book','sm')+'Источники и как их читать'+icon('chevron','sm')+'</summary><div class="rm-disclosure-body"><p>'+inline(data.sourceNote)+'</p><div class="rm-source-list">'+data.sources.map(source=>'<article>'+sourceLinks([source.id],ctx)+'<p>'+inline(source.use)+'</p></article>').join('')+'</div></div></details></div>';
}

function markdownBase(value){
 const url=safeURL(value);
 if(!url)return '';
 const base=new URL(url);base.hash='';
 return base.href;
}
const mdLabel=value=>String(value??'').replace(/\\/g,'\\\\').replace(/[\[\]]/g,'\\$&').replace(/\n/g,' ');
const mdList=values=>values.map(value=>'- '+value).join('\n')+'\n\n';

/** Full map plus the single source of truth for all 78 weekly instructions. */
export function roadmapMarkdown(data,options={}){
 const ctx=context(data,options),progress=progressFor(data,ctx),base=markdownBase(options.baseURL);
 const route=path=>base+'#'+path;
 const mdWeek=id=>{const week=ctx.weeks.get(id);return week?'[Неделя '+week.number+' — '+mdLabel(week.title)+']('+route('week/'+id)+')':'';};
 const mdWeeks=ids=>ids.map(mdWeek).filter(Boolean).join(' · ');
 const mdLessons=ids=>unique(ids).map(id=>{const lesson=ctx.lessons.get(id);return '- ['+(ctx.state.completed[id]?'x':' ')+'] ['+mdLabel(lesson?.title||id)+']('+route('lesson/'+id)+') — '+id;}).join('\n')+'\n\n';
 const mdSources=ids=>ids.map(id=>{const source=ctx.sources.get(id);if(!source)return '';const url=safeURL(source.url);return '- '+(url?'['+mdLabel(source.title)+']('+url+')':source.title);}).filter(Boolean).join('\n')+'\n\n';
 let out='# КодЛис — '+data.title+'\n\n'+data.audience+'\n\n'+data.subtitle+'\n\n'+data.intro+'\n\n'+data.scheduleNote+'\n\n'+data.calendarNote+'\n\n'+data.progressNote+'\n\n';
 out+='## Текущие отметки\n\nНедель по чек-листу: '+progress.doneWeeks+'/'+progress.totalWeeks+'. Уникальных уроков: '+progress.doneLessons+'/'+progress.totalLessons+'.\n\n';
 out+=(progress.nextWeekId?'Следующая незавершённая работа: '+mdWeek(progress.nextWeekId):'Все недели отмечены. Проверь самостоятельность и готовность по работам.')+'\n\n';
 out+='[Программа]('+route('program')+') · [Все уроки]('+route('learn')+') · [Готовность к стажировке]('+route('readiness')+')\n\n';
 if(!base)out+='Ссылки #week/... и #lesson/... — маршруты КодЛиса. Их можно открыть на сайте курса.\n\n';
 out+='## Как пользоваться картой\n\n';
 for(const item of data.howTo)out+='### '+item.title+'\n\n'+item.body+'\n\n';
 out+='## В каком порядке учить Python\n\nУказатель тем той же недельной программы. Повторяющиеся уроки используют уже сохранённое завершение.\n\n';
 for(const [index,item] of data.pythonSequence.entries())out+='### '+(index+1)+'. '+item.title+' · '+weekRange(item.weekIds,ctx)+'\n\n'+item.body+'\n\n'+mdWeeks([item.weekIds[0],item.weekIds.at(-1)].filter((value,i,array)=>array.indexOf(value)===i))+'\n\n'+mdLessons(item.lessonIds);
 const rhythm=data.rhythm;
 out+='## '+rhythm.title+'\n\n'+rhythm.note+'\n\n### Основная часть · '+rhythm.coreMinutes+' минут\n\n';
 for(const slot of rhythm.coreSlots)out+='- **'+slot.title+' · '+slot.minutes+' мин.** '+slot.body+'\n';
 out+='\n### '+rhythm.optional.title+' · '+rhythm.optional.minutes+' минут\n\n'+rhythm.optional.body+'\n\n### '+rhythm.exam.title+'\n\n';
 for(const slot of rhythm.exam.slots)out+='- **'+slot.title+' · '+slot.minutes+' мин.** '+slot.body+'\n';
 out+='\nБаза экзаменационного режима: '+rhythm.exam.minimumMinutes+' минут; ещё '+rhythm.exam.optionalMinutes+' минут при наличии времени, всего до '+rhythm.exam.maximumMinutes+'.\n\n'+rhythm.exam.body+'\n\n78 × 6 = 468 основных часов; 78 × 2 = 156 дополнительных часов. Вся практика, чтение, повторение и портфолио входят в эти часы.\n\n';
 out+='## Первые две недели\n\n';
 for(const entry of data.firstWeeks){
  out+='### '+mdWeek(entry.weekId)+'\n\n'+entry.intro+'\n\n'+entry.sessionHint+'\n\n'+mdList(entry.notes);
  const week=ctx.weeks.get(entry.weekId);
  if(week)out+='Уроки:\n\n'+mdLessons(week.lessonIds)+'Результат недели:\n\n'+mdList(week.checkpoint.criteria);
 }
 out+='## Шесть этапов общей подготовки\n\nВсе этапы доступны. Распределение времени ниже — ориентир внутри тех же 360 минут недели.\n\n';
 for(const [index,phase] of data.phases.entries()){
  const source=ctx.program.phases.find(item=>item.id===phase.phaseId),status=progress.phases.find(item=>item.id===phase.id);
  out+='### Этап '+(index+1)+'. '+phase.title+'\n\n'+weekRange(phase.weekIds,ctx)+' · месяцы '+(source?.months||[]).join(', ')+'\n\n'+phase.intro+'\n\n**Как совмещать направления.** '+phase.parallel+'\n\n**Оценочное распределение 6 часов.** '+budgetText(phase.budget)+' Дополнительно '+hours(phase.budget.optionalMinutes)+' по желанию. На конкретной неделе следуй её заданиям и указанным минутам.\n\nОтмечено: '+status.doneWeeks+'/'+status.totalWeeks+' недель, '+status.doneLessons+'/'+status.totalLessons+' связанных уроков.\n\n';
  for(const step of phase.steps){
   out+='#### '+step.title+' · '+weekRange(step.weekIds,ctx)+'\n\n**Python.** '+step.python+'\n\n**Кибербезопасность.** '+step.cyber+'\n\n**Одна общая работа.** '+step.practice+'\n\nЧто показать перед следующим шагом:\n\n'+mdList(step.checks)+mdWeeks(step.weekIds)+'\n\nУроки этого отрезка:\n\n'+mdLessons(step.lessonIds);
  }
  if(source?.gate)out+='#### Рубеж: '+source.gate.title+'\n\n'+mdList(source.gate.criteria)+'Что сохранить:\n\n'+mdList(source.gate.deliverables)+'Задания рубежа: '+mdWeek(phase.weekIds.at(-1))+'\n\n';
  out+='Первичные материалы:\n\n'+mdSources(phase.sourceIds);
 }
 out+='## Что нужно перед лабораторной\n\nПроверка понимания и среды; все материалы остаются открытыми.\n\n';
 for(const gate of data.labGates)out+='### '+gate.title+' · '+weekRange(gate.targetWeekIds,ctx)+'\n\nДо самостоятельной практики:\n\n'+mdList(gate.checks)+'Где собрать необходимую основу:\n\n'+mdWeeks(gate.preparationWeekIds)+'\n\n'+mdLessons(gate.lessonIds)+'**Как начать.** '+gate.next+'\n\n**Если пока трудно.** '+gate.ifNotReady+'\n\nНачало блока: '+mdWeek(gate.targetWeekIds[0])+'\n\n';
 out+='## Как сохранять общий фокус\n\n';
 for(const rule of data.learningRules)out+='### '+rule.title+'\n\n'+rule.body+'\n\n';
 out+='## Источники и как их читать\n\n'+data.sourceNote+'\n\n';
 for(const source of data.sources)out+=mdSources([source.id])+source.use+'\n\n';
 out+='## Указатель всех 78 недель\n\n';
 for(const week of ctx.program.weeks)out+='- '+mdWeek(week.id)+(weekProgress(week,ctx.state).complete?' — отмечена завершённой':'')+'\n';
 out+='\n## Полные задания исходной программы\n\nНиже — те же материалы 78 недель, включая теорию, задания, время, проверки и дополнительные 2 часа. Они подставлены из общей программы, поэтому отдельного конкурирующего расписания здесь нет.\n\n';
 out+=programMarkdown(ctx.program).replace(/^(#{1,4}) /gm,'#$1 ');
 return out;
}
