import {newExtraState,sanitizeExtra,mergeExtra} from './extra-state.js?v=5';
import {newWorkshopState,sanitizeWorkshop,mergeWorkshop} from './workshop-state.js';
import {newProgramState,sanitizeProgram,mergeProgram} from './program-state.js';
export const STORAGE_KEY = 'kodlis-progress-v1';
export const today = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export function dayOffset(day, n) { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate()+n); return today(d); }
export function newState() { return {version:1,profile:{name:'',goal:15,track:'python',theme:'light'},completed:{},awards:{},sessions:{},reviews:{},drafts:{},lessonSessions:{},sandbox:'print("Привет, мир!")\n\n# Попробуй изменить программу\n',sandboxInput:'',program:newProgramState(),workshop:newWorkshopState(),extras:newExtraState()}; }
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const safeKey = k => typeof k === 'string' && k.length < 140 && !['__proto__','prototype','constructor'].includes(k);
const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00`)) && today(new Date(`${d}T12:00:00`)) === d;
export function sanitizeState(raw) {
  if(!plain(raw) || raw.version !== 1) throw new Error('Этот файл не похож на резервную копию КодЛиса.');
  const s=newState();
  if(plain(raw.profile)) { s.profile.name=String(raw.profile.name||'').slice(0,40); s.profile.goal=[10,15,30].includes(raw.profile.goal)?raw.profile.goal:15; s.profile.track=raw.profile.track==='cyber'?'cyber':'python'; s.profile.theme=raw.profile.theme==='dark'?'dark':'light'; }
  for(const [id,v] of Object.entries(plain(raw.completed)?raw.completed:{}).slice(0,500)) if(/^(py|cy)-\d{2}-\d{2}$/.test(id)&&plain(v)&&validDay(v.day)) s.completed[id]={day:v.day};
  for(const [id,v] of Object.entries(plain(raw.awards)?raw.awards:{}).slice(0,20000)) {
    if(!plain(v)||!validDay(v.day))continue;
    const lessonAward=/^lesson:(py|cy)-\d{2}-\d{2}$/.test(id)&&v.xp===30;
    const reviewMatch=id.match(/^review:(py|cy)-\d{2}-\d{2}:\d+:(\d{4}-\d{2}-\d{2})$/);
    const reviewAward=reviewMatch&&v.xp===5&&validDay(reviewMatch[2])&&reviewMatch[2]===v.day;
    if(lessonAward||reviewAward)s.awards[id]={xp:v.xp,day:v.day};
  }
  for(const [day,v] of Object.entries(plain(raw.sessions)?raw.sessions:{}).slice(0,5000)) if(validDay(day)&&plain(v)) {s.sessions[day]={}; for(const [id,minutes] of Object.entries(v).slice(0,500)) if(safeKey(id)&&typeof minutes==='number'&&Number.isFinite(minutes)&&minutes>0&&minutes<=60) s.sessions[day][id]=minutes;}
  for(const [key,v] of Object.entries(plain(raw.reviews)?raw.reviews:{}).slice(0,1500)) if(/^(py|cy)-\d{2}-\d{2}:\d+$/.test(key)&&plain(v)&&validDay(v.due)) s.reviews[key]={due:v.due,stage:Math.max(0,Math.min(4,Math.floor(Number(v.stage)||0))),misses:Math.max(0,Math.min(10000,Math.floor(Number(v.misses)||0)))};
  for(const [key,v] of Object.entries(plain(raw.drafts)?raw.drafts:{}).slice(0,500)) if(/^(py|cy)-\d{2}-\d{2}$/.test(key)&&typeof v==='string') s.drafts[key]=v.slice(0,30000);
  for(const [key,v] of Object.entries(plain(raw.lessonSessions)?raw.lessonSessions:{}).slice(0,500)) if(/^(py|cy)-\d{2}-\d{2}$/.test(key)&&plain(v)) {s.lessonSessions[key]={step:Math.max(0,Math.min(12,Math.floor(Number(v.step)||0)))};if(typeof v.returnRoute==='string'&&/^(?:learn|program|projects|roadmap|week\/w(?:0[1-9]|[1-6][0-9]|7[0-8]))$/.test(v.returnRoute))s.lessonSessions[key].returnRoute=v.returnRoute;}
  s.program=sanitizeProgram(raw.program);
  s.workshop=sanitizeWorkshop(raw.workshop);
  s.extras=sanitizeExtra(raw.extras);
  if(typeof raw.sandbox==='string') s.sandbox=raw.sandbox.slice(0,30000);
  if(typeof raw.sandboxInput==='string') s.sandboxInput=raw.sandboxInput.slice(0,10000);
  return s;
}
export function readState(storage=globalThis.localStorage) { try {const raw=storage.getItem(STORAGE_KEY); return raw?sanitizeState(JSON.parse(raw)):newState();} catch {return newState();} }
export function saveState(state,storage=globalThis.localStorage) {try {storage.setItem(STORAGE_KEY,JSON.stringify(state));return true;}catch{return false;}}
export function totalXP(s) {return Object.values(s.awards).reduce((a,v)=>a+v.xp,0);}
export function dailyMinutes(s,day=today()) {return Object.values(s.sessions[day]||{}).reduce((a,v)=>a+v,0);}
export function streak(s,day=today()) {let n=0,cursor=dailyMinutes(s,day)>0?day:dayOffset(day,-1);while(dailyMinutes(s,cursor)>0&&n<5000){n++;cursor=dayOffset(cursor,-1);}return n;}
function session(s,key,minutes,day) {s.sessions[day]??={};s.sessions[day][key]=Math.max(s.sessions[day][key]||0,minutes);}
export function completeLesson(s,lesson,day=today()) {
  const fresh=!s.completed[lesson.id];s.completed[lesson.id]??={day};
  s.awards[`lesson:${lesson.id}`]??={xp:30,day};session(s,`lesson:${lesson.id}`,lesson.minutes,day);delete s.lessonSessions[lesson.id];
  lesson.quiz.forEach((q,i)=>{const key=`${lesson.id}:${i}`;s.reviews[key]??={due:dayOffset(day,1),stage:0,misses:0};});return fresh?30:0;
}
export function markMistake(s,key,day=today()) {const old=s.reviews[key]||{stage:0,misses:0};s.reviews[key]={stage:0,misses:old.misses+1,due:day};}
export function reviewAnswer(s,key,correct,day=today()) {
  if(!correct){markMistake(s,key,day);return 0;}
  const old=s.reviews[key]||{stage:0,misses:0};const intervals=[1,3,7,14,30];
  if(!old.due||old.due<=day)s.reviews[key]={due:dayOffset(day,intervals[old.stage]),stage:Math.min(4,old.stage+1),misses:old.misses};
  session(s,`review:${key}`,2,day);const id=`review:${key}:${day}`;if(s.awards[id]) return 0;s.awards[id]={xp:5,day};return 5;
}
export function dueReviews(s,day=today()) {return Object.entries(s.reviews).filter(([,v])=>v.due<=day).sort((a,b)=>a[1].due.localeCompare(b[1].due)).map(([key])=>key);}
export function mergeState(current,incoming) {
  const a=sanitizeState(current),b=sanitizeState(incoming);a.completed={...a.completed,...b.completed};a.awards={...a.awards,...b.awards};
  for(const [d,items] of Object.entries(b.sessions)){a.sessions[d]??={};for(const [k,v]of Object.entries(items)) a.sessions[d][k]=Math.max(a.sessions[d][k]||0,v);}
  for(const [k,v]of Object.entries(b.reviews)) if(!a.reviews[k]||v.misses>a.reviews[k].misses||(v.misses===a.reviews[k].misses&&v.due>a.reviews[k].due)) a.reviews[k]=v;
  a.drafts={...a.drafts,...b.drafts};a.lessonSessions={...a.lessonSessions,...b.lessonSessions};a.program=mergeProgram(a.program,b.program);a.workshop=mergeWorkshop(a.workshop,b.workshop);a.extras=mergeExtra(a.extras,b.extras);return a;
}
