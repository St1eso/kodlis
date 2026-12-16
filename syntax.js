/** Small, dependency-free lexical highlighter. It never evaluates source code.
 * Tokenise the original text first, then escape every token at the HTML boundary.
 * This is presentation, not a parser or a substitute for Python's error messages.
 */
const pythonKeywords=new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
const pythonBuiltins=new Set('abs all any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex delattr dict dir divmod enumerate eval exec filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len list locals map max memoryview min next object oct open ord pow print property range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip __import__ Exception ValueError TypeError KeyError IndexError RuntimeError OSError FileNotFoundError ZeroDivisionError StopIteration AssertionError NotImplementedError'.split(' '));
const shellKeywords=new Set('if then else elif fi for while until do done in case esac function select time coproc'.split(' '));
const shellWrappers=new Set(['sudo','env','command','exec','time']);
const sqlKeywords=new Set('SELECT FROM WHERE AND OR NOT AS JOIN INNER LEFT RIGHT FULL OUTER CROSS ON USING GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET DISTINCT ALL UNION INTERSECT EXCEPT INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE VIEW INDEX IF EXISTS PRIMARY KEY FOREIGN REFERENCES UNIQUE CHECK DEFAULT NULL TRUE FALSE IS IN LIKE BETWEEN CASE WHEN THEN ELSE END WITH RECURSIVE ALTER ADD DROP COLUMN CONSTRAINT PRAGMA BEGIN COMMIT ROLLBACK TRANSACTION EXPLAIN REPLACE RETURNING INTEGER REAL TEXT BLOB BOOLEAN VARCHAR'.split(' '));
const sqlBuiltins=new Set('COUNT SUM AVG MIN MAX COALESCE NULLIF LOWER UPPER LENGTH TRIM SUBSTR ROUND CAST DATE DATETIME STRFTIME'.split(' '));
const identifier=/[_\p{ID_Start}][_\p{ID_Continue}]*/uy;
const pythonNumber=/(?:0[xX](?:_?[\da-fA-F])+|0[bB](?:_?[01])+|0[oO](?:_?[0-7])+|(?:(?:\d(?:_?\d)*\.(?:\d(?:_?\d)*)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?|\d(?:_?\d)*(?:[eE][+-]?\d(?:_?\d)*)?)[jJ]?)/y;
const jsonNumber=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const spaces=/[\t \r\n\f]+/y;
const aliases=new Map(Object.entries({py:'python',python3:'python',bash:'shell',sh:'shell',zsh:'shell',console:'shell',terminal:'shell',powershell:'shell',ps1:'shell',jsonc:'json',sqlite:'sql',sqlite3:'sql',text:'plain',txt:'plain',output:'plain'}));

export const escapeCode=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const at=(pattern,source,index)=>{pattern.lastIndex=index;return pattern.exec(source)?.[0]||'';};
const add=(tokens,type,text)=>{if(!text)return;const last=tokens[tokens.length-1];if(last?.type===type)last.text+=text;else tokens.push({type,text});};
const throughLine=(source,index)=>{const end=source.indexOf('\n',index);return end<0?source.length:end;};
const languageName=value=>{const name=String(value||'auto').toLowerCase();return aliases.get(name)||name;};

/** Conservative detection for the mixed snippets used in cybersecurity theory. */
export function detectLanguage(value){
 const source=String(value??'').trim();
 if(!source)return 'python';
 if(/^(?:HTTP\/\d(?:\.\d)?\s+\d{3}\b|(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|CONNECT|TRACE)\s+\S+\s+HTTP\/\d)/.test(source))return 'http';
 if(/^[{[]/.test(source)){try{JSON.parse(source);return 'json';}catch{}}
 const first=source.split(/\r?\n/).find(line=>line.trim()&&!line.trimStart().startsWith('#'))?.trim()||source;
 if(/^[_\p{ID_Start}][_\p{ID_Continue}]*[\t ]+(?:[+*/%-]?=|:=)/u.test(first))return 'python';
 if(/^(?:SELECT\s+[\s\S]*?\bFROM\b|(?:INSERT|REPLACE)\s+INTO\b|UPDATE\s+\S+\s+SET\b|DELETE\s+FROM\b|(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|VIEW)\b|PRAGMA\b|EXPLAIN\b)/i.test(source))return 'sql';
 if(/^#![^\n]*\b(?:ba|z|da|k)?sh\b/.test(source)||/^(?:\$\s+)?(?:sudo|pwd|ls|cd|mkdir|rmdir|touch|cat|head|tail|less|more|cp|mv|rm|find|rg|grep|sed|awk|sort|uniq|wc|cut|chmod|chown|ps|top|htop|echo|printf|read|export|source|apt|apt-get|brew|winget|git|curl(?:\.exe)?|wget|jq|sqlite3|python[\d.]*|pip[\d.]*|pytest|ruff|docker|nmap|wireshark|code|uname|whoami|id|ip|ss|ping|dig|nslookup|man|help|which|where|wsl|tar|unzip|tee|install)(?:[\t ]|$)/.test(first)||/^(?:\.\.?[/\\]|~\/)[^\s]+(?:[\t ]|$)/.test(first)||/^(?:for|while)\b.*;\s*do\b/.test(first))return 'shell';
 return 'python';
}

function pythonStringStart(source,index){
 const match=/^(?:[rRuUbBfFtT]|[bB][rR]|[rR][bBfFtT]|[fFtT][rR])?(?:'''|"""|'|")/.exec(source.slice(index,index+6));
 if(!match)return null;
 const text=match[0],quote=text.endsWith('"')?'"':"'",prefix=text.slice(0,text.indexOf(quote));
 return {prefix,quote,triple:text.endsWith(quote.repeat(3)),opening:text.length};
}

function pythonStringEnd(source,index,start,depth=0){
 const close=start.quote.repeat(start.triple?3:1),formatted=/[ft]/i.test(start.prefix);let i=index+start.opening,braces=0;
 while(i<source.length){
  if(source[i]==='\\'){i=Math.min(source.length,i+2);continue;}
  if(!braces&&source.startsWith(close,i))return i+close.length;
  if(!start.triple&&!braces&&(source[i]==='\n'||source[i]==='\r'))return i;
  if(formatted){
   if(!braces&&(source.startsWith('{{',i)||source.startsWith('}}',i))){i+=2;continue;}
   if(braces&&depth<32){
    const nested=pythonStringStart(source,i);
    if(nested){i=pythonStringEnd(source,i,nested,depth+1);continue;}
    if(source[i]==='#'){i=throughLine(source,i);continue;}
   }
   if(source[i]==='{')braces++;
   else if(source[i]==='}'&&braces)braces--;
  }
  i++;
 }
 return i;
}

function pythonTokens(source){
 const tokens=[];let i=0,definition='';
 while(i<source.length){
  const white=at(spaces,source,i);if(white){add(tokens,'',white);i+=white.length;continue;}
  if(source[i]==='#'){const end=throughLine(source,i);add(tokens,'comment',source.slice(i,end));i=end;continue;}
  const string=pythonStringStart(source,i);
  if(string){const end=pythonStringEnd(source,i,string);add(tokens,'string',source.slice(i,end));i=end;continue;}
  const number=at(pythonNumber,source,i);if(number){add(tokens,'number',number);i+=number.length;continue;}
  const name=at(identifier,source,i);
  if(name){
   let type='';
   if(definition){type=definition;definition='';}
   else if(pythonKeywords.has(name)){type='keyword';if(name==='def')definition='function';if(name==='class')definition='class';}
   else if((name==='match'||name==='case')&&!source.slice(source.lastIndexOf('\n',i-1)+1,i).trim()&&/^[^\n]*:\s*(?:#.*)?$/.test(source.slice(i+name.length,throughLine(source,i))))type='keyword';
   else if(name==='type'&&/^[ \t]+[_\p{ID_Start}][_\p{ID_Continue}]*(?:\[[^\]\n]+\])?\s*=/u.test(source.slice(i+name.length)))type='keyword';
   else if(pythonBuiltins.has(name))type='builtin';
   else if(/^[ \t]*\(/.test(source.slice(i+name.length)))type='function';
   add(tokens,type,name);i+=name.length;continue;
  }
  if(source[i]==='@'&&!source.slice(source.lastIndexOf('\n',i-1)+1,i).trim()){
   const decorator=/^@[_\p{ID_Start}][_\p{ID_Continue}.]*/u.exec(source.slice(i))?.[0];
   if(decorator){add(tokens,'decorator',decorator);i+=decorator.length;continue;}
  }
  const operator=/^(?:\*\*=?|\/\/=?|<<=?|>>=?|:=|==|!=|<=|>=|->|[-+*/%@&|^]=?|[=<>~])/.exec(source.slice(i))?.[0];
  if(operator){add(tokens,'operator',operator);i+=operator.length;continue;}
  add(tokens,'()[]{}:.,;'.includes(source[i])?'punctuation':'',source[i]);i++;
 }
 return tokens;
}

function quotedEnd(source,index,{sql=false,multiline=true}={}){
 const quote=source[index],close=quote==='['?']':quote;let i=index+1;
 while(i<source.length){
  if(source[i]===close){if(sql&&source[i+1]===close){i+=2;continue;}return i+1;}
  if(!sql&&source[i]==='\\'&&quote!=="'"){i=Math.min(source.length,i+2);continue;}
  if(!multiline&&/[\r\n]/.test(source[i]))return i;
  i++;
 }
 return i;
}

function shellTokens(source){
 const tokens=[];let i=0,command=true,heredoc=null;
 while(i<source.length){
  if(/[\t \r\n]/.test(source[i])){
   let white=at(spaces,source,i);
   if(heredoc&&white.includes('\n'))white=white.slice(0,white.indexOf('\n')+1);
   add(tokens,'',white);i+=white.length;
   if(white.includes('\n')){
    command=true;
    if(heredoc){const start=i;while(i<source.length){const end=throughLine(source,i),line=source.slice(i,end).replace(/\r$/,'');i=end<source.length?end+1:end;if((heredoc.stripTabs?line.replace(/^\t+/,''):line)===heredoc.name)break;}add(tokens,'string',source.slice(start,i));heredoc=null;}
   }
   continue;
  }
  if(source[i]==='#'&&(i===0||/[\s;|&()]/.test(source[i-1]))){const end=throughLine(source,i);add(tokens,'comment',source.slice(i,end));i=end;continue;}
  if(source[i]==='"'||source[i]==="'"){const end=quotedEnd(source,i);add(tokens,'string',source.slice(i,end));i=end;if(command)command=false;continue;}
  const here=/^(<<-?)([\t ]*)(['"]?)([a-zA-Z_]\w*)\3/.exec(source.slice(i));
  if(here){add(tokens,'operator',here[1]);add(tokens,'',here[2]);add(tokens,'string',here[3]+here[4]+here[3]);heredoc={name:here[4],stripTabs:here[1]==='<<-'};i+=here[0].length;continue;}
  const variable=/^\$(?:\{[^}\n]*\}|[a-zA-Z_]\w*|\d+|[?@*#$!_-])/.exec(source.slice(i))?.[0];
  if(variable){add(tokens,'variable',variable);i+=variable.length;continue;}
  const operator=/^(?:&&|\|\||>>|<<|[|;&<>()])/.exec(source.slice(i))?.[0];
  if(operator){add(tokens,'operator',operator);i+=operator.length;if(/[|;&(]/.test(operator))command=true;continue;}
  if(source[i]==='$'&&command&&/\s/.test(source[i+1]||'')){add(tokens,'punctuation','$');i++;continue;}
  const assignment=/^[a-zA-Z_]\w*=/.exec(source.slice(i))?.[0];
  if(assignment){add(tokens,'variable',assignment.slice(0,-1));add(tokens,'operator','=');i+=assignment.length;continue;}
  let end=i;
  while(end<source.length&&!/[\s'"$|;&<>()]/.test(source[end])){if(source[end]==='\\'&&end+1<source.length)end++;end++;}
  if(end===i){add(tokens,'',source[i]);i++;continue;}
  const word=source.slice(i,end);let type='';
  if(shellKeywords.has(word))type='keyword';
  else if(/^--?[\w]/.test(word))type='option';
  else if(/^\d+(?:\.\d+)?$/.test(word))type='number';
  else if(command){type='command';command=shellWrappers.has(word);}
  add(tokens,type,word);i=end;
 }
 return tokens;
}

function jsonTokens(source){
 const tokens=[];let i=0;
 while(i<source.length){
  const white=at(spaces,source,i);if(white){add(tokens,'',white);i+=white.length;continue;}
  if(source[i]==='"'){const end=quotedEnd(source,i,{multiline:false}),property=/^\s*:/.test(source.slice(end));add(tokens,property?'property':'string',source.slice(i,end));i=end;continue;}
  const number=at(jsonNumber,source,i);if(number){add(tokens,'number',number);i+=number.length;continue;}
  const constant=/^(?:true|false|null)\b/.exec(source.slice(i))?.[0];if(constant){add(tokens,'keyword',constant);i+=constant.length;continue;}
  add(tokens,'{}[]:,'.includes(source[i])?'punctuation':'',source[i]);i++;
 }
 return tokens;
}

function sqlTokens(source){
 const tokens=[];let i=0;
 while(i<source.length){
  const white=at(spaces,source,i);if(white){add(tokens,'',white);i+=white.length;continue;}
  if(source.startsWith('--',i)){const end=throughLine(source,i);add(tokens,'comment',source.slice(i,end));i=end;continue;}
  if(source.startsWith('/*',i)){const end=source.indexOf('*/',i+2),stop=end<0?source.length:end+2;add(tokens,'comment',source.slice(i,stop));i=stop;continue;}
  if("'\"`[".includes(source[i])){const end=quotedEnd(source,i,{sql:true});add(tokens,source[i]==="'"?'string':'property',source.slice(i,end));i=end;continue;}
  const number=at(jsonNumber,source,i);if(number){add(tokens,'number',number);i+=number.length;continue;}
  const placeholder=/^(?:\?\d*|[:@$][a-zA-Z_]\w*)/.exec(source.slice(i))?.[0];if(placeholder){add(tokens,'variable',placeholder);i+=placeholder.length;continue;}
  const name=at(identifier,source,i);
  if(name){const upper=name.toUpperCase();add(tokens,sqlKeywords.has(upper)?'keyword':sqlBuiltins.has(upper)?'builtin':/^[ \t]*\(/.test(source.slice(i+name.length))?'function':'',name);i+=name.length;continue;}
  add(tokens,'=<>!+-*/%|&'.includes(source[i])?'operator':'()[],.;'.includes(source[i])?'punctuation':'',source[i]);i++;
 }
 return tokens;
}

function httpTokens(source){
 const tokens=[];let i=0,first=true;
 while(i<source.length){
  const end=throughLine(source,i),line=source.slice(i,end),newline=end<source.length?'\n':'';
  if(!line.replace(/\r$/,'')){add(tokens,'',line+newline);const body=source.slice(end+newline.length);for(const token of (/^\s*[{[]/.test(body)?jsonTokens(body):[{type:'',text:body}]))add(tokens,token.type,token.text);break;}
  const request=first&&/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|CONNECT|TRACE)(\s+)(\S+)(\s+)(HTTP\/\d(?:\.\d)?)([^\n]*)$/.exec(line);
  const response=first&&/^(HTTP\/\d(?:\.\d)?)(\s+)(\d{3})([^\n]*)$/.exec(line);
  const header=!first&&/^([^:\s]+)(:)([^\n]*)$/.exec(line);
  if(request){add(tokens,'keyword',request[1]);add(tokens,'',request[2]);add(tokens,'string',request[3]);add(tokens,'',request[4]);add(tokens,'builtin',request[5]);add(tokens,'',request[6]);}
  else if(response){add(tokens,'builtin',response[1]);add(tokens,'',response[2]);add(tokens,'number',response[3]);add(tokens,'',response[4]);}
  else if(header){add(tokens,'property',header[1]);add(tokens,'punctuation',header[2]);add(tokens,'string',header[3]);}
  else add(tokens,'',line);
  add(tokens,'',newline);i=end+newline.length;first=false;
 }
 return tokens;
}

const lexers=new Map([['python',pythonTokens],['shell',shellTokens],['json',jsonTokens],['sql',sqlTokens],['http',httpTokens]]);

export function tokenizeCode(value,language='auto'){
 const source=String(value??''),requested=languageName(language),name=requested==='auto'?detectLanguage(source):requested;
 const tokenize=lexers.get(name);
 return tokenize?tokenize(source):[{type:'',text:source}];
}

export function highlightCode(value,language='auto'){
 return tokenizeCode(value,language).map(({type,text})=>type?`<span class="syn-${type}">${escapeCode(text)}</span>`:escapeCode(text)).join('');
}
