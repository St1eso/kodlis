export const HOBBY_COURSES = ['cards', 'cubing'];
export const HOBBY_MINUTES = [5, 10, 15];
export const SHOW_LESSONS = ['cards-14', 'cards-16', 'cards-17', 'cards-18', 'cards-19'];
export const RECOGNITION_IDS = ['oll-sune', 'oll-antisune', 'oll-u', 'oll-t', 'oll-l', 'oll-pi', 'oll-h', 'pll-ua', 'pll-ub', 'pll-h', 'pll-z'];
export const PRACTICE_RATINGS = {repeat: 'Нужно повторить', supported: 'Получается с подсказкой', independent: 'Получается самостоятельно'};
export const REHEARSAL_ITEMS = [
  'Проверил подготовку каждого номера и восстановление колоды между ними.',
  'Выполнил каждый выбранный номер уверенно до общего прогона.',
  'Произнёс вступление, инструкции зрителю, переходы и финал вслух.',
  'Прошёл весь план с колодой в руках, включая подготовку между номерами.',
  'Отрепетировал спокойную остановку, если условие фокуса нарушилось.'
];
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const keyOK = k => typeof k === 'string' && /^[a-z0-9][a-z0-9:_-]{0,119}$/.test(k) && !['constructor','prototype','__proto__'].includes(k);
const drillOK = id => typeof id === 'string' && /^(?:cards|cube)-drill-(?:0[1-9]|1[0-2])$/.test(id);
const stamp = v => Number.isSafeInteger(v) && v >= 0 && v <= 8640000000000000 ? v : 0;
const clipped = (v, n) => typeof v === 'string' ? v.slice(0,n) : '';
const records = (v, limit) => Object.entries(plain(v) ? v : {}).slice(-limit);
const validCourseForDrill = (course, id) => course === (id.startsWith('cards-') ? 'cards' : 'cubing');

export function newHobbyWorkshopState() {
  return {
    settings: {course:'cards',minutes:10,at:0},
    marks:{}, notes:{}, sessions:{}, recognition:{}, attempts:{}, rehearsal:{},
    show:{intro:'',outro:'',items:[
      {id:'show-opening',lessonId:'cards-14',preparation:'',transition:''},
      {id:'show-find',lessonId:'cards-16',preparation:'',transition:''},
      {id:'show-prediction',lessonId:'cards-18',preparation:'',transition:''}
    ],at:0}
  };
}

export function sanitizeHobbyWorkshop(raw) {
  const s = newHobbyWorkshopState();
  if (!plain(raw)) return s;
  if (plain(raw.settings)) s.settings = {course:HOBBY_COURSES.includes(raw.settings.course)?raw.settings.course:'cards',minutes:HOBBY_MINUTES.includes(raw.settings.minutes)?raw.settings.minutes:10,at:stamp(raw.settings.at)};
  for (const [k,v] of records(raw.marks,400)) if (/^(?:cards|cube)-drill-(?:0[1-9]|1[0-2]):[0-7]$/.test(k) && plain(v) && typeof v.done==='boolean') s.marks[k]={done:v.done,at:stamp(v.at)};
  for (const [k,v] of records(raw.notes,30)) if (drillOK(k) && plain(v) && typeof v.value==='string') s.notes[k]={value:clipped(v.value,2000),at:stamp(v.at)};
  for (const [k,v] of records(raw.sessions,500)) if (keyOK(k) && plain(v) && drillOK(v.drillId) && validCourseForDrill(v.course,v.drillId) && Number.isInteger(v.seconds) && v.seconds>=0 && v.seconds<=86400) {
    s.sessions[k]={course:v.course,drillId:v.drillId,seconds:v.seconds,rating:Object.hasOwn(PRACTICE_RATINGS,v.rating)?v.rating:'repeat',note:clipped(v.note,2000),criteria:Array.isArray(v.criteria)?[...new Set(v.criteria.filter(n=>Number.isInteger(n)&&n>=0&&n<8))].sort().slice(0,8):[],createdAt:stamp(v.createdAt),at:stamp(v.at),deleted:v.deleted===true};
  }
  for (const [k,v] of records(raw.recognition,20)) if (RECOGNITION_IDS.includes(k) && plain(v) && ['new','review','known'].includes(v.status)) s.recognition[k]={status:v.status,at:stamp(v.at)};
  for (const [k,v] of records(raw.attempts,1000)) if (keyOK(k) && plain(v) && RECOGNITION_IDS.includes(v.caseId) && typeof v.correct==='boolean') s.attempts[k]={caseId:v.caseId,correct:v.correct,createdAt:stamp(v.createdAt),at:stamp(v.at)};
  if (plain(raw.show) && Array.isArray(raw.show.items)) {
    const seen = new Set(), lessons = new Set(), items=[];
    for (const v of raw.show.items.slice(0,20)) if (plain(v) && keyOK(v.id) && !seen.has(v.id) && SHOW_LESSONS.includes(v.lessonId) && !lessons.has(v.lessonId)) {
      seen.add(v.id);lessons.add(v.lessonId);items.push({id:v.id,lessonId:v.lessonId,preparation:clipped(v.preparation,1200),transition:clipped(v.transition,1200)});
      if(items.length===5)break;
    }
    s.show={intro:clipped(raw.show.intro,2000),outro:clipped(raw.show.outro,2000),items,at:stamp(raw.show.at)};
  }
  for (const [k,v] of records(raw.rehearsal,10)) if (/^[0-4]$/.test(k) && plain(v) && typeof v.done==='boolean') s.rehearsal[k]={done:v.done,planAt:stamp(v.planAt),at:stamp(v.at)};
  return s;
}

