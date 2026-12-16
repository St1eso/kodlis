import {sanitizeTerminal} from './terminal-engine.js';

const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const validKey=k=>typeof k==='string'&&/^[a-z0-9][a-z0-9:_-]{0,149}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000?v:0;
export function newWorkshopState(){return {os:'ubuntu',settingsAt:0,marks:{},notes:{},bookmarks:{},terminals:{},diagnostics:{}};}
export function sanitizeWorkshop(raw){
 const s=newWorkshopState();if(!plain(raw))return s;
 s.os=['ubuntu','windows','macos'].includes(raw.os)?raw.os:'ubuntu';s.settingsAt=time(raw.settingsAt);
 for(const field of ['marks','bookmarks'])for(const [k,v] of Object.entries(plain(raw[field])?raw[field]:{}).slice(0,2000))if(validKey(k)&&plain(v)&&typeof v.done==='boolean')s[field][k]={done:v.done,at:time(v.at)};
 for(const [k,v] of Object.entries(plain(raw.notes)?raw.notes:{}).slice(0,300))if(validKey(k)&&plain(v)&&typeof v.value==='string')s.notes[k]={value:v.value.slice(0,6000),at:time(v.at)};
 for(const [k,v] of Object.entries(plain(raw.terminals)?raw.terminals:{}).slice(0,24))if(validKey(k)&&plain(v)){
  s.terminals[k]={session:sanitizeTerminal(v.session),at:time(v.at),passedAt:time(v.passedAt),hints:Math.max(0,Math.min(10,Math.floor(Number(v.hints)||0))),solutionSeen:v.solutionSeen===true,output:typeof v.output==='string'?v.output.slice(-18000):'',error:v.error===true};
 }
 for(const [k,v] of Object.entries(plain(raw.diagnostics)?raw.diagnostics:{}).slice(0,80))if(validKey(k)&&plain(v))s.diagnostics[k]={at:time(v.at),step:Math.max(0,Math.min(20,Math.floor(Number(v.step)||0))),answers:Array.isArray(v.answers)?v.answers.slice(0,20).map(x=>Number.isInteger(x)&&x>=0&&x<10?x:null):[],finished:v.finished===true};
 return s;
}
export function mergeWorkshop(current,incoming){
 const a=sanitizeWorkshop(current),b=sanitizeWorkshop(incoming);
 if(b.settingsAt>a.settingsAt){a.os=b.os;a.settingsAt=b.settingsAt;}
 for(const field of ['marks','notes','bookmarks','terminals','diagnostics'])for(const [k,v]of Object.entries(b[field]))if(!a[field][k]||v.at>a[field][k].at)a[field][k]=v;
 return a;
}
export function workshopMark(s,key,done,field='marks',at=Date.now()){if(!['marks','bookmarks'].includes(field)||!validKey(key))return false;s[field][key]={done:!!done,at:time(at)};return true;}
export function workshopNote(s,key,value,at=Date.now()){if(!validKey(key))return false;s.notes[key]={value:String(value).slice(0,6000),at:time(at)};return true;}
export const isMarked=(s,key)=>s.marks[key]?.done===true;
export const criteriaProgress=(s,key,criteria=[])=>{const done=criteria.filter((_,i)=>isMarked(s,`${key}:${i}`)).length;return {done,total:criteria.length,complete:criteria.length>0&&done===criteria.length};};
