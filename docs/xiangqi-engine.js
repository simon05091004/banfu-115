/* 象棋引擎：走法規則、勝負判定、中文棋譜、電腦 AI。
   同一份檔案給三個地方用：主畫面（window.XQ）、電腦思考的 Web Worker、node 測試（module.exports）。
   棋盤 90 格，索引 = 列*9 + 行；第 0 列在上面（黑方底線），第 9 列在下面（紅方底線）。
   紅子是正數、黑子是負數：1 帥將 2 仕士 3 相象 4 傌馬 5 俥車 6 炮包 7 兵卒。 */
(function(root){
'use strict';
var K=1, A=2, B=3, N=4, R=5, C=6, P=7;
var MATE=30000, INF=32000;
var START='rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w';

/* ---------- 固定亂數（主畫面和 Worker 算出來的局面碼要一樣） ---------- */
var seed=0x5EED1E;
function rnd32(){ seed=(seed+0x6D2B79F5)|0; var t=Math.imul(seed^(seed>>>15),1|seed); t=(t+Math.imul(t^(t>>>7),61|t))^t; return (t^(t>>>14))|0; }
var ZK=new Int32Array(15*90), ZL=new Int32Array(15*90);
for(var zi=0;zi<15*90;zi++){ ZK[zi]=rnd32(); ZL[zi]=rnd32(); }
var SK=rnd32(), SL=rnd32();

/* ---------- 每一格預先算好的走法表 ---------- */
var KM=[], AM=[], BM=[], NM=[], NA=[], PMR=[], PMB=[], RAY=[];
function inB(r,c){ return r>=0&&r<10&&c>=0&&c<9; }
function inPal(r,c){ return c>=3&&c<=5&&((r>=0&&r<=2)||(r>=7&&r<=9)); }
(function(){
  var s,r,c,i,d,rr,cc;
  for(s=0;s<90;s++){ KM[s]=[];AM[s]=[];BM[s]=[];NM[s]=[];NA[s]=[];PMR[s]=[];PMB[s]=[];RAY[s]=[[],[],[],[]]; }
  var D4=[[-1,0],[1,0],[0,-1],[0,1]], DG=[[-1,-1],[-1,1],[1,-1],[1,1]];
  var NO=[[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[1,-2],[-1,2],[1,2]];
  for(s=0;s<90;s++){
    r=(s/9)|0; c=s%9;
    for(i=0;i<4;i++){
      rr=r+D4[i][0]; cc=c+D4[i][1];
      if(inPal(r,c)&&inPal(rr,cc)&&((r<=2)===(rr<=2))) KM[s].push(rr*9+cc);
      rr=r+DG[i][0]; cc=c+DG[i][1];
      if(inPal(r,c)&&inPal(rr,cc)&&((r<=2)===(rr<=2))) AM[s].push(rr*9+cc);
      rr=r+2*DG[i][0]; cc=c+2*DG[i][1];
      if(inB(rr,cc)&&((r<=4)===(rr<=4))) BM[s].push(rr*9+cc,(r+DG[i][0])*9+(c+DG[i][1]));
      for(d=1;;d++){ rr=r+d*D4[i][0]; cc=c+d*D4[i][1]; if(!inB(rr,cc)) break; RAY[s][i].push(rr*9+cc); }
    }
    for(i=0;i<8;i++){
      rr=r+NO[i][0]; cc=c+NO[i][1]; if(!inB(rr,cc)) continue;
      var leg=(Math.abs(NO[i][0])===2)?(r+NO[i][0]/2)*9+c:r*9+(c+NO[i][1]/2);
      NM[s].push(rr*9+cc,leg); NA[rr*9+cc].push(s,leg);
    }
    if(r>0) PMR[s].push(s-9);
    if(r<=4){ if(c>0) PMR[s].push(s-1); if(c<8) PMR[s].push(s+1); }
    if(r<9) PMB[s].push(s+9);
    if(r>=5){ if(c>0) PMB[s].push(s-1); if(c<8) PMB[s].push(s+1); }
  }
})();

/* ---------- 子力與位置分（紅方視角，第 0 列是敵方底線） ---------- */
var BASE=[0,0,220,220,450,1000,480,100];
var PST=[];
PST[K]=[0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0,
        0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,-25,-20,-25,0,0,0, 0,0,0,-15,-10,-15,0,0,0, 0,0,0,-5,0,-5,0,0,0];
PST[A]=[0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0,
        0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,-5,0,-5,0,0,0, 0,0,0,0,8,0,0,0,0, 0,0,0,0,0,0,0,0,0];
PST[B]=[0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0,
        0,0,-8,0,0,0,-8,0,0, 0,0,0,0,0,0,0,0,0, -5,0,0,0,8,0,0,0,-5, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0];
PST[N]=[-10,-5,0,0,-10,0,0,-5,-10,
          0,10,25,20,10,20,25,10,0,
         10,20,30,35,30,35,30,20,10,
         10,25,25,35,30,35,25,25,10,
          5,20,20,25,25,25,20,20,5,
          5,15,20,20,20,20,20,15,5,
          0,10,15,15,15,15,15,10,0,
          0,5,10,5,10,5,10,5,0,
         -5,0,5,0,-20,0,5,0,-5,
        -10,-15,0,-10,-10,-10,0,-15,-10];
PST[R]=[10,15,10,20,20,20,10,15,10,
        15,20,15,25,30,25,15,20,15,
        10,15,10,20,20,20,10,15,10,
        10,20,15,25,25,25,15,20,10,
        15,25,20,25,25,25,20,25,15,
        15,20,20,25,25,25,20,20,15,
         5,15,10,15,15,15,10,15,5,
        -5,10,5,15,10,15,5,10,-5,
         5,10,5,15,0,15,5,10,5,
       -10,5,0,10,0,10,0,5,-10];
PST[C]=[20,20,0,-10,-15,-10,0,20,20,
        10,10,0,-10,-10,-10,0,10,10,
         5,5,0,-5,10,-5,0,5,5,
         0,5,5,5,15,5,5,5,0,
         0,0,0,0,15,0,0,0,0,
        -5,0,5,0,15,0,5,0,-5,
         0,0,0,0,10,0,0,0,0,
         5,0,10,5,20,5,10,0,5,
         0,5,5,5,5,5,5,5,0,
         0,0,5,10,10,10,5,0,0];
PST[P]=[0,0,0,5,10,5,0,0,0,
        50,60,80,100,110,100,80,60,50,
        60,70,90,110,110,110,90,70,60,
        60,70,80,90,90,90,80,70,60,
        50,55,60,70,70,70,60,55,50,
        -5,0,5,0,15,0,5,0,-5,
        -5,0,-5,0,10,0,-5,0,-5,
        0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0];
var V=new Int32Array(15*90);   /* 紅子加分、黑子扣分，(p+7)*90+格 */
(function(){
  for(var t=1;t<=7;t++) for(var s=0;s<90;s++){
    var r=(s/9)|0, c=s%9, m=(9-r)*9+c;
    V[(t+7)*90+s]=BASE[t]+PST[t][s];
    V[(-t+7)*90+s]=-(BASE[t]+PST[t][m]);
  }
})();
var MVV=[0,100,2,2,4,9,5,2];

/* ---------- 局面 ---------- */
function Pos(fen){ this.b=new Int8Array(90); this.side=1; this.key=0; this.lock=0; this.ev=0; this.kr=-1; this.kb=-1; this.setFEN(fen||START); }
var FENCH={k:K,a:A,b:B,e:B,n:N,h:N,r:R,c:C,p:P};
Pos.prototype.setFEN=function(fen){
  var b=this.b, parts=fen.trim().split(/\s+/), rows=parts[0].split('/'), r,c,i,ch;
  b.fill(0);
  for(r=0;r<10;r++){ c=0; for(i=0;i<rows[r].length;i++){ ch=rows[r][i];
    if(ch>='1'&&ch<='9'){ c+=+ch; continue; }
    var t=FENCH[ch.toLowerCase()]; if(!t) throw new Error('FEN '+ch);
    b[r*9+c]=(ch===ch.toUpperCase())?t:-t; c++; } }
  this.side=(parts[1]==='b')?-1:1;
  this.rehash();
};
Pos.prototype.setBoard=function(arr,side){ for(var i=0;i<90;i++) this.b[i]=arr[i]; this.side=side; this.rehash(); };
Pos.prototype.rehash=function(){
  var b=this.b; this.key=0; this.lock=0; this.ev=0; this.kr=-1; this.kb=-1;
  for(var s=0;s<90;s++){ var p=b[s]; if(!p) continue; var z=(p+7)*90+s;
    this.key^=ZK[z]; this.lock^=ZL[z]; this.ev+=V[z];
    if(p===K) this.kr=s; else if(p===-K) this.kb=s; }
  if(this.side<0){ this.key^=SK; this.lock^=SL; }
};
Pos.prototype.fen=function(){
  var out=[], L=' kabnrcp';
  for(var r=0;r<10;r++){ var row='', e=0;
    for(var c=0;c<9;c++){ var p=this.b[r*9+c]; if(!p){ e++; continue; } if(e){ row+=e; e=0; }
      var ch=L[Math.abs(p)]; row+=(p>0)?ch.toUpperCase():ch; }
    if(e) row+=e; out.push(row); }
  return out.join('/')+' '+(this.side>0?'w':'b');
};
Pos.prototype.make=function(m){
  var f=m>>8, t=m&255, b=this.b, p=b[f], q=b[t], zf=(p+7)*90+f, zt=(p+7)*90+t;
  this.key^=ZK[zf]^ZK[zt]^SK; this.lock^=ZL[zf]^ZL[zt]^SL; this.ev+=V[zt]-V[zf];
  if(q){ var zq=(q+7)*90+t; this.key^=ZK[zq]; this.lock^=ZL[zq]; this.ev-=V[zq]; }
  b[t]=p; b[f]=0;
  if(p===K) this.kr=t; else if(p===-K) this.kb=t;
  this.side=-this.side;
  return q;
};
Pos.prototype.unmake=function(m,q){
  var f=m>>8, t=m&255, b=this.b, p=b[t], zf=(p+7)*90+f, zt=(p+7)*90+t;
  this.key^=ZK[zf]^ZK[zt]^SK; this.lock^=ZL[zf]^ZL[zt]^SL; this.ev-=V[zt]-V[zf];
  if(q){ var zq=(q+7)*90+t; this.key^=ZK[zq]; this.lock^=ZL[zq]; this.ev+=V[zq]; }
  b[f]=p; b[t]=q;
  if(p===K) this.kr=f; else if(p===-K) this.kb=f;
  this.side=-this.side;
};
/* by 這一方是不是攻擊得到 s 這一格（只拿來檢查將帥） */
Pos.prototype.attacked=function(s,by){
  var b=this.b, d, ray, i, q, n, r=(s/9)|0;
  for(d=0;d<4;d++){
    ray=RAY[s][d]; n=ray.length;
    for(i=0;i<n;i++){ q=b[ray[i]]; if(q) break; }
    if(i<n){
      if(q===by*R || (d<2 && q===by*K)) return true;
      for(i++;i<n;i++){ q=b[ray[i]]; if(q){ if(q===by*C) return true; break; } }
    }
  }
  var na=NA[s];
  for(i=0;i<na.length;i+=2) if(b[na[i]]===by*N && !b[na[i+1]]) return true;
  var c=s%9, pw=by*P;
  if(by>0){ if(r<9 && b[s+9]===pw) return true; if(r<=4){ if(c>0&&b[s-1]===pw) return true; if(c<8&&b[s+1]===pw) return true; } }
  else { if(r>0 && b[s-9]===pw) return true; if(r>=5){ if(c>0&&b[s-1]===pw) return true; if(c<8&&b[s+1]===pw) return true; } }
  return false;
};
Pos.prototype.inCheck=function(side){ var k=side>0?this.kr:this.kb; return k>=0 && this.attacked(k,-side); };
/* 產生走法（不檢查走完自己是不是被將） */
Pos.prototype.gen=function(out,caps){
  var b=this.b, s=this.side, f, p, i, t, q, d, ray, L;
  for(f=0;f<90;f++){
    p=b[f]*s; if(p<=0) continue;
    switch(p){
      case K: L=KM[f]; for(i=0;i<L.length;i++){ t=L[i]; q=b[t]*s; if(q<0||(!q&&!caps)) out.push(f<<8|t); } break;
      case A: L=AM[f]; for(i=0;i<L.length;i++){ t=L[i]; q=b[t]*s; if(q<0||(!q&&!caps)) out.push(f<<8|t); } break;
      case B: L=BM[f]; for(i=0;i<L.length;i+=2){ if(b[L[i+1]]) continue; t=L[i]; q=b[t]*s; if(q<0||(!q&&!caps)) out.push(f<<8|t); } break;
      case N: L=NM[f]; for(i=0;i<L.length;i+=2){ if(b[L[i+1]]) continue; t=L[i]; q=b[t]*s; if(q<0||(!q&&!caps)) out.push(f<<8|t); } break;
      case R: for(d=0;d<4;d++){ ray=RAY[f][d]; for(i=0;i<ray.length;i++){ t=ray[i]; q=b[t];
                if(!q){ if(!caps) out.push(f<<8|t); } else { if(q*s<0) out.push(f<<8|t); break; } } } break;
      case C: for(d=0;d<4;d++){ ray=RAY[f][d]; for(i=0;i<ray.length;i++){ t=ray[i]; if(b[t]) break; if(!caps) out.push(f<<8|t); }
                for(i++;i<ray.length;i++){ t=ray[i]; q=b[t]; if(q){ if(q*s<0) out.push(f<<8|t); break; } } } break;
      case P: L=(s>0)?PMR[f]:PMB[f]; for(i=0;i<L.length;i++){ t=L[i]; q=b[t]*s; if(q<0||(!q&&!caps)) out.push(f<<8|t); } break;
    }
  }
  return out;
};
Pos.prototype.legal=function(){
  var all=this.gen([],false), out=[], me=this.side;
  for(var i=0;i<all.length;i++){ var q=this.make(all[i]); if(!this.inCheck(me)) out.push(all[i]); this.unmake(all[i],q); }
  return out;
};
Pos.prototype.hasAttackers=function(side){
  for(var s=0;s<90;s++){ var t=this.b[s]*side; if(t===N||t===R||t===C||t===P) return true; }
  return false;
};
Pos.prototype.evaluate=function(){ return this.side*this.ev; };
Pos.prototype.perft=function(d){
  if(d===0) return 1;
  var ms=this.gen([],false), n=0, me=this.side;
  for(var i=0;i<ms.length;i++){ var q=this.make(ms[i]); if(!this.inCheck(me)) n+=this.perft(d-1); this.unmake(ms[i],q); }
  return n;
};

/* ---------- 中文棋譜 ---------- */
var RED_CH='帥仕相傌俥炮兵', BLK_CH='將士象馬車包卒', CN='一二三四五六七八九', FW='１２３４５６７８９';
function pieceChar(p){ return (p>0?RED_CH:BLK_CH)[Math.abs(p)-1]; }
function fileName(c,s){ return s>0?CN[8-c]:FW[c]; }
function moveName(b,m){
  var f=m>>8, t=m&255, p=b[f], s=p>0?1:-1, ty=Math.abs(p);
  var fr=(f/9)|0, fc=f%9, tr=(t/9)|0, tc=t%9, ch=pieceChar(p), head;
  var same=[]; for(var r=0;r<10;r++) if(b[r*9+fc]===p) same.push(r*9+fc);
  if(s<0) same.reverse();            /* 由前往後：紅方前面是上方，黑方前面是下方 */
  if(same.length>=2){
    var tags=same.length===2?'前後':same.length===3?'前中後':'一二三四五';
    head=tags[same.indexOf(f)]+ch;
  } else head=ch+fileName(fc,s);
  if(tr===fr) return head+'平'+fileName(tc,s);
  var fwd=s>0?(tr<fr):(tr>fr), dir=fwd?'進':'退';
  if(ty===N||ty===B||ty===A) return head+dir+fileName(tc,s);
  var n=Math.abs(tr-fr);
  return head+dir+(s>0?CN[n-1]:FW[n-1]);
}

/* ---------- 一盤棋：走子紀錄、悔棋、勝負判定 ---------- */
function Game(fen){
  this.pos=new Pos(fen||START); this.startFen=this.pos.fen();
  this.moves=[]; this.caps=[]; this.names=[]; this.checks=[];
  this.keys=[this.pos.key]; this.locks=[this.pos.lock]; this.lastCap=[0];
}
Game.prototype.legal=function(){ return this.pos.legal(); };
Game.prototype.isLegal=function(m){ return this.legal().indexOf(m)>=0; };
Game.prototype.play=function(m){
  var name=moveName(this.pos.b,m), q=this.pos.make(m);
  this.moves.push(m); this.caps.push(q); this.names.push(name);
  this.checks.push(this.pos.inCheck(this.pos.side));
  this.keys.push(this.pos.key); this.locks.push(this.pos.lock);
  this.lastCap.push(q?this.moves.length:this.lastCap[this.lastCap.length-1]);
  return q;
};
Game.prototype.undo=function(){
  if(!this.moves.length) return false;
  var m=this.moves.pop(), q=this.caps.pop();
  this.names.pop(); this.checks.pop(); this.keys.pop(); this.locks.pop(); this.lastCap.pop();
  this.pos.unmake(m,q); return true;
};
Game.prototype.ply=function(){ return this.moves.length; };
/* 回傳 null（還沒結束）或 {w: 1 紅勝 / -1 黑勝 / 0 和, why} */
Game.prototype.result=function(){
  var pos=this.pos, n=this.moves.length;
  if(!pos.legal().length) return {w:-pos.side, why:pos.inCheck(pos.side)?'mate':'stale'};
  var k=pos.key, l=pos.lock, idx=[];
  for(var i=this.lastCap[n]; i<=n; i++) if(this.keys[i]===k && this.locks[i]===l) idx.push(i);
  if(idx.length>=3){
    var from=idx[idx.length-3], allR=true, allB=true;
    for(var j=from;j<n;j++){
      var redMoved=(this.sideAt(j)>0);
      if(!this.checks[j]){ if(redMoved) allR=false; else allB=false; }
    }
    if(allR&&!allB) return {w:-1, why:'perp'};
    if(allB&&!allR) return {w:1, why:'perp'};
    return {w:0, why:'rep'};
  }
  if(n-this.lastCap[n]>=120) return {w:0, why:'n60'};
  if(!pos.hasAttackers(1)&&!pos.hasAttackers(-1)) return {w:0, why:'mat'};
  return null;
};
/* 第 j 步（從 0 算）是哪一方走的 */
Game.prototype.sideAt=function(j){ var first=(this.startFen.split(' ')[1]==='b')?-1:1; return (j%2===0)?first:-first; };
/* 這一步走下去會不會讓自己因為長將被判輸（給電腦避開用） */
Game.prototype.losesByRule=function(m){
  var me=this.pos.side; this.play(m); var r=this.result(); this.undo();
  return !!(r && r.w===-me);
};
Game.prototype.repKeys=function(){
  var from=this.lastCap[this.moves.length];
  return {k:Array.prototype.slice.call(this.keys,from), l:Array.prototype.slice.call(this.locks,from)};
};
var WHY={mate:'將死',stale:'困斃（沒有棋可走）',perp:'長將判負',rep:'重複局面，和棋',n60:'60 回合沒有吃子，和棋',
         mat:'雙方都沒有攻擊的子，和棋',resign:'認輸',time:'超時',agree:'雙方同意和棋',abort:'有人還沒走第一步就超時'};

/* ---------- 電腦 AI：迭代加深 + alpha-beta + 置換表 ---------- */
var TTN=1<<19, TTM=TTN-1;
function Searcher(){
  this.ttL=new Int32Array(TTN); this.ttM=new Int32Array(TTN); this.ttS=new Int16Array(TTN);
  this.ttD=new Int8Array(TTN); this.ttF=new Int8Array(TTN);
  this.hist=new Int32Array(90*90); this.kill=new Int32Array(256);
  this.stK=new Int32Array(2048); this.stL=new Int32Array(2048); this.sp=0;
}
Searcher.prototype.now=function(){ return Date.now(); };
Searcher.prototype.push=function(){ this.stK[this.sp]=this.pos.key; this.stL[this.sp]=this.pos.lock; this.sp++; };
Searcher.prototype.isRep=function(){
  var k=this.pos.key, l=this.pos.lock, lo=Math.max(0,this.sp-60);
  for(var i=this.sp-3;i>=lo;i-=2){ if(this.stK[i]===0&&this.stL[i]===0) return false; if(this.stK[i]===k&&this.stL[i]===l) return true; }
  return false;
};
Searcher.prototype.timeUp=function(){
  if((++this.nodes & 2047)===0 && this.canStop && this.now()>this.deadline) this.stop=true;
  return this.stop;
};
Searcher.prototype.order=function(ms,ttMove,ply){
  var b=this.pos.b, sc=new Array(ms.length), k1=this.kill[ply*2], k2=this.kill[ply*2+1];
  for(var i=0;i<ms.length;i++){
    var m=ms[i], f=m>>8, t=m&255, q=b[t];
    if(m===ttMove) sc[i]=1e9;
    else if(q) sc[i]=1e6+MVV[Math.abs(q)]*100-MVV[Math.abs(b[f])];
    else if(m===k1) sc[i]=9e5; else if(m===k2) sc[i]=8e5;
    else sc[i]=this.hist[f*90+t];
  }
  return sc;
};
function pick(ms,sc,i){
  var best=i; for(var j=i+1;j<ms.length;j++) if(sc[j]>sc[best]) best=j;
  if(best!==i){ var t=ms[i]; ms[i]=ms[best]; ms[best]=t; t=sc[i]; sc[i]=sc[best]; sc[best]=t; }
  return ms[i];
};
Searcher.prototype.quiesce=function(alpha,beta,ply){
  if(this.timeUp()) return 0;
  var pos=this.pos, me=pos.side, chk=pos.inCheck(me), best=-INF, stand=0;
  if(ply>=64) return pos.evaluate();
  if(!chk){ stand=pos.evaluate(); if(stand>=beta) return stand; if(stand>alpha) alpha=stand; best=stand; }
  var ms=pos.gen([],!chk), sc=this.order(ms,0,Math.min(ply,127)), legal=0;
  for(var i=0;i<ms.length;i++){
    var m=pick(ms,sc,i);
    if(!chk){ var q0=pos.b[m&255]; if(stand+BASE[Math.abs(q0)]+250<alpha && Math.abs(q0)!==K) continue; }
    var q=pos.make(m);
    if(pos.inCheck(me)){ pos.unmake(m,q); continue; }
    legal++;
    var s=-this.quiesce(-beta,-alpha,ply+1);
    pos.unmake(m,q);
    if(this.stop) return 0;
    if(s>best){ best=s; if(s>alpha){ alpha=s; if(s>=beta) break; } }
  }
  if(chk && !legal) return -MATE+ply;
  return best;
};
Searcher.prototype.negamax=function(depth,alpha,beta,ply,allowNull){
  var pos=this.pos, me=pos.side;
  if(ply>0){
    if(this.isRep()) return 0;
    var mb=MATE-ply; if(mb<beta){ beta=mb; if(alpha>=beta) return alpha; }
  }
  var chk=pos.inCheck(me);
  if(chk && ply<40) depth++;
  if(depth<=0) return this.useQ?this.quiesce(alpha,beta,ply):pos.evaluate();
  if(this.timeUp()) return 0;
  var ti=pos.key&TTM, ttMove=0, a0=alpha;
  if(this.ttL[ti]===pos.lock){
    ttMove=this.ttM[ti];
    if(ply>0 && this.ttD[ti]>=depth){
      var ts=this.ttS[ti]; if(ts>MATE-200) ts-=ply; else if(ts<-MATE+200) ts+=ply;
      var tf=this.ttF[ti];
      if(tf===0) return ts; if(tf===1 && ts>=beta) return ts; if(tf===2 && ts<=alpha) return ts;
    }
  }
  if(allowNull && !chk && depth>=3 && beta<MATE-200 && ply>0 && this.useQ && pos.hasAttackers(me) && pos.evaluate()>=beta){
    pos.side=-pos.side; pos.key^=SK; pos.lock^=SL;
    this.stK[this.sp]=0; this.stL[this.sp]=0; this.sp++;
    var ns=-this.negamax(depth-3,-beta,-beta+1,ply+1,false);
    this.sp--; pos.side=-pos.side; pos.key^=SK; pos.lock^=SL;
    if(this.stop) return 0;
    if(ns>=beta) return ns>=MATE-200?beta:ns;
  }
  var ms=pos.gen([],false), sc=this.order(ms,ttMove,Math.min(ply,127)), legal=0, best=-INF, bestM=0;
  for(var i=0;i<ms.length;i++){
    var m=pick(ms,sc,i), q=pos.make(m);
    if(pos.inCheck(me)){ pos.unmake(m,q); continue; }
    legal++; this.push();
    var s;
    if(legal===1) s=-this.negamax(depth-1,-beta,-alpha,ply+1,true);
    else {
      var red=(depth>=3 && legal>4 && !q && !chk && m!==this.kill[ply*2] && m!==this.kill[ply*2+1])?1:0;
      s=-this.negamax(depth-1-red,-alpha-1,-alpha,ply+1,true);
      if(s>alpha && red) s=-this.negamax(depth-1,-alpha-1,-alpha,ply+1,true);
      if(s>alpha && s<beta) s=-this.negamax(depth-1,-beta,-alpha,ply+1,true);
    }
    this.sp--; pos.unmake(m,q);
    if(this.stop) return 0;
    if(s>best){ best=s; bestM=m;
      if(s>alpha){ alpha=s;
        if(s>=beta){
          if(!q){ var kp=Math.min(ply,127)*2; if(this.kill[kp]!==m){ this.kill[kp+1]=this.kill[kp]; this.kill[kp]=m; }
                  this.hist[(m>>8)*90+(m&255)]+=depth*depth; }
          break;
        } } }
  }
  if(!legal) return -MATE+ply;          /* 象棋：沒棋可走就輸（將死、困斃都一樣） */
  var st=best; if(st>MATE-200) st+=ply; else if(st<-MATE+200) st-=ply;
  this.ttL[ti]=pos.lock; this.ttM[ti]=bestM; this.ttS[ti]=st; this.ttD[ti]=depth;
  this.ttF[ti]=(best>=beta)?1:(best<=a0)?2:0;
  return best;
};
/* opts: {depth, time, noise, q, banned:[m], rep:{k:[],l:[]}} */
Searcher.prototype.think=function(pos,opts){
  this.pos=pos; this.nodes=0; this.stop=false; this.canStop=false;
  this.useQ=opts.q!==false;
  var t0=this.now(); this.deadline=t0+(opts.time||1000);
  for(var h=0;h<this.hist.length;h++) this.hist[h]>>=2;
  this.kill.fill(0);
  this.sp=0;
  if(opts.rep){ var rk=opts.rep.k, rl=opts.rep.l; for(var r=0;r<rk.length-1&&r<1000;r++){ this.stK[this.sp]=rk[r]; this.stL[this.sp]=rl[r]; this.sp++; } }
  this.push();
  var me=pos.side, root=[], banned=opts.banned||[], all=pos.legal();
  for(var i=0;i<all.length;i++) if(banned.indexOf(all[i])<0) root.push(all[i]);
  if(!root.length) root=all;
  if(!root.length) return {move:0, score:-MATE, depth:0, nodes:0};
  if(root.length===1) return {move:root[0], score:0, depth:0, nodes:0};
  var maxD=opts.depth||64, bestM=root[0], bestS=-INF, depthDone=0, d, j, m, q, s;
  if(opts.noise){
    /* 低等級：每一步都完整算分數，再加上亂數，故意下得比較隨便 */
    var scores=[];
    for(j=0;j<root.length;j++){
      m=root[j]; q=pos.make(m); this.push();
      s=(maxD<=1)?(this.useQ?-this.quiesce(-INF,INF,1):-pos.evaluate()):-this.negamax(maxD-1,-INF,INF,1,true);
      this.sp--; pos.unmake(m,q);
      if(Math.abs(s)<MATE-200) s+=Math.round((Math.random()*2-1)*opts.noise);
      scores.push(s);
      if(s>bestS){ bestS=s; bestM=m; }
    }
    return {move:bestM, score:bestS, depth:maxD, nodes:this.nodes};
  }
  for(d=1;d<=maxD;d++){
    this.canStop=d>1;
    var alpha=-INF, beta=INF, iterBest=0, iterS=-INF, ok=true;
    for(j=0;j<root.length;j++){
      m=root[j]; q=pos.make(m); this.push();
      if(j===0) s=-this.negamax(d-1,-beta,-alpha,1,true);
      else { s=-this.negamax(d-1,-alpha-1,-alpha,1,true); if(s>alpha && !this.stop) s=-this.negamax(d-1,-beta,-alpha,1,true); }
      this.sp--; pos.unmake(m,q);
      if(this.stop){ ok=false; break; }
      if(s>iterS){ iterS=s; iterBest=m; if(s>alpha) alpha=s; }
    }
    if(!ok) break;
    bestM=iterBest; bestS=iterS; depthDone=d;
    var bi=root.indexOf(bestM); root.splice(bi,1); root.unshift(bestM);
    if(Math.abs(bestS)>MATE-200) break;
    if(this.now()-t0>(opts.time||1000)*0.45) break;
  }
  return {move:bestM, score:bestS, depth:depthDone, nodes:this.nodes};
};

/* 開局小棋譜：讓中高等級的電腦開局有變化（座標：列*9+行） */
function mv(fr,fc,tr,tc){ return (fr*9+fc)<<8|(tr*9+tc); }
var BOOK={
  '':[mv(7,7,7,4),mv(7,7,7,4),mv(7,1,7,4),mv(9,7,7,6),mv(6,2,5,2),mv(9,6,7,4)],
};
(function(){
  var C2=mv(7,7,7,4), C8=mv(7,1,7,4), N2=mv(9,7,7,6), P7=mv(6,2,5,2), B3=mv(9,6,7,4);
  var n8=mv(0,7,2,6), n2=mv(0,1,2,2), c8=mv(2,7,2,4), c2=mv(2,1,2,4), p7=mv(3,6,4,6), p3=mv(3,2,4,2);
  BOOK[''+C2]=[n8,n8,n2,c8,c2];
  BOOK[''+C8]=[n2,n2,n8,c2];
  BOOK[''+N2]=[p7,n8,p3];
  BOOK[''+P7]=[p7,n8,p3];
  BOOK[''+B3]=[p7,n8,c2];
  BOOK[C2+','+n8]=[N2,mv(9,1,7,2),mv(6,6,5,6)];
  BOOK[C2+','+n2]=[N2,mv(9,1,7,2)];
  BOOK[C2+','+c8]=[N2,mv(9,1,7,2)];
  BOOK[C2+','+n8+','+N2]=[mv(0,8,0,7),p7,n2];
})();
function bookMove(game){
  if(game.startFen!==START || game.moves.length>3) return 0;
  var list=BOOK[game.moves.join(',')]; if(!list) return 0;
  var legal=game.legal(), ok=list.filter(function(m){ return legal.indexOf(m)>=0; });
  return ok.length?ok[(Math.random()*ok.length)|0]:0;
}
var LEVELS=[
  null,
  {name:'入門', depth:1, q:false, noise:160, book:false},
  {name:'初級', depth:2, q:true,  noise:70,  book:false},
  {name:'中級', depth:4, q:true,  noise:25,  book:true},
  {name:'高級', depth:64, time:1500, book:true},
  {name:'大師', depth:64, time:4000, book:true}
];

var API={K:K,A:A,B:B,N:N,R:R,C:C,P:P,MATE:MATE,START:START,Pos:Pos,Game:Game,Searcher:Searcher,
  moveName:moveName,pieceChar:pieceChar,fileName:fileName,WHY:WHY,LEVELS:LEVELS,bookMove:bookMove,mv:mv};

/* Web Worker：收到局面就思考 */
if(typeof importScripts==='function' && typeof document==='undefined' && typeof module==='undefined'){
  var S=null;
  self.onmessage=function(e){
    var d=e.data; if(!S) S=new Searcher();
    var pos=new Pos(); pos.setBoard(d.board,d.side);
    var r=S.think(pos,d.opts); r.id=d.id; self.postMessage(r);
  };
}
root.XQ=API;
if(typeof module!=='undefined' && module.exports) module.exports=API;
})(typeof self!=='undefined'?self:(typeof window!=='undefined'?window:globalThis));