export function mergeHobbyWorkshop(current, incoming) {
  const a=sanitizeHobbyWorkshop(current), b=sanitizeHobbyWorkshop(incoming);
  if(b.settings.at>a.settings.at)a.settings=b.settings;
  if(b.show.at>a.show.at)a.show=b.show;
  for(const field of ['marks','notes','sessions','recognition','attempts','rehearsal']) for(const [k,v] of Object.entries(b[field])) if(!a[field][k] || v.at>a[field][k].at)a[field][k]=v;
  for(const [field,limit] of [['sessions',500],['attempts',1000]]) a[field]=Object.fromEntries(Object.entries(a[field]).sort((a,b)=>a[1].createdAt-b[1].createdAt||a[0].localeCompare(b[0])).slice(-limit));
  return a;
}

export function activePracticeSessions(s,course) {
  return Object.entries(s.sessions).filter(([,v])=>!v.deleted&&(!course||v.course===course)).map(([id,v])=>({id,...v})).sort((a,b)=>b.createdAt-a.createdAt||a.id.localeCompare(b.id));
}
export function uniqueHobbyId(prefix,records,at=Date.now(),random=Math.random) {
  const base=prefix+'-'+stamp(at).toString(36)+'-'+Math.floor(Math.max(0,Math.min(.999999999,random()))*0x100000000).toString(36);
  let id=base,n=0;while(Object.hasOwn(records,id))id=base+'-'+(++n);return id;
}
export function recordPractice(s,record,at=Date.now(),random=Math.random) {
  const id=uniqueHobbyId('practice',s.sessions,at,random);
  const clean=sanitizeHobbyWorkshop({sessions:{[id]:{...record,createdAt:stamp(at),at:stamp(at),deleted:false}}}).sessions[id];
  if(!clean)return null;
  s.sessions[id]=clean;
  const ordered=Object.entries(s.sessions).sort((a,b)=>a[1].createdAt-b[1].createdAt);
  for(const [key] of ordered.slice(0,Math.max(0,ordered.length-500)))delete s.sessions[key];
  return id;
}
export function recordRecognition(s,caseId,correct,at=Date.now(),random=Math.random) {
  if(!RECOGNITION_IDS.includes(caseId)||typeof correct!=='boolean')return null;
  const id=uniqueHobbyId('recognition',s.attempts,at,random);
  s.attempts[id]={caseId,correct,createdAt:stamp(at),at:stamp(at)};
  const ordered=Object.entries(s.attempts).sort((a,b)=>a[1].createdAt-b[1].createdAt);
  for(const [key] of ordered.slice(0,Math.max(0,ordered.length-1000)))delete s.attempts[key];
  return id;
}
export function moveShowItem(show,id,delta,at=Date.now()) {
  if(![-1,1].includes(delta))return false;
  const from=show.items.findIndex(x=>x.id===id),to=from+delta;
  if(from<0||to<0||to>=show.items.length)return false;
  [show.items[from],show.items[to]]=[show.items[to],show.items[from]];show.at=stamp(at);return true;
}
export function rehearsalComplete(s,index) {return s.rehearsal[index]?.done===true&&s.rehearsal[index]?.planAt===s.show.at;}
