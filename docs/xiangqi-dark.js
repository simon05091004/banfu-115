/* 暗棋（台灣常見規則）：規則、記錄文字、電腦 AI。
   主畫面用 window.DARK，node 測試用 module.exports。
   棋盤 4 列 × 8 行共 32 格，索引 = 列*8 + 行。棋子代碼和象棋引擎一樣：
   紅子正數、黑子負數，1 帥將 2 仕士 3 相象 4 傌馬 5 俥車 6 炮包 7 兵卒。
   - 先翻的人翻到什麼顏色就是那一方。
   - 每回合：翻一顆、走一格（上下左右），或吃子。
   - 大小：帥 > 仕 > 相 > 俥 > 傌 > 炮 > 兵，可以吃同級或比較小的；
     兵可以吃帥，帥不能吃兵。
   - 炮：走一格；吃子要隔一顆（任何棋子，翻開或沒翻開都算），隔多遠都可以，什麼都能吃。
   - 對方的子被吃光，或輪到他卻沒有任何動作可以做，他就輸。
   - 連續 60 步沒有翻棋也沒有吃子、或同一個局面出現三次，算和棋。 */
(function(root){
'use strict';
var K=1, A=2, B=3, N=4, R=5, C=6, P=7;
var RANK={1:7, 2:6, 3:5, 5:4, 4:3, 6:2, 7:1};
var COUNT={1:1, 2:2, 3:2, 4:2, 5:2, 6:2, 7:5};
var VAL={1:90, 2:50, 3:25, 4:8, 5:14, 6:45, 7:6};
var RED_CH='帥仕相傌俥炮兵', BLK_CH='將士象馬車包卒';
var QUIET_LIMIT=60;
function ch(p){ return (p>0?RED_CH:BLK_CH)[Math.abs(p)-1]; }
function sgn(x){ return x>0?1:x<0?-1:0; }
var NB=[]; /* 每一格上下左右的鄰格 */
(function(){ for(var i=0;i<32;i++){ var r=(i/8)|0, c=i%8, a=[];
  if(r>0) a.push(i-8); if(r<3) a.push(i+8); if(c>0) a.push(i-1); if(c<7) a.push(i+1); NB.push(a); } })();
var DIRS=[[-1,0],[1,0],[0,-1],[0,1]];

/* 能不能用 a 吃 b（不含炮的跳吃） */
function canEat(a,b){
  var ra=RANK[Math.abs(a)], rb=RANK[Math.abs(b)];
  if(ra===7 && rb===1) return false;
  if(ra===1 && rb===7) return true;
  return ra>=rb;
}

function newGame(rand){
  rand=rand||Math.random;
  var bag=[];
  for(var t=1;t<=7;t++) for(var k=0;k<COUNT[t];k++){ bag.push(t); bag.push(-t); }
  for(var i=bag.length-1;i>0;i--){ var j=Math.floor(rand()*(i+1)); var x=bag[i]; bag[i]=bag[j]; bag[j]=x; }
  return {cells:bag.map(function(p){ return {p:p, up:false}; }), turn:0, color:[0,0], quiet:0, ply:0, lost:{'1':[],'-1':[]}, reps:{}};
}
function clone(st){
  return {cells:st.cells.map(function(c){ return c?{p:c.p,up:c.up}:null; }), turn:st.turn, color:st.color.slice(),
          quiet:st.quiet, ply:st.ply, lost:{'1':st.lost['1'].slice(),'-1':st.lost['-1'].slice()}, reps:Object.assign({},st.reps)};
}
function key(st){
  var s=''; for(var i=0;i<32;i++){ var c=st.cells[i]; s+=c?(c.up?String.fromCharCode(72+c.p):'?'):'.'; }
  return s+st.turn;
}
/* 輪到的人可以做的所有動作：{k:'f',i} 翻、{k:'m',f,t} 走、{k:'c',f,t} 吃 */
function actions(st){
  var col=st.color[st.turn], out=[], cells=st.cells;
  for(var i=0;i<32;i++){
    var c=cells[i]; if(!c) continue;
    if(!c.up){ out.push({k:'f', i:i}); continue; }
    if(!col || sgn(c.p)!==col) continue;
    var ty=Math.abs(c.p), nb=NB[i];
    for(var n=0;n<nb.length;n++){
      var j=nb[n], d=cells[j];
      if(!d) out.push({k:'m', f:i, t:j});
      else if(ty!==C && d.up && sgn(d.p)!==col && canEat(c.p,d.p)) out.push({k:'c', f:i, t:j});
    }
    if(ty===C){
      var r=(i/8)|0, cc=i%8;
      for(var di=0;di<4;di++){
        var rr=r+DIRS[di][0], c2=cc+DIRS[di][1], screen=false;
        while(rr>=0&&rr<4&&c2>=0&&c2<8){
          var q=cells[rr*8+c2];
          if(q){
            if(!screen) screen=true;
            else { if(q.up && sgn(q.p)!==col) out.push({k:'c', f:i, t:rr*8+c2}); break; }
          }
          rr+=DIRS[di][0]; c2+=DIRS[di][1];
        }
      }
    }
  }
  return out;
}
/* 做一個動作，回傳新局面（不改原本的）和這一步的資訊 */
function apply(st,a){
  var s=clone(st), info={k:a.k, side:s.color[s.turn]||0};
  if(a.k==='f'){
    var c=s.cells[a.i]; c.up=true; info.p=c.p;
    if(!s.color[s.turn]){ s.color[s.turn]=sgn(c.p); s.color[1-s.turn]=-sgn(c.p); info.side=sgn(c.p); info.assigned=true; }
    s.quiet=0; s.reps={};
  } else {
    var m=s.cells[a.f]; info.p=m.p;
    if(a.k==='c'){ var v=s.cells[a.t]; info.cap=v.p; s.lost[String(sgn(v.p))].push(v.p); s.quiet=0; s.reps={}; }
    else s.quiet++;
    s.cells[a.t]=m; s.cells[a.f]=null;
  }
  s.turn=1-s.turn; s.ply++;
  var k=key(s); s.reps[k]=(s.reps[k]||0)+1;
  return {st:s, info:info};
}
/* 結束了嗎：{w: 贏的玩家 0/1，和棋是 -1, why} */
function result(st){
  if(st.color[0]){
    for(var pl=0;pl<2;pl++) if(st.lost[String(st.color[pl])].length>=16) return {w:1-pl, why:'all'};
  }
  if(!actions(st).length) return {w:1-st.turn, why:'stuck'};
  if(st.reps[key(st)]>=3) return {w:-1, why:'rep'};
  if(st.quiet>=QUIET_LIMIT) return {w:-1, why:'quiet'};
  return null;
}
var WHY={all:'對方的棋子全被吃光', stuck:'輪到對方卻沒有棋可以動', rep:'同一個局面出現三次，和棋', quiet:'連續 60 步沒有翻棋也沒有吃子，和棋',
         resign:'認輸'};
function sideName(s){ return s>0?'紅':'黑'; }
function describe(info){
  if(info.k==='f') return (info.assigned?'先翻出 ':'翻出 ')+sideName(info.p)+ch(info.p);
  if(info.k==='c') return sideName(info.p)+ch(info.p)+' 吃 '+sideName(info.cap)+ch(info.cap);
  return sideName(info.p)+ch(info.p)+' 走一步';
}

/* ---------------- 電腦 AI ---------------- */
function pieceVal(p,st){
  var t=Math.abs(p), v=VAL[t];
  if(t===P){ /* 對方的帥還在，兵就比較值錢 */
    var kingAlive=st.lost[String(-sgn(p))].indexOf(-sgn(p)*K)<0;
    if(kingAlive) v+=8;
  }
  return v;
}
function material(st,col){
  var s=0, mine=st.lost[String(col)], theirs=st.lost[String(-col)];
  for(var i=0;i<theirs.length;i++) s+=VAL[Math.abs(theirs[i])];
  for(var j=0;j<mine.length;j++) s-=VAL[Math.abs(mine[j])];
  return s;
}
/* 輪到的人馬上能吃到最值錢的子是多少 */
function bestCapture(st){
  var acts=actions(st), best=0;
  for(var i=0;i<acts.length;i++) if(acts[i].k==='c'){ var v=pieceVal(st.cells[acts[i].t].p,st); if(v>best) best=v; }
  return best;
}
/* 站在 col 這一方看，局面的分數（輪到誰會影響威脅） */
function staticEval(st,col){
  var m=material(st,col), mover=st.color[st.turn];
  var threat=bestCapture(st);
  return mover===col ? m+0.6*threat : m-0.85*threat;
}
/* 把翻開的結果用「剩下沒翻的棋子」的機率平均：電腦不偷看，只知道還剩哪些子 */
function poolOf(st){
  var cnt={};
  for(var i=0;i<32;i++){ var c=st.cells[i]; if(c&&!c.up) cnt[c.p]=(cnt[c.p]||0)+1; }
  return cnt;
}
function withReveal(st,i,p){ var s=clone(st); s.cells[i]={p:p, up:false}; return s; }
function searchDet(st,col,depth){
  /* 只看確定的動作（走、吃）；對手的「翻棋」當作局面不變 */
  if(depth<=0) return staticEval(st,col);
  var acts=actions(st), mover=st.color[st.turn], best=null, any=false;
  for(var i=0;i<acts.length;i++){
    var a=acts[i]; if(a.k==='f') continue; any=true;
    var v=searchDet(apply(st,a).st,col,depth-1);
    if(best===null || (mover===col ? v>best : v<best)) best=v;
  }
  var flipV=staticEval(st,col);  /* 翻一顆、讓局面先這樣 */
  if(acts.some(function(a){ return a.k==='f'; })){
    var fv=(mover===col)?flipV-1:flipV+1;
    if(best===null || (mover===col ? fv>best : fv<best)) best=fv;
  }
  if(best===null) return any?flipV:(mover===col?-999:999);
  return best;
}
function scoreAction(st,a,col,depth){
  if(a.k!=='f') return searchDet(apply(st,a).st,col,depth-1);
  var pool=poolOf(st), total=0, sum=0;
  for(var p in pool){
    var n=pool[p]; total+=n;
    var s2=withReveal(st,a.i,+p);
    sum+=n*searchDet(apply(s2,a).st,col,depth-1);
  }
  return total?sum/total:0;
}
/* level：1 入門、2 初級、3 中級 */
function ai(st,level,rand){
  rand=rand||Math.random;
  var acts=actions(st); if(!acts.length) return null;
  var col=st.color[st.turn];
  if(!col) return acts[Math.floor(rand()*acts.length)];          /* 第一手：隨便翻 */
  if(level<=1){
    var caps=acts.filter(function(a){ return a.k==='c'; });
    if(caps.length && rand()<0.75) return caps[Math.floor(rand()*caps.length)];
    var flips=acts.filter(function(a){ return a.k==='f'; });
    if(flips.length && rand()<0.6) return flips[Math.floor(rand()*flips.length)];
    return acts[Math.floor(rand()*acts.length)];
  }
  var depth=level>=3?2:1, noise=level>=3?1.5:6, best=null, bestV=-1e9;
  for(var i=0;i<acts.length;i++){
    var v=scoreAction(st,acts[i],col,depth)+(rand()*2-1)*noise;
    if(acts[i].k==='m'){ /* 一直走來走去容易和棋，稍微扣分 */
      var after=apply(st,acts[i]).st; if((after.reps[key(after)]||0)>=2) v-=8;
    }
    if(v>bestV){ bestV=v; best=acts[i]; }
  }
  return best;
}

/* 連線用：從排好的 32 顆棋子開局；動作和數字互換（翻 = 格子 0–31，走／吃 = 32 + 起點*32 + 終點） */
function fromLayout(arr){ return {cells:arr.map(function(p){ return {p:p, up:false}; }), turn:0, color:[0,0], quiet:0, ply:0, lost:{'1':[],'-1':[]}, reps:{}}; }
function encode(a){ return a.k==='f'?a.i:32+a.f*32+a.t; }
function decode(n,st){ if(n<32) return {k:'f', i:n}; n-=32; var f=(n/32)|0, t=n%32; return {k:st.cells[t]?'c':'m', f:f, t:t}; }
function isLegal(st,a){ return actions(st).some(function(x){ return x.k===a.k && x.i===a.i && x.f===a.f && x.t===a.t; }); }

var API={K:K,A:A,B:B,N:N,R:R,C:C,P:P, RANK:RANK, newGame:newGame, fromLayout:fromLayout, encode:encode, decode:decode, isLegal:isLegal, clone:clone, actions:actions, apply:apply, result:result,
  canEat:canEat, describe:describe, ch:ch, WHY:WHY, ai:ai, key:key, QUIET_LIMIT:QUIET_LIMIT};
root.DARK=API;
if(typeof module!=='undefined' && module.exports) module.exports=API;
})(typeof self!=='undefined'?self:(typeof window!=='undefined'?window:globalThis));
