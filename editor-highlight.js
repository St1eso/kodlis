import {highlightCode} from './syntax.js?v=5';

// There is one live Python editor per route. Dispose its observers on replacement.
let active=null;
const textMetrics=['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','wordSpacing','textIndent','textAlign','tabSize','paddingTop','paddingRight','paddingBottom','paddingLeft'];

/** Add colours without replacing the native textarea, its value, selection or keys.
 * Call once from bindEditor(); programmatic changes should dispatch input as usual.
 */
export function attachEditorHighlight(textarea){
 if(!textarea||textarea.tagName!=='TEXTAREA'||!textarea.parentNode)return null;
 if(active?.textarea===textarea){active.update();return active;}
 active?.destroy();
 const document=textarea.ownerDocument,view=document.defaultView||globalThis;
 const requestFrame=view.requestAnimationFrame?.bind(view)||((callback)=>setTimeout(callback,16));
 const cancelFrame=view.cancelAnimationFrame?.bind(view)||clearTimeout;
 const wrapper=document.createElement('div'),layer=document.createElement('pre');
 wrapper.className='code-highlight';wrapper.dataset.language='python';
 layer.className='code-highlight-layer';layer.setAttribute('aria-hidden','true');
 textarea.parentNode.insertBefore(wrapper,textarea);wrapper.append(layer,textarea);
 let frame=0,lastValue=null,composing=false,disposed=false,resizeObserver=null;

 const syncScroll=()=>{layer.scrollTop=textarea.scrollTop;layer.scrollLeft=textarea.scrollLeft;};
 const measure=()=>{
  if(disposed)return;
  const style=view.getComputedStyle(textarea);
  for(const name of textMetrics)layer.style[name]=style[name];
  layer.style.width=`${textarea.clientWidth}px`;layer.style.height=`${textarea.clientHeight}px`;
  syncScroll();
 };
 const render=()=>{
  frame=0;if(disposed)return;
  const value=textarea.value;
  if(value!==lastValue){
   // The sentinel gives a trailing empty line the same height as in the textarea.
   layer.innerHTML=highlightCode(value,'python')+(!value||value.endsWith('\n')?'\u200b':'');
   lastValue=value;
  }
  wrapper.classList.add('is-ready');wrapper.classList.toggle('is-composing',composing);syncScroll();
 };
 const schedule=()=>{if(!disposed&&!frame)frame=requestFrame(render);};
 const startComposition=()=>{composing=true;wrapper.classList.add('is-composing');};
 const endComposition=()=>{composing=false;schedule();};
 const controller={
  textarea,
  update(){if(frame)cancelFrame(frame);measure();render();},
  destroy(){
   if(disposed)return;disposed=true;if(frame)cancelFrame(frame);
   resizeObserver?.disconnect();view.removeEventListener('resize',measure);
   textarea.removeEventListener('input',schedule);textarea.removeEventListener('scroll',syncScroll);
   textarea.removeEventListener('compositionstart',startComposition);textarea.removeEventListener('compositionend',endComposition);
   wrapper.classList.remove('is-ready');
   if(wrapper.parentNode){wrapper.parentNode.insertBefore(textarea,wrapper);wrapper.remove();}
   if(active===controller)active=null;
  }
 };
 textarea.addEventListener('input',schedule);textarea.addEventListener('scroll',syncScroll,{passive:true});
 textarea.addEventListener('compositionstart',startComposition);textarea.addEventListener('compositionend',endComposition);
 view.addEventListener('resize',measure,{passive:true});
 if(view.ResizeObserver){resizeObserver=new view.ResizeObserver(()=>{if(!textarea.isConnected){controller.destroy();return;}measure();});resizeObserver.observe(textarea);}
 active=controller;controller.update();return controller;
}
