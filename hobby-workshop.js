import {icon} from './icons.js';
import {solvedCube,applyMoves,inverseMoves,cubeNetHTML} from './cube-model.js';
import {newHobbyWorkshopState,HOBBY_MINUTES,SHOW_LESSONS,PRACTICE_RATINGS,REHEARSAL_ITEMS,activePracticeSessions,uniqueHobbyId,recordPractice,recordRecognition,moveShowItem,rehearsalComplete} from './hobby-workshop-state.js?v=5';

export const HOBBY_WORKSHOP_ROUTES=['hobby-workshop','hobby-drill','card-show','cube-recognition'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=at=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(at));
const nextAt=previous=>Math.min(8640000000000000,Math.max(Date.now(),(previous||0)+1));
const duration=s=>s>=60?Math.floor(s/60)+' мин '+s%60+' сек':s+' сек';
const clockText=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
const heading=(title,desc,eyebrow='МАСТЕРСКАЯ УВЛЕЧЕНИЙ')=>`<div class="page-heading ex-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p>${esc(desc)}</p></div></div>`;
const back=(text,route)=>`<a class="ex-back" href="#${esc(route)}"><span aria-hidden="true">←</span>${esc(text)}</a>`;
const list=(items,ordered=false)=>`<${ordered?'ol':'ul'}>${items.map(s=>`<li>${esc(s)}</li>`).join('')}</${ordered?'ol':'ul'}>`;
const preparation={
 'cards-14':'Выбери только уверенные движения. Если следующий номер требует порядка карт, подготовь его после настоящей тасовки.',
 'cards-16':'Запомни ключевую карту. После возвращения выбора сохрани нужное соседство; настоящую тасовку не добавляй.',
 'cards-17':'Отсчитай ровно 21 карту. Три полных круга раздачи, названный столбец каждый раз в середину; финальная карта — одиннадцатая.',
 'cards-18':'Запиши предсказание для верхней карты. Второй переворачиваемый пакет больше первого; не тасуй после подготовки.',
 'cards-19':'Четыре туза наверху. Стопка с тузами обрабатывается последней; прежде чем повторять номер, подготовь колоду заново.'
};

