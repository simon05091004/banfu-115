/* 五子棋（無禁手）：規則、記譜、電腦 AI。
   同一份檔案給三個地方用：主畫面（window.GM）、電腦思考的 Web Worker、node 測試（module.exports）。
   棋盤 15×15，格子索引 = 列*15 + 行（第 0 列在最上面）。黑子 1、白子 -1，黑先。
   - 橫、直、斜任何一個方向連成五顆（或更多）就贏。
   - 棋盤下滿了還沒有人連成五顆，算和棋。
   電腦：用「每五格一組」的評分（五元組）挑點，中級以上會找「連續衝四」的必勝手、會擋對方的，
   再往下多想幾步（alpha-beta）。 */
(function(root){
'use strict';
var N=15, NN=N*N, CENTER=7*N+7;
var COLS='ABCDEFGHIJKLMNO';
var WHY={five:'連成五顆', full:'棋盤下滿了'};
var LEVELS=[null,
  {name:'入門', desc:'常常亂下'},
  {name:'初級', desc:'會擋也會攻'},
  {name:'中級', desc:'會算連續衝四，也會防'},
  {name:'高級', desc:'多想好幾步，很難贏'}];

function newGame(){ var b=[]; for(var i=0;i<NN;i++) b.push(0); return {b:b, turn:1, ply:0, last:-1}; }
function clone(st){ return {b:st.b.slice(), turn:st.turn, ply:st.ply, last:st.last}; }
function name(i){ return COLS[i%N]+(N-((i/N)|0)); }

/* 所有「連續五格」：橫、直、兩種斜。CW[格子] = 包含這一格的五格組 */
var WIN=[], CW=[], i0, r, c, d, k;
for(i0=0;i0<NN;i0++) CW.push([]);
var DIRS=[[0,1],[1,0],[1,1],[1,-1]];
for(r=0;r<N;r++) for(c=0;c<N;c++) for(d=0;d<4;d++){
  var er=r+DIRS[d][0]*4, ec=c+DIRS[d][1]*4;
  if(er<0||er>=N||ec<0||ec>=N) continue;
  var w=[]; for(k=0;k<5;k++) w.push((r+DIRS[d][0]*k)*N+(c+DIRS[d][1]*k));
  var id=WIN.length; WIN.push(w); for(k=0;k<5;k++) CW[w[k]].push(id);
}

/* 通過 i 的那條五顆（含以上）連線，沒有就回傳 null */
function lineAt(b,i){
  var p=b[i]; if(!p) return null;
  var r0=(i/N)|0, c0=i%N;
  for(var d=0;d<4;d++){
    var dr=DIRS[d][0], dc=DIRS[d][1], L=[i], rr, cc;
    for(rr=r0+dr,cc=c0+dc; rr>=0&&rr<N&&cc>=0&&cc<N&&b[rr*N+cc]===p; rr+=dr,cc+=dc) L.push(rr*N+cc);
    for(rr=r0-dr,cc=c0-dc; rr>=0&&rr<N&&cc>=0&&cc<N&&b[rr*N+cc]===p; rr-=dr,cc-=dc) L.unshift(rr*N+cc);
    if(L.length>=5) return L;
  }
  return null;
}
function result(st){
  if(st.last>=0){ var L=lineAt(st.b,st.last); if(L) return {w:st.b[st.last], why:'five', line:L}; }
  if(st.ply>=NN) return {w:0, why:'full'};
  return null;
}
function isLegal(st,i){ return typeof i==='number' && (i|0)===i && i>=0 && i<NN && st.b[i]===0 && !result(st); }
function play(st,i){ var s=clone(st); s.b[i]=s.turn; s.turn=-s.turn; s.ply++; s.last=i; return s; }

/* ---------------- 電腦 ---------------- */
/* 在 i 下 c 的價值：所有包含 i 的五格組加總。組裡只有自己的子越多越好（進攻），
   只有對方的子越多越要擋（防守），兩種顏色都有的組已經沒用了。 */
var ATK=[7,35,800,15000,800000], DEF=[7,15,400,1800,100000];
function moveScore(b,i,c){
  var s=0, L=CW[i];
  for(var k=0;k<L.length;k++){
    var w=WIN[L[k]], my=0, op=0;
    for(var j=0;j<5;j++){ var v=b[w[j]]; if(v===c) my++; else if(v) op++; }
    if(my&&op) continue;
    s+=op?DEF[op]:ATK[my];
  }
  return s;
}
/* c 下哪些點就會連成五 */
function fivePoints(b,c){
  var out=[];
  for(var k=0;k<WIN.length;k++){
    var w=WIN[k], my=0, op=0, e=-1;
    for(var j=0;j<5;j++){ var v=b[w[j]]; if(v===c) my++; else if(v) op++; else e=w[j]; }
    if(my===4 && !op && out.indexOf(e)<0) out.push(e);
  }
  return out;
}
/* c 下哪些點會變成「四」（再一手就五） */
function fourPoints(b,c){
  var out=[];
  for(var k=0;k<WIN.length;k++){
    var w=WIN[k], my=0, op=0;
    for(var j=0;j<5;j++){ var v=b[w[j]]; if(v===c) my++; else if(v) op++; }
    if(my===3 && !op) for(j=0;j<5;j++){ var x=w[j]; if(!b[x] && out.indexOf(x)<0) out.push(x); }
  }
  return out;
}
/* 連續衝四必勝（VCF）：c 一直下「四」逼對方擋，最後做出兩個五的點。找到就回傳第一手，找不到回傳 -1 */
function vcf(b,c,depth,budget){
  budget=budget||{n:4000};
  if(fivePoints(b,c).length) return fivePoints(b,c)[0];
  if(fivePoints(b,-c).length) return -1;
  return vcfRec(b,c,depth,budget);
}
function vcfRec(b,c,depth,budget){
  if(depth<=0 || --budget.n<0) return -1;
  var fp=fourPoints(b,c);
  for(var k=0;k<fp.length;k++){
    var x=fp[k]; b[x]=c;
    var five=fivePoints(b,c), win=-1;
    if(five.length>=2) win=x;
    else if(five.length===1){
      var blk=five[0]; b[blk]=-c;
      if(!lineAt(b,blk) && !fivePoints(b,-c).length && vcfRec(b,c,depth-1,budget)>=0) win=x;
      b[blk]=0;
    }
    b[x]=0;
    if(win>=0) return win;
  }
  return -1;
}
/* 有棋子附近（兩格內）的空點；空棋盤只回傳天元 */
function cands(b){
  var out=[], near=new Uint8Array(NN), any=false, i, dr, dc;
  for(i=0;i<NN;i++) if(b[i]){ any=true; var r0=(i/N)|0, c0=i%N;
    for(dr=-2;dr<=2;dr++) for(dc=-2;dc<=2;dc++){ var rr=r0+dr, cc=c0+dc; if(rr>=0&&rr<N&&cc>=0&&cc<N) near[rr*N+cc]=1; } }
  if(!any) return [CENTER];
  for(i=0;i<NN;i++) if(near[i] && !b[i]) out.push(i);
  return out;
}
function ranked(b,c,lim){
  var L=cands(b).map(function(i){ return {i:i, s:moveScore(b,i,c)}; });
  L.sort(function(a,b2){ return b2.s-a.s; });
  return lim?L.slice(0,lim):L;
}
/* 局面評分（站在 c 這一邊）：每個五格組只有一種顏色時，子越多分越高 */
/* c 是下一手要下的人：自己的三、四比較值錢（輪到自己可以先衝） */
var EVM=[0,2,24,500,30000], EVO=[0,2,20,200,3000];
function evaluate(b,c){
  var s=0;
  for(var k=0;k<WIN.length;k++){
    var w=WIN[k], my=0, op=0;
    for(var j=0;j<5;j++){ var v=b[w[j]]; if(v===c) my++; else if(v) op++; }
    if(my&&op) continue;
    if(my) s+=EVM[my]; else if(op) s-=EVO[op];
  }
  return s;
}
var INF=1e9;
function negamax(b,c,depth,alpha,beta,K,ctx){
  if(fivePoints(b,c).length) return INF-1;
  if(depth===0 || ctx.deadline && Date.now()>ctx.deadline) return evaluate(b,c);
  var opFive=fivePoints(b,-c), L;
  if(opFive.length>=2) return -(INF-2);
  if(opFive.length===1) L=[{i:opFive[0]}];
  else L=ranked(b,c,K);
  if(!L.length) return 0;
  var best=-INF;
  for(var k=0;k<L.length;k++){
    var x=L[k].i; b[x]=c;
    var v=-negamax(b,-c,depth-1,-beta,-alpha,K,ctx);
    b[x]=0;
    if(v>best) best=v;
    if(v>alpha) alpha=v;
    if(alpha>=beta) break;
  }
  return best;
}
function pickRandom(L,n){ n=Math.min(n,L.length); return L[(Math.random()*n)|0].i; }

/* 電腦下一步。lv：1 入門、2 初級、3 中級、4 高級 */
function ai(st,lv,o){
  o=o||{};
  var b=st.b.slice(), c=st.turn, op=-c, R=Math.random;
  if(result(st)) return -1;
  if(st.ply===0) return lv<=1?CENTER+[0,1,-1,N,-N][(R()*5)|0]:CENTER;
  var my5=fivePoints(b,c), op5=fivePoints(b,op);
  if(my5.length && !(lv===1 && R()<0.25)) return my5[0];
  if(op5.length && !(lv===1 && R()<0.4)) return op5[0];
  var L=ranked(b,c,0);
  if(lv<=1){
    if(R()<0.45) return L[0].i;
    return pickRandom(L,8);
  }
  if(lv===2){
    if(L.length>1 && L[1].s>=L[0].s*0.92 && R()<0.5) return L[1].i;
    return L[0].i;
  }
  /* 中級以上：自己有連續衝四就直接贏 */
  var win=vcf(b,c,lv===3?6:10,{n:lv===3?3000:12000});
  if(win>=0) return win;
  var top=L.slice(0,lv===3?10:12);
  /* 對方有連續衝四：只留能破掉它的點 */
  var threat=vcf(b,op,lv===3?6:10,{n:lv===3?3000:12000});
  if(threat>=0){
    var safe=top.filter(function(m){ b[m.i]=c; var t=vcf(b,op,lv===3?6:10,{n:3000}); b[m.i]=0; return t<0; });
    if(!safe.length){ b[threat]=c; var t2=vcf(b,op,6,{n:2000}); b[threat]=0; if(t2<0) return threat; }
    else top=safe;
  }
  /* 中級：挑分數最高的點（加上面的衝四攻防）；高級：再往下想 5 手 */
  var depth=o.depth||(lv===3?1:5), K=o.K||8, ctx={deadline:Date.now()+1500};
  if(depth===1) return top[0].i;
  var best=top[0].i, bv=-INF;
  for(var k=0;k<top.length;k++){
    var x=top[k].i; b[x]=c;
    var v=-negamax(b,op,depth-1,-INF,-bv,K,ctx)+top[k].s*1e-4;
    b[x]=0;
    if(v>bv){ bv=v; best=x; }
  }
  return best;
}

var API={EVM:EVM, EVO:EVO, N:N, NN:NN, CENTER:CENTER, WHY:WHY, LEVELS:LEVELS, newGame:newGame, clone:clone, name:name, result:result, isLegal:isLegal, play:play,
  lineAt:lineAt, fivePoints:fivePoints, fourPoints:fourPoints, vcf:vcf, moveScore:moveScore, ai:ai};
root.GM=API;
if(typeof module!=='undefined' && module.exports) module.exports=API;
/* 在 Web Worker 裡：收到局面就想一步回傳 */
if(typeof importScripts==='function' && typeof document==='undefined' && typeof module==='undefined'){
  self.onmessage=function(e){ var d=e.data; var m=ai(d.st,d.lv); self.postMessage({id:d.id, m:m}); };
}
})(typeof self!=='undefined'?self:(typeof window!=='undefined'?window:globalThis));
