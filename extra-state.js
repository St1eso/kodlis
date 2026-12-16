import {newHobbyWorkshopState,sanitizeHobbyWorkshop,mergeHobbyWorkshop} from './hobby-workshop-state.js?v=5';
export const PUZZLES=['3x3','2x2','4x4','pyraminx','skewb','megaminx','mirror'];
export const TRAINER_PUZZLES=['3x3','2x2','pyraminx'];
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keyOK=k=>typeof k==='string'&&/^[a-z0-9][a-z0-9:_-]{0,149}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
const stamp=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000?v:0;
export function newExtraState(){return {marks:{},notes:{},books:{},answers:{},solves:{},puzzle:'3x3',settingsAt:0,trainerPuzzle:'3x3',trainerAt:0,workshops:newHobbyWorkshopState()};}
export function sanitizeExtra(raw){
 const s=newExtraState();if(!plain(raw))return s;
 s.puzzle=PUZZLES.includes(raw.puzzle)?raw.puzzle:'3x3';s.settingsAt=stamp(raw.settingsAt);
 s.trainerPuzzle=TRAINER_PUZZLES.includes(raw.trainerPuzzle)?raw.trainerPuzzle:'3x3';s.trainerAt=stamp(raw.trainerAt);s.workshops=sanitizeHobbyWorkshop(raw.workshops);
 for(const [k,v]of Object.entries(plain(raw.marks)?raw.marks:{}).slice(0,2000))if(keyOK(k)&&plain(v)&&typeof v.done==='boolean')s.marks[k]={done:v.done,at:stamp(v.at)};
 for(const [k,v]of Object.entries(plain(raw.notes)?raw.notes:{}).slice(0,300))if(keyOK(k)&&plain(v)&&typeof v.value==='string')s.notes[k]={value:v.value.slice(0,6000),at:stamp(v.at)};
 for(const [k,v]of Object.entries(plain(raw.books)?raw.books:{}).slice(0,100))if(keyOK(k)&&plain(v)&&['none','want','reading','read'].includes(v.status))s.books[k]={status:v.status,at:stamp(v.at)};
 for(const [k,v]of Object.entries(plain(raw.answers)?raw.answers:{}).slice(0,600))if(keyOK(k)&&plain(v)&&(v.choice===null||(Number.isInteger(v.choice)&&v.choice>=0&&v.choice<10)))s.answers[k]={choice:v.choice,at:stamp(v.at)};
 for(const [k,v]of Object.entries(plain(raw.solves)?raw.solves:{}).slice(-1000))if(keyOK(k)&&plain(v)&&PUZZLES.includes(v.puzzle)&&Number.isFinite(v.milliseconds)&&v.milliseconds>=10&&v.milliseconds<=86400000)s.solves[k]={puzzle:v.puzzle,milliseconds:Math.round(v.milliseconds),penalty:['none','plus2','dnf'].includes(v.penalty)?v.penalty:'none',scramble:typeof v.scramble==='string'?v.scramble.slice(0,400):'',createdAt:stamp(v.createdAt),at:stamp(v.at),deleted:v.deleted===true};
 return s;
}
export function mergeExtra(current,incoming){
 const a=sanitizeExtra(current),b=sanitizeExtra(incoming);
 if(b.settingsAt>a.settingsAt){a.puzzle=b.puzzle;a.settingsAt=b.settingsAt;}
 if(b.trainerAt>a.trainerAt){a.trainerPuzzle=b.trainerPuzzle;a.trainerAt=b.trainerAt;}
 a.workshops=mergeHobbyWorkshop(a.workshops,b.workshops);
 for(const field of ['marks','notes','books','answers','solves'])for(const [k,v]of Object.entries(b[field]))if(!a[field][k]||v.at>a[field][k].at)a[field][k]=v;
 const ordered=Object.entries(a.solves).sort(([,x],[,y])=>x.createdAt-y.createdAt).slice(-1000);a.solves=Object.fromEntries(ordered);return a;
}
export function setExtraMark(s,key,done,at=Date.now()){if(!keyOK(key))return false;s.marks[key]={done:!!done,at:stamp(at)};return true;}
export function setExtraNote(s,key,value,at=Date.now()){if(!keyOK(key))return false;s.notes[key]={value:String(value).slice(0,6000),at:stamp(at)};return true;}
export function lessonProgress(s,lesson){const criteria=lesson.criteria||[],quiz=lesson.quiz||[];const practical=criteria.filter((_,i)=>s.marks[lesson.id+':'+i]?.done).length;const correct=quiz.filter((q,i)=>s.answers[lesson.id+':'+i]?.choice===q.answer).length;return {practical,criteria:criteria.length,correct,questions:quiz.length,complete:criteria.length>0&&practical===criteria.length&&correct===quiz.length};}
export function solveValue(solve){return solve.penalty==='dnf'?Infinity:solve.milliseconds+(solve.penalty==='plus2'?2000:0);}
export function activeSolves(s,puzzle){return Object.entries(s.solves).filter(([,v])=>!v.deleted&&v.puzzle===puzzle).sort((a,b)=>a[1].createdAt-b[1].createdAt||a[0].localeCompare(b[0])).map(([id,v])=>({id,...v}));}
export function averageOf(solves,n){if(![5,12].includes(n)||solves.length<n)return null;const values=solves.slice(-n).map(solveValue).sort((a,b)=>a-b).slice(1,-1);if(values.some(x=>!Number.isFinite(x)))return Infinity;return values.reduce((a,b)=>a+b,0)/values.length;}
export function formatTime(ms){if(ms===Infinity)return 'DNF';if(ms===null||ms===undefined||!Number.isFinite(ms))return '—';const centiseconds=Math.floor((ms+0.000001)/10),seconds=Math.floor(centiseconds/100),fraction=String(centiseconds%100).padStart(2,'0');return (seconds>=60?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):String(seconds))+'.'+fraction;}
export function parseTime(value){const s=String(value).trim().replace(',','.');if(!/^(?:\d{1,3}:)?\d{1,4}(?:\.\d{1,3})?$/.test(s))return null;const parts=s.split(':');if(parts.length===2&&Number(parts[1])>=60)return null;const ms=Math.round((parts.length===2?Number(parts[0])*60+Number(parts[1]):Number(parts[0]))*1000);return ms>=10&&ms<=86400000?ms:null;}
export function recordSolve(s,{puzzle,milliseconds,penalty='none',scramble=''},at=Date.now(),random=Math.random){if(!PUZZLES.includes(puzzle)||!Number.isFinite(milliseconds)||milliseconds<10||milliseconds>86400000)return null;let id='solve-'+at.toString(36)+'-'+Math.floor(random()*0x100000000).toString(36);let suffix=0;while(s.solves[id])id+='-'+(++suffix);s.solves[id]={puzzle,milliseconds:Math.round(milliseconds),penalty:['none','plus2','dnf'].includes(penalty)?penalty:'none',scramble:String(scramble).slice(0,400),createdAt:at,at,deleted:false};const entries=Object.entries(s.solves).sort(([,a],[,b])=>a.createdAt-b.createdAt);for(const [old]of entries.slice(0,Math.max(0,entries.length-1000)))delete s.solves[old];return id;}
