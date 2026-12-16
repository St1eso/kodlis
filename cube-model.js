// Facelet geometry: +x right, +y up, +z front. Each face is viewed from outside.
export const FACES=['U','R','F','D','L','B'];
export const FACE_NAMES={U:'Верх',R:'Правая',F:'Передняя',D:'Низ',L:'Левая',B:'Задняя'};
export const COLORS={U:'#f7f8fb',R:'#d94c55',F:'#21a77b',D:'#ffd15a',L:'#f79543',B:'#4385da'};
const coords=[];
for(const f of FACES)for(let row=0;row<3;row++)for(let col=0;col<3;col++){
 const x=col-1,y=1-row;
 const geometry={U:[[x,1,row-1],[0,1,0]],R:[[1,y,1-col],[1,0,0]],F:[[x,y,1],[0,0,1]],D:[[x,-1,1-row],[0,-1,0]],L:[[-1,y,col-1],[-1,0,0]],B:[[1-col,y,-1],[0,0,-1]]}[f];
 coords.push({p:geometry[0],n:geometry[1],f});
}
const signature=(p,n)=>p.join(',')+':'+n.join(',');
const coordIndex=new Map(coords.map((s,i)=>[signature(s.p,s.n),i]));
export function solvedCube(){return FACES.flatMap(f=>Array(9).fill(f));}
function rotate(v,axis,direction){const [x,y,z]=v;return axis===0?[x,-direction*z,direction*y]:axis===1?[direction*z,y,-direction*x]:[-direction*y,direction*x,z];}
export function parseMoves(sequence){
 const s=String(sequence??'').trim().replace(/[’′]/g,"'");if(s.length>1200)throw new Error('Последовательность слишком длинная: до 120 ходов.');if(!s)return [];
 const tokens=s.split(/\s+/);if(tokens.length>120)throw new Error('Введи не больше 120 ходов.');
 for(const token of tokens)if(!/^(?:[URFDLBMESxyzurfdlb]|[URFDLB]w)(?:2'?|')?$/.test(token))throw new Error('Неизвестный ход «'+token+'». Разделяй ходы пробелами: R U R\' U\'. Поддерживаются внешние, широкие и средние слои, x y z.');return tokens;
}
export function moveCube(cube,token){
 if(!Array.isArray(cube)||cube.length!==54)throw new Error('Некорректная модель кубика.');const parsed=parseMoves(token);if(parsed.length!==1)throw new Error('Ожидается один ход.');token=parsed[0];
 const root=token.replace(/[2']/g,''),base=root.toUpperCase(),wide=/^[urfdlb]$/.test(root)||root.endsWith('w'),face=base[0];
 const config={R:[0,1,-1],L:[0,-1,1],U:[1,1,-1],D:[1,-1,1],F:[2,1,-1],B:[2,-1,1],M:[0,0,1],E:[1,0,1],S:[2,0,-1],X:[0,null,-1],Y:[1,null,-1],Z:[2,null,-1]}[face];
 if(!config)throw new Error('Неизвестный ход.');const [axis,layer,clockwise]=config,direction=token.endsWith("'")&&!token.includes('2')?-clockwise:clockwise,turns=token.includes('2')?2:1;
 let result=cube.slice();for(let t=0;t<turns;t++){const next=result.slice();coords.forEach((s,i)=>{const affected=layer===null||(wide?layer*s.p[axis]>=0:s.p[axis]===layer);if(affected){const dest=coordIndex.get(signature(rotate(s.p,axis,direction),rotate(s.n,axis,direction)));next[dest]=result[i];}});result=next;}return result;
}
export function applyMoves(cube,sequence){return parseMoves(sequence).reduce((c,t)=>moveCube(c,t),cube.slice());}
export function inverseMoves(sequence){return parseMoves(sequence).reverse().map(t=>t.includes('2')?t.replace("'",''):t.endsWith("'")?t.slice(0,-1):t+"'").join(' ');}
export function cubeSolved(cube){return FACES.every((_,i)=>cube.slice(i*9,i*9+9).every(x=>x===cube[i*9+4]));}
export function makeScramble(length=25,random=Math.random){const axes={U:0,D:0,R:1,L:1,F:2,B:2},suffix=['',"'",'2'],moves=[];let lastAxis=-1;for(let i=0;i<Math.max(1,Math.min(60,length));i++){const choices=FACES.filter(f=>axes[f]!==lastAxis),f=choices[Math.min(choices.length-1,Math.floor(random()*choices.length))];moves.push(f+suffix[Math.min(2,Math.floor(random()*3))]);lastAxis=axes[f];}return moves.join(' ');}
export function cubeNetHTML(cube){const safe=Array.isArray(cube)&&cube.length===54?cube:solvedCube();return '<div class="ex-cube-net" role="img" aria-label="Развёртка кубика: U сверху, L F R B в среднем ряду, D снизу. Буква на каждой наклейке обозначает её исходную грань.">'+FACES.map((f,i)=>'<div class="ex-cube-face face-'+f+'" aria-label="'+f+' — '+FACE_NAMES[f]+'"><span class="ex-face-title">'+f+'</span><div class="ex-face-grid">'+safe.slice(i*9,i*9+9).map(color=>'<span style="background:'+COLORS[color]+';color:'+(['U','D','L'].includes(color)?'#23263a':'#fff')+'">'+color+'</span>').join('')+'</div></div>').join('')+'</div>';}