export function recognitionCases(course) {
 return [['cube-17','oll'],['cube-19','pll']].flatMap(([lessonId,group])=>{
  const lesson=course.lessons.find(l=>l.id===lessonId);
  return (lesson?.algorithms||[]).map(a=>({id:group+'-'+a.name.toLowerCase(),group,lessonId,...a,facelets:applyMoves(solvedCube(),inverseMoves(a.notation))}));
 });
}
export function recognitionNetHTML(facelets) {
 // Change the drawing palette only: U stays the U face, D stays D.
 return cubeNetHTML(facelets).replace(/#f7f8fb|#ffd15a/g,c=>c==='#f7f8fb'?'#ffd15a':'#f7f8fb');
}

export function createHobbyWorkshop(api) {
 let data=null,loading=null,error='',lastRoute='',lastId='',saveTimer=null,tickTimer=null;
 let selectedCategory='all',showAllMinutes=false,recognitionGroup='oll',recognitionMode='all',currentCase=null,answer=null,revealed=false;
 let deletedSession=null,practiceRating='repeat';
 const stopwatches=new Map(),now=()=>typeof api.now==='function'?api.now():performance.now();
 const state=()=>{const s=api.getState();s.extras??={};s.extras.workshops??=newHobbyWorkshopState();return s.extras.workshops;};
 const workshop=id=>data?.workshops.find(w=>w.id===id);
 const findDrill=id=>{for(const w of data?.workshops||[]){const d=w.drills.find(d=>d.id===id);if(d)return {w,d};}return null;};
 const lesson=id=>data?.lessons.find(l=>l.id===id);
 const timer=id=>{if(!stopwatches.has(id))stopwatches.set(id,{elapsed:0,started:0,running:false});return stopwatches.get(id);};
 const elapsed=id=>{const t=timer(id);return Math.max(0,Math.min(86400,Math.floor((t.elapsed+(t.running?now()-t.started:0))/1000)));};
 const pauseTimer=id=>{const t=stopwatches.get(id);if(t?.running){t.elapsed+=Math.max(0,now()-t.started);t.running=false;}};
 const saveSoon=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>{saveTimer=null;api.persist();},250);};
 const refresh=()=>api.render();
 const links=ids=>ids.map(id=>`<a href="#hobby-lesson/${esc(id)}">${esc(lesson(id)?.title||id)}</a>`).join('');
 const nav=course=>`<nav class="hw-nav" aria-label="Мастерские"><a href="#hobby-workshop/cards" ${course==='cards'?'aria-current="page"':''}>Карты</a><a href="#hobby-workshop/cubing" ${course==='cubing'?'aria-current="page"':''}>Спидкубинг</a></nav>`;
 const toolLinks=course=>course==='cards'?`<a class="btn secondary" href="#card-show">${icon('layers','sm')}Конструктор мини-шоу</a><a class="btn secondary" href="#card-buy">Колоды по бюджету</a>`:`<a class="btn secondary" href="#cube-recognition">${icon('box','sm')}Карточки OLL / PLL</a><a class="btn secondary" href="#cube-trainer">Интерактивная модель</a>`;
 const filteredDrills=w=>w.drills.filter(d=>(showAllMinutes||d.minutes===state().settings.minutes)&&(selectedCategory==='all'||d.category===selectedCategory));
 function drillCard(d) {
  const count=activePracticeSessions(state()).filter(s=>s.drillId===d.id).length;
  return `<a class="hw-drill-card" href="#hobby-drill/${esc(d.id)}"><div class="hw-card-meta"><span>${esc(d.category)}</span><b>${d.minutes} мин</b></div><h3>${esc(d.title)}</h3><p>${esc(d.goal)}</p><div class="hw-card-foot"><span>${esc(d.level)}</span><span>${count?count+' записей':'Начать практику'} <span aria-hidden="true">→</span></span></div></a>`;
 }
 function journal(course,drillId) {
  const rows=activePracticeSessions(state(),course).filter(r=>!drillId||r.drillId===drillId);
  return `<section class="ex-panel hw-journal"><div class="hw-section-head"><h2>Журнал практики</h2><button class="text-btn" data-action="hw-journal-export" data-id="${esc(course)}">${icon('download','sm')}Скачать журнал</button></div><p class="ex-caption">${rows.length} записей${drillId?' по этому упражнению':''}. Оценка — твоя самопроверка; баллы и прогресс основного курса не меняются.</p>${deletedSession?'<button class="text-btn" data-action="hw-journal-undo">Вернуть последнюю удалённую запись</button>':''}${rows.length?`<div class="hw-journal-list">${rows.slice(0,20).map(r=>`<article class="hw-log"><div class="hw-log-top"><a href="#hobby-drill/${esc(r.drillId)}">${esc(findDrill(r.drillId)?.d.title||r.drillId)}</a><button class="text-btn" data-action="hw-journal-delete" data-id="${esc(r.id)}" aria-label="Удалить запись от ${esc(date(r.createdAt))}">${icon('close','sm')}</button></div><p class="hw-log-meta">${esc(date(r.createdAt))} · ${r.seconds?duration(r.seconds):'без замера'} · ${esc(PRACTICE_RATINGS[r.rating])}</p><p class="hw-log-meta">Отмечено критериев: ${r.criteria.length} из ${findDrill(r.drillId)?.d.criteria.length||0}</p>${r.note?`<p class="hw-user-text">${esc(r.note)}</p>`:''}</article>`).join('')}</div>${rows.length>20?'<p class="ex-caption">Здесь последние 20 записей. В выгрузку входят все сохранённые занятия.</p>':''}`:'<p class="hw-empty">После упражнения запиши результат: что получилось и что попробуешь в следующий раз.</p>'}</section>`;
 }
 function workshopPage(id) {
  const w=workshop(id)||workshop(state().settings.course)||workshop('cards'),s=state();
  const entries=activePracticeSessions(s,w.id),timed=entries.reduce((sum,r)=>sum+r.seconds,0),categories=[...new Set(w.drills.map(d=>d.category))],drills=filteredDrills(w);
  return nav(w.id)+back('К программе курса','hobby-course/'+w.id)+heading(w.title,w.intro)+`<section class="hw-practice-hero ${w.id}"><div><span class="ex-kicker">ОДИН НАВЫК ЗА ЗАНЯТИЕ</span><h2>Выбери время. Возьми предмет в руки.</h2><p>Открой урок, выполни короткий опыт и сохрани свой результат. Карточка подбирается по времени и теме.</p><div class="hw-time-choices" role="group" aria-label="Длительность тренировки">${HOBBY_MINUTES.map(m=>`<button data-action="hw-minutes" data-minutes="${m}" aria-pressed="${s.settings.minutes===m}">${m}<span>минут</span></button>`).join('')}</div><div class="hw-actions"><button class="btn" data-action="hw-random" data-id="${w.id}" ${drills.length?'':'disabled'}>${icon('play','sm')}Случайная тренировка</button>${toolLinks(w.id)}</div></div><div class="hw-hero-stats"><b>${entries.length}</b><span>занятий в журнале</span><b>${Math.floor(timed/60)}</b><span>минут с таймером</span></div></section><div class="hw-filterbar"><label>Тема<select data-hw-category>${['all',...categories].map(c=>`<option value="${esc(c)}" ${selectedCategory===c?'selected':''}>${c==='all'?'Все темы':esc(c)}</option>`).join('')}</select></label><label class="hw-inline-check"><input type="checkbox" data-hw-all-minutes ${showAllMinutes?'checked':''}>Показать любую длительность</label><span>${drills.length} из ${w.drills.length} упражнений</span></div><div class="hw-drill-grid">${drills.map(drillCard).join('')}</div>${!drills.length?'<div class="ex-empty">На это время и тему карточек нет. Выбери другую тему или покажи любую длительность.</div>':''}${journal(w.id)}<p class="ex-caption">Теория, карточки и записи доступны без учётной записи. После первой загрузки материалы работают офлайн; видео из связанных уроков требуют подключения. Сохраняй резервную копию прогресса в профиле для переноса на другое устройство.</p>`;
 }
 function drillPage(found) {
  const {w,d}=found,s=state(),t=timer(d.id);
  return back(w.title,'hobby-workshop/'+w.id)+heading(d.title,d.goal,'КОРОТКАЯ ПРАКТИКА · '+d.minutes+' МИНУТ')+`<div class="hw-drill-layout"><article class="hw-column"><section class="ex-panel"><div class="hw-card-meta"><span>${esc(d.category)}</span><span>${esc(d.level)}</span></div><h2>План занятия</h2>${list(d.steps,true)}<div class="hw-tip"><strong>Подсказка</strong><p>${esc(d.tip)}</p></div></section><section class="ex-panel"><h2>Сверь технику с уроком</h2><div class="hw-lesson-links">${links(d.lessonIds)}</div><p class="ex-caption">В уроках — полная теория, видео и разбор ошибок. Для карточки тренировки видео запускать не обязательно.</p>${(d.id==='cards-drill-12'||d.id==='cube-drill-07'||d.id==='cube-drill-08')?`<div class="hw-actions">${toolLinks(w.id)}</div>`:''}</section>${journal(w.id,d.id)}</article><aside class="hw-column"><section class="ex-panel hw-session"><span class="ex-kicker">ТАЙМЕР ЗАНЯТИЯ</span><div class="hw-clock" id="hw-clock" role="timer" aria-label="Прошло времени">${clockText(elapsed(d.id))}</div><p class="hw-clock-target" id="hw-clock-status">${elapsed(d.id)>=d.minutes*60?'Плановое время прошло. Можно записать результат.':'Ориентир — '+d.minutes+' минут; темп выбираешь ты.'}</p><div class="hw-actions"><button class="btn" data-action="hw-timer-toggle" data-id="${d.id}">${t.running?'Пауза':elapsed(d.id)?'Продолжить':'Начать'}</button><button class="text-btn" data-action="hw-timer-reset" data-id="${d.id}">Сбросить время</button></div><p class="ex-caption">Таймер ставится на паузу при переходе из упражнения. До записи занятия его время хранится только в этой открытой вкладке.</p></section><form class="ex-panel hw-log-form" id="hw-session-form" data-drill-id="${d.id}"><h2>Моя самопроверка</h2><div class="hw-checklist">${d.criteria.map((c,i)=>`<label class="hw-check"><input type="checkbox" data-hw-mark="${d.id}:${i}" ${s.marks[d.id+':'+i]?.done?'checked':''}><span>${esc(c)}</span></label>`).join('')}</div><label>Как получилось<select name="rating" data-hw-rating>${Object.entries(PRACTICE_RATINGS).map(([v,t])=>`<option value="${v}" ${practiceRating===v?'selected':''}>${esc(t)}</option>`).join('')}</select></label><label>Что получилось и что повторить<textarea data-hw-note="${d.id}" name="note" rows="4" maxlength="2000" placeholder="Например: 7 из 10 чистых повторов. В следующий раз уменьшу пакет.">${esc(s.notes[d.id]?.value||'')}</textarea></label><p class="ex-caption">Заметка сохраняется во время ввода. В журнал попадут выбранные критерии, самооценка и фактически измеренное время. Без таймера запись будет «без замера».</p><button class="btn" type="submit">${icon('check','sm')}Записать тренировку</button></form></aside></div>`;
 }
 function showChecklist() {return REHEARSAL_ITEMS.map((t,i)=>`<label class="hw-check"><input type="checkbox" data-hw-rehearsal="${i}" ${rehearsalComplete(state(),i)?'checked':''}><span>${esc(t)}</span></label>`).join('');}
 function showPage() {
  const s=state(),plan=s.show,available=SHOW_LESSONS.filter(id=>!plan.items.some(x=>x.lessonId===id));
  return back('Мастерская карт','hobby-workshop/cards')+heading('Конструктор мини-шоу','Собери 3–5 освоенных номеров: четыре фокуса и короткая связка карт. Проверь подготовку между ними и отрепетируй цельный показ.','РЕЖИССЁРСКИЙ БЛОКНОТ')+`<div class="hw-show-layout"><div class="hw-column"><section class="ex-panel"><label>Вступление<textarea rows="3" maxlength="2000" data-hw-show-field="intro" placeholder="Коротко представь опыт и пригласи желающего участвовать.">${esc(plan.intro)}</textarea></label><p class="ex-caption">Расскажи, что предстоит увидеть. Инструкция зрителю должна сохранять условия выбранного метода.</p></section><div class="hw-show-items">${plan.items.map((item,index)=>`<article class="ex-panel hw-show-item"><div class="hw-show-item-title"><span class="hw-number">${index+1}</span><div><h2>${esc(lesson(item.lessonId)?.title||item.lessonId)}</h2><a href="#hobby-lesson/${item.lessonId}">Открыть технику</a></div></div><p class="hw-prep-hint">${esc(preparation[item.lessonId])}</p><label>Моя подготовка и реквизит<textarea rows="2" maxlength="1200" data-hw-show-item="${esc(item.id)}" data-field="preparation" placeholder="Что проверить перед началом этого номера?">${esc(item.preparation)}</textarea></label><label>${index===plan.items.length-1?'Переход к финалу':'Переход к следующему номеру'}<textarea rows="2" maxlength="1200" data-hw-show-item="${esc(item.id)}" data-field="transition" placeholder="Фраза, действие и восстановление нужного порядка карт.">${esc(item.transition)}</textarea></label><div class="hw-show-order"><button class="text-btn" data-action="hw-show-up" data-id="${esc(item.id)}" ${index===0?'disabled':''} aria-label="Переместить номер ${index+1} выше">↑ Выше</button><button class="text-btn" data-action="hw-show-down" data-id="${esc(item.id)}" ${index===plan.items.length-1?'disabled':''} aria-label="Переместить номер ${index+1} ниже">↓ Ниже</button><button class="text-btn" data-action="hw-show-remove" data-id="${esc(item.id)}">Убрать</button></div></article>`).join('')}</div>${available.length?`<form class="ex-panel hw-add-show" id="hw-add-show"><label>Добавить знакомый номер<select name="lessonId">${available.map(id=>`<option value="${id}">${esc(lesson(id)?.title||id)}</option>`).join('')}</select></label><button class="btn secondary" type="submit">Добавить номер</button></form>`:''}<section class="ex-panel"><label>Финал и благодарность<textarea rows="3" maxlength="2000" data-hw-show-field="outro" placeholder="Заверши показ и поблагодари за участие. Какой один вопрос задашь после?">${esc(plan.outro)}</textarea></label></section></div><aside class="hw-column"><section class="ex-panel"><span class="ex-kicker">МОЙ ПЛАН</span><h2>${plan.items.length} из 5 номеров</h2><p>Для готового плана нужно от 3 до 5 разных номеров. Короткая связка из cards-14 может открыть или завершить выступление.</p><button class="btn" data-action="hw-show-export" ${plan.items.length<3?'disabled':''}>${icon('download','sm')}Скачать план .md</button><p class="ex-caption">План сохраняется на устройстве и включается в общий экспорт прогресса.</p></section><section class="ex-panel"><h2>Генеральная репетиция</h2><p class="ex-caption">После изменения плана отметь проверки заново: новый порядок может потребовать другой подготовки.</p><div class="hw-checklist" id="hw-show-checklist">${showChecklist()}</div></section><section class="ex-panel hw-tip"><h3>Секрет хорошего перехода</h3><p>Настоящая тасовка может уничтожить подготовку следующего фокуса. Пройди цепочку с колодой в руках, заранее предусмотрев отдельное восстановление нужного порядка.</p><div class="hw-lesson-links">${links(['cards-20','cards-21','cards-22'])}</div></section></aside></div>`;
 }
 function casesForGroup() {const candidates=data.cases.filter(c=>c.group===recognitionGroup);return recognitionMode==='review'?candidates.filter(c=>state().recognition[c.id]?.status!=='known'):candidates;}
 function chooseCase() {
  const candidates=casesForGroup(),different=candidates.filter(c=>c.id!==currentCase?.id),pool=different.length?different:candidates;
  currentCase=pool.length?pool[Math.floor(Math.random()*pool.length)]:null;answer=null;revealed=false;
 }
 function recognitionPage() {
  if(currentCase&&(!casesForGroup().some(c=>c.id===currentCase.id)))currentCase=null;
  if(!currentCase)chooseCase();
  const s=state(),groupCases=data.cases.filter(c=>c.group===recognitionGroup),attempts=Object.values(s.attempts).filter(a=>a.caseId.startsWith(recognitionGroup+'-')),known=groupCases.filter(c=>s.recognition[c.id]?.status==='known').length;
  const c=currentCase,status=c?s.recognition[c.id]?.status||'new':'new';
  return back('Мастерская спидкубинга','hobby-workshop/cubing')+heading('Узнай случай до первого хода','Смотри на реальное состояние кубика, называй рисунок и только потом открывай алгоритм. Формулы взяты из твоего курса.','КАРТОЧКИ OLL / PLL')+`<div class="hw-recognition-controls"><div class="hw-nav" role="group" aria-label="Набор карточек"><button data-action="hw-recognition-group" data-value="oll" aria-pressed="${recognitionGroup==='oll'}">7 случаев OLL</button><button data-action="hw-recognition-group" data-value="pll" aria-pressed="${recognitionGroup==='pll'}">4 случая PLL</button></div><label>Показывать<select data-hw-recognition-mode><option value="all" ${recognitionMode==='all'?'selected':''}>Все случаи</option><option value="review" ${recognitionMode==='review'?'selected':''}>Новые и «Повторить»</option></select></label></div><div class="hw-recognition-stats"><span>Самооценка «Знаю»: <b>${known} / ${groupCases.length}</b></span><span>Ответы: <b>${attempts.filter(a=>a.correct).length} / ${attempts.length}</b></span></div>${!c?`<section class="ex-panel ex-empty"><h2>В этом наборе всё отмечено «Знаю»</h2><p>Можно повторить весь набор или вернуться к практике руками. Отметка отражает самооценку.</p><button class="btn" data-action="hw-recognition-all">Повторить все</button></section>`:`<div class="hw-recognition-layout"><section class="ex-panel hw-recognition-card"><span class="ex-kicker">${recognitionGroup.toUpperCase()} · ${recognitionGroup==='oll'?'ОРИЕНТАЦИЯ УГЛОВ':'ПЕРЕСТАНОВКА РЁБЕР'}</span><div class="hw-cube-net">${recognitionNetHTML(c.facelets)}</div><p class="hw-orientation"><strong>U — жёлтый верх, D — белый низ. F — зелёный перед, R — красная правая, L — оранжевая левая, B — синяя задняя.</strong> Смотри на каждую грань снаружи. Крупная буква — положение грани; буква внутри наклейки — её цветовая грань.</p><p class="ex-caption">${recognitionGroup==='oll'?'Жёлтый крест и первые два слоя готовы. Сравни все четыре направления жёлтых углов; боковая перестановка цветов для OLL не важна.':'Жёлтый верх готов, углы совпадают с центрами. Сравни боковой цвет каждого верхнего ребра с центром его нужной стороны.'}</p><details class="hw-text-diagram"><summary>Текстовое описание рисунка</summary><p>${esc(c.setup)}</p></details></section><section class="ex-panel hw-answer-panel"><h2>Как называется случай?</h2><div class="hw-case-options">${groupCases.map(option=>`<button data-action="hw-recognition-answer" data-id="${option.id}" ${revealed?'disabled':''} class="${revealed&&option.id===c.id?'correct':answer===option.id?'incorrect':''}">${esc(option.name)}</button>`).join('')}</div>${answer!==null?`<p class="hw-answer-feedback ${answer===c.id?'correct':'incorrect'}" role="status">${answer===c.id?'Верно. Теперь сверь хват и последовательность.':'Это '+esc(c.name)+'. Сравни направления наклеек с условием ниже.'}</p>`:''}${!revealed?'<button class="btn secondary" data-action="hw-recognition-reveal">Показать алгоритм</button>':`<div class="hw-algorithm"><h3>${esc(c.name)}</h3><p>${esc(c.setup)}</p><code>${esc(c.notation)}</code><p>${esc(c.purpose)}</p><details><summary>Создать этот случай на собранном 3×3</summary><p>Сохрани жёлтый U и зелёный F. Выполни обратную формулу:</p><code>${esc(inverseMoves(c.notation))}</code><p>Прямая запись выше восстановит состояние. Рисунок карточки построен тем же способом.</p></details><a href="#hobby-lesson/${c.lessonId}">Полный урок и видео</a></div><div class="hw-self-rating" role="group" aria-label="Самооценка случая"><button class="btn secondary" data-action="hw-recognition-status" data-value="review" aria-pressed="${status==='review'}">Повторить</button><button class="btn secondary" data-action="hw-recognition-status" data-value="known" aria-pressed="${status==='known'}">Знаю</button></div><p class="ex-caption">Это ручная самооценка. Она не доказывает скорость или правильность исполнения на настоящем кубике.</p>`}<button class="btn hw-next-case" data-action="hw-recognition-next">Следующая карточка <span aria-hidden="true">→</span></button></section></div>`}`;
 }
 function showMarkdown() {
  const plan=state().show;
  let out='# КодЛис — мой план мини-шоу\n\n## Вступление\n\n'+(plan.intro||'Пока не заполнено.')+'\n\n';
  for(const [index,item] of plan.items.entries())out+='## '+(index+1)+'. '+(lesson(item.lessonId)?.title||item.lessonId)+'\n\nУрок: '+item.lessonId+'\n\n### Условие метода\n\n'+preparation[item.lessonId]+'\n\n### Моя подготовка\n\n'+(item.preparation||'Пока не заполнено.')+'\n\n### Переход\n\n'+(item.transition||'Пока не заполнено.')+'\n\n';
  out+='## Финал\n\n'+(plan.outro||'Пока не заполнено.')+'\n\n## Репетиционные проверки\n\n'+REHEARSAL_ITEMS.map((text,i)=>'- ['+(rehearsalComplete(state(),i)?'x':' ')+'] '+text).join('\n')+'\n\nСамооценка сохранена для этой версии плана.\n';return out;
 }
 function journalMarkdown(course) {
  let out='# КодЛис — журнал '+(course==='cards'?'карточной практики':'спидкубинга')+'\n\n';
  for(const r of activePracticeSessions(state(),course)){const d=findDrill(r.drillId)?.d;out+='## '+(d?.title||r.drillId)+'\n\n'+new Date(r.createdAt).toISOString()+' · '+(r.seconds?duration(r.seconds):'Время не измерялось')+'\n\nСамооценка: '+PRACTICE_RATINGS[r.rating]+'\n\n'+(d?.criteria||[]).map((text,i)=>'- ['+(r.criteria.includes(i)?'x':' ')+'] '+text).join('\n')+'\n\n'+(r.note||'Заметка не добавлена.')+'\n\n';}return out;
 }
 async function load() {
  if(data)return data;if(loading)return loading;error='';
  loading=Promise.all(['hobby-workshops','course-cards','course-cubing'].map(async name=>{const response=await fetch(new URL('./data/'+name+'.json'+(name==='course-cards'?'?v=6':''),import.meta.url));if(!response.ok)throw new Error('Не удалось загрузить мастерскую. Проверь подключение и повтори.');return response.json();})).then(([materials,cards,cubing])=>{
   if(!Array.isArray(materials.workshops)||!Array.isArray(cards.lessons)||!Array.isArray(cubing.lessons))throw new Error('Материалы мастерской загрузились не полностью.');
   data={...materials,lessons:[...cards.lessons,...cubing.lessons],cases:recognitionCases(cubing)};state();return data;
  }).catch(e=>{error=e.message;loading=null;throw e;});return loading;
 }
 function render(route,id) {
  if(lastRoute==='hobby-drill'&&(route!==lastRoute||id!==lastId))pauseTimer(lastId);
  if(route==='hobby-workshop'&&id!==lastId)selectedCategory='all';
  if(route==='hobby-drill'&&id!==lastId)practiceRating='repeat';
  lastRoute=route;lastId=id;
  if(!data){if(!loading&&!error)load().then(refresh).catch(refresh);return `<section class="ex-panel ex-empty"><h1>${error?'Мастерская пока не загрузилась':'Открываем мастерскую…'}</h1><p>${esc(error||'Подготавливаем тренировочные карточки, журнал и инструменты.')}</p>${error?'<button class="btn" data-action="hw-load-retry">Повторить загрузку</button>':''}</section>`;}
  if(route==='hobby-workshop')return workshopPage(id);
  if(route==='hobby-drill'){const found=findDrill(id);if(found)return drillPage(found);}
  if(route==='card-show')return showPage();if(route==='cube-recognition')return recognitionPage();
  return back('Доп. обучение','extra-learning')+'<section class="ex-panel"><h1>Упражнение не найдено</h1><p>Выбери карточку в мастерской своего курса.</p></section>';
 }
 function click(target,event) {
  const action=target?.dataset?.action,id=target?.dataset?.id;if(!action?.startsWith('hw-'))return false;
  if(action==='hw-load-retry'){error='';load().then(refresh).catch(refresh);refresh();return true;}if(!data)return true;
  const s=state();
  if(action==='hw-minutes'){const minutes=Number(target.dataset.minutes);if(HOBBY_MINUTES.includes(minutes)){s.settings={...s.settings,minutes,at:nextAt(s.settings.at)};showAllMinutes=false;api.persist();refresh();}}
  else if(action==='hw-random'){const w=workshop(id);if(w){const pool=filteredDrills(w);if(pool.length)api.navigate('hobby-drill/'+pool[Math.floor(Math.random()*pool.length)].id);}}
  else if(action==='hw-timer-toggle'){if(id===lastId&&lastRoute==='hobby-drill'){const t=timer(id);if(t.running)pauseTimer(id);else{t.running=true;t.started=now();}refresh();}}
  else if(action==='hw-timer-reset'){if(id===lastId){pauseTimer(id);stopwatches.set(id,{elapsed:0,started:0,running:false});refresh();}}
  else if(action==='hw-journal-delete'){const row=s.sessions[id];if(row){row.deleted=true;row.at=nextAt(row.at);deletedSession=id;api.persist();refresh();}}
  else if(action==='hw-journal-undo'){const row=s.sessions[deletedSession];if(row){row.deleted=false;row.at=nextAt(row.at);api.persist();}deletedSession=null;refresh();}
  else if(action==='hw-journal-export'){flush();if(workshop(id))api.download('kodlis-'+id+'-practice.md',journalMarkdown(id),'text/markdown;charset=utf-8');}
  else if(action==='hw-show-up'||action==='hw-show-down'){if(moveShowItem(s.show,id,action==='hw-show-up'?-1:1,nextAt(s.show.at))){api.persist();refresh();}}
  else if(action==='hw-show-remove'){if(s.show.items.some(x=>x.id===id)){s.show.items=s.show.items.filter(x=>x.id!==id);s.show.at=nextAt(s.show.at);api.persist();refresh();}}
  else if(action==='hw-show-export'){if(s.show.items.length<3){api.toast('Добавь хотя бы три разных номера.');return true;}flush();api.download('kodlis-my-card-show.md',showMarkdown(),'text/markdown;charset=utf-8');}
  else if(action==='hw-recognition-group'){if(['oll','pll'].includes(target.dataset.value)){recognitionGroup=target.dataset.value;chooseCase();refresh();}}
  else if(action==='hw-recognition-next'){chooseCase();refresh();}
  else if(action==='hw-recognition-all'){recognitionMode='all';chooseCase();refresh();}
  else if(action==='hw-recognition-reveal'){revealed=true;refresh();}
  else if(action==='hw-recognition-answer'){if(currentCase&&!revealed&&data.cases.some(c=>c.id===id&&c.group===recognitionGroup)){answer=id;revealed=true;recordRecognition(s,currentCase.id,id===currentCase.id);api.persist();refresh();}}
  else if(action==='hw-recognition-status'){if(currentCase&&revealed&&['known','review'].includes(target.dataset.value)){s.recognition[currentCase.id]={status:target.dataset.value,at:nextAt(s.recognition[currentCase.id]?.at)};api.persist();refresh();}}
  return true;
 }
 function updateRehearsal(){const el=typeof document!=='undefined'?document.querySelector('#hw-show-checklist'):null;if(el)el.innerHTML=showChecklist();}
 function input(event) {
  const el=event.target,d=el?.dataset||{},s=state();
  if(d.hwNote&&findDrill(d.hwNote)){s.notes[d.hwNote]={value:String(el.value).slice(0,2000),at:nextAt(s.notes[d.hwNote]?.at)};saveSoon();return true;}
  if(['intro','outro'].includes(d.hwShowField)){s.show[d.hwShowField]=String(el.value).slice(0,2000);s.show.at=nextAt(s.show.at);saveSoon();updateRehearsal();return true;}
  if(d.hwShowItem&&['preparation','transition'].includes(d.field)){const item=s.show.items.find(x=>x.id===d.hwShowItem);if(item){item[d.field]=String(el.value).slice(0,1200);s.show.at=nextAt(s.show.at);saveSoon();updateRehearsal();}return true;}
  return false;
 }
 function change(event) {
  const el=event.target,d=el?.dataset||{},s=state(),has=name=>Object.hasOwn(d,name);
  if(d.hwMark){const [id,index]=d.hwMark.split(':'),found=findDrill(id);if(found&&found.d.criteria[Number(index)]){s.marks[d.hwMark]={done:!!el.checked,at:nextAt(s.marks[d.hwMark]?.at)};api.persist();}return true;}
  if(has('hwRating')){if(Object.hasOwn(PRACTICE_RATINGS,el.value))practiceRating=el.value;return true;}
  if(has('hwCategory')){selectedCategory=String(el.value);refresh();return true;}
  if(has('hwAllMinutes')){showAllMinutes=!!el.checked;refresh();return true;}
  if(has('hwRecognitionMode')){recognitionMode=el.value==='review'?'review':'all';chooseCase();refresh();return true;}
  if(has('hwRehearsal')&&/^[0-4]$/.test(d.hwRehearsal)){s.rehearsal[d.hwRehearsal]={done:!!el.checked,planAt:s.show.at,at:nextAt(s.rehearsal[d.hwRehearsal]?.at)};api.persist();return true;}
  return false;
 }
 function submit(event) {
  const form=event.target;if(!['hw-session-form','hw-add-show'].includes(form?.id))return false;event.preventDefault();const s=state(),fields=new FormData(form);
  if(form.id==='hw-add-show'){const id=String(fields.get('lessonId'));if(!SHOW_LESSONS.includes(id)||s.show.items.length>=5||s.show.items.some(x=>x.lessonId===id))return true;const at=nextAt(s.show.at);s.show.items.push({id:uniqueHobbyId('show',Object.fromEntries(s.show.items.map(i=>[i.id,true])),at),lessonId:id,preparation:'',transition:''});s.show.at=at;api.persist();refresh();return true;}
  const found=findDrill(form.dataset.drillId);if(!found)return true;const {w,d}=found;pauseTimer(d.id);
  const id=recordPractice(s,{course:w.id,drillId:d.id,seconds:elapsed(d.id),rating:fields.get('rating'),note:String(fields.get('note')??s.notes[d.id]?.value??''),criteria:d.criteria.flatMap((_,i)=>s.marks[d.id+':'+i]?.done?[i]:[])});
  if(id){stopwatches.set(d.id,{elapsed:0,started:0,running:false});s.notes[d.id]={value:'',at:nextAt(s.notes[d.id]?.at)};d.criteria.forEach((_,i)=>{const key=d.id+':'+i;s.marks[key]={done:false,at:nextAt(s.marks[key]?.at)};});practiceRating='repeat';flush();refresh();api.toast('Тренировка записана. Заметка и критерии сохранены в журнале.');}return true;
 }
 function afterRender(route) {
  clearInterval(tickTimer);tickTimer=null;
  if(route!=='hobby-drill'){if(lastRoute==='hobby-drill')pauseTimer(lastId);lastRoute=route;return;}
  if(!timer(lastId).running||typeof document==='undefined')return;
  tickTimer=setInterval(()=>{const found=findDrill(lastId);if(!found)return;const seconds=elapsed(lastId),el=document.querySelector('#hw-clock'),status=document.querySelector('#hw-clock-status');if(el)el.textContent=clockText(seconds);if(status&&seconds>=found.d.minutes*60)status.textContent='Плановое время прошло. Можно записать результат.';},250);
 }
 function flush(){clearTimeout(saveTimer);saveTimer=null;api.persist();}
 return {load,render,click,input,change,submit,afterRender,flush,getData:()=>data,showMarkdown,journalMarkdown};
}
