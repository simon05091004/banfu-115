/* 西洋棋：規則（王車易位、吃過路兵、升變）、勝負（將死、逼和、50 回合、三次重複、子力不足）、中文記譜、電腦 AI。
   同一份檔案給三個地方用：主畫面（window.CHESS）、電腦思考的 Web Worker、node 測試（module.exports）。
   內部用 0x88 棋盤：格子 = 列*16 + 行，第 0 列是第 8 橫列（黑方底線，畫面最上面）。白子正數、黑子負數：
   1 兵 2 馬 3 象 4 車 5 后 6 王。白方先走。
   連線、存檔用的動作編碼：起點64*64 + 終點64 + 升變*4096（升變 0 沒有、1 后、2 車、3 象、4 馬），格子64 = 列*8 + 行。 */
(function(root){
'use strict';
var P=1, N=2, B=3, R=4, Q=5, K=6;
var NAMES=['', '兵', '馬', '象', '車', '后', '王'];
var GLYPH=['', '♟︎', '♞︎', '♝︎', '♜︎', '♛︎', '♚︎'];
var FILES='abcdefgh';
var START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
var WHY={mate:'將死', stale:'逼和（輪到的人沒有棋可以走，也沒有被將軍）', fifty:'50 回合沒有吃子也沒有動兵', rep:'同一個局面出現三次', mat:'雙方都不夠子力將死對方'};
var LEVELS=[null,
  {name:'入門', desc:'剛學會走法', depth:1, noise:260},
  {name:'初級', desc:'會吃子、會躲', depth:3, noise:40},
  {name:'中級', desc:'會想好幾步', depth:4, time:700},
  {name:'高級', desc:'想 1.5 秒，很強', depth:64, time:1500},
  {name:'大師', desc:'想 3 秒，非常難贏', depth:64, time:3000}];
var N_OFF=[-33,-31,-18,-14,14,18,31,33], B_OFF=[-17,-15,15,17], R_OFF=[-16,-1,1,16], K_OFF=[-17,-16,-15,-1,1,15,16,17];
var VAL=[0,100,320,330,500,900,0];
/* 簡化版位置分（白方視角，index = 列*8+行，第 0 列是第 8 橫列） */
var PST=[null,
 [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
 [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
 [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
 [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
 [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
 [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20]];
var KEND=[-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

function to64(s){ return (s>>4)*8+(s&7); }
function to88(i){ return ((i>>3)<<4)+(i&7); }
function sqName(s){ return FILES[s&7]+(8-(s>>4)); }
/* 內部走法：from | to<<7 | promo<<14 | flag<<17（flag：1 吃子、2 吃過路兵、3 王車易位、4 兵走兩格） */
function mv(f,t,pr,fl){ return f|(t<<7)|(pr<<14)|(fl<<17); }
function mFrom(m){ return m&127; } function mTo(m){ return (m>>7)&127; } function mPro(m){ return (m>>14)&7; } function mFlag(m){ return (m>>17)&7; }

/* Zobrist：兩個 32 位元雜湊 */
var ZR=(function(){ var s=1234567; return function(){ s=(Math.imul(s,1103515245)+12345)|0; var a=s>>>0; s=(Math.imul(s,1103515245)+12345)|0; return (a^(s<<7))|0; }; })();
var ZP1=[], ZP2=[], i;
for(i=0;i<13*128;i++){ ZP1.push(ZR()); ZP2.push(ZR()); }
var ZS1=ZR(), ZS2=ZR(), ZC1=[], ZC2=[], ZE1=[], ZE2=[];
for(i=0;i<16;i++){ ZC1.push(ZR()); ZC2.push(ZR()); }
for(i=0;i<8;i++){ ZE1.push(ZR()); ZE2.push(ZR()); }
function zi(p,s){ return (p+6)*128+s; }

function Pos(){ this.b=new Int8Array(128); this.turn=1; this.castle=0; this.ep=-1; this.half=0; this.full=1; this.kw=0; this.kb=0; this.h1=0; this.h2=0; this.stack=[]; }
Pos.prototype.setFen=function(fen){
  var f=fen.trim().split(/\s+/), rows=f[0].split('/'), r, c, k;
  this.b.fill(0);
  for(r=0;r<8;r++){ c=0; for(k=0;k<rows[r].length;k++){ var ch=rows[r][k];
    if(/[1-8]/.test(ch)){ c+=+ch; continue; }
    var t='pnbrqk'.indexOf(ch.toLowerCase())+1, s=r*16+c; this.b[s]=ch===ch.toUpperCase()?t:-t;
    if(t===K){ if(ch==='K') this.kw=s; else this.kb=s; } c++; } }
  this.turn=f[1]==='b'?-1:1; this.castle=0;
  if(f[2] && f[2]!=='-'){ if(f[2].indexOf('K')>=0) this.castle|=1; if(f[2].indexOf('Q')>=0) this.castle|=2; if(f[2].indexOf('k')>=0) this.castle|=4; if(f[2].indexOf('q')>=0) this.castle|=8; }
  this.ep=(f[3] && f[3]!=='-')?((8-(+f[3][1]))*16+FILES.indexOf(f[3][0])):-1;
  this.half=+(f[4]||0); this.full=+(f[5]||1); this.stack=[];
  this.rehash(); return this;
};
Pos.prototype.rehash=function(){
  var h1=0, h2=0;
  for(var s=0;s<128;s++){ if(s&0x88) { s+=7; continue; } var p=this.b[s]; if(p){ h1^=ZP1[zi(p,s)]; h2^=ZP2[zi(p,s)]; } }
  if(this.turn<0){ h1^=ZS1; h2^=ZS2; } h1^=ZC1[this.castle]; h2^=ZC2[this.castle]; if(this.ep>=0){ h1^=ZE1[this.ep&7]; h2^=ZE2[this.ep&7]; }
  this.h1=h1; this.h2=h2;
};
Pos.prototype.fen=function(){
  var out=[], r, c;
  for(r=0;r<8;r++){ var row='', e=0; for(c=0;c<8;c++){ var p=this.b[r*16+c]; if(!p){ e++; continue; } if(e){ row+=e; e=0; } var ch='pnbrqk'[Math.abs(p)-1]; row+=p>0?ch.toUpperCase():ch; } if(e) row+=e; out.push(row); }
  var cs=(this.castle&1?'K':'')+(this.castle&2?'Q':'')+(this.castle&4?'k':'')+(this.castle&8?'q':'');
  return out.join('/')+' '+(this.turn>0?'w':'b')+' '+(cs||'-')+' '+(this.ep>=0?sqName(this.ep):'-')+' '+this.half+' '+this.full;
};
Pos.prototype.clone=function(){ var p=new Pos(); p.b.set(this.b); p.turn=this.turn; p.castle=this.castle; p.ep=this.ep; p.half=this.half; p.full=this.full; p.kw=this.kw; p.kb=this.kb; p.h1=this.h1; p.h2=this.h2; return p; };
/* by 這一方有沒有子在攻擊 sq */
Pos.prototype.attacked=function(sq,by){
  var b=this.b, k, t, s;
  var pd=by>0?16:-16;  /* 白兵在下面往上吃：白兵在 sq+15、sq+17 */
  t=sq+pd-1; if(!(t&0x88) && b[t]===by*P) return true;
  t=sq+pd+1; if(!(t&0x88) && b[t]===by*P) return true;
  for(k=0;k<8;k++){ t=sq+N_OFF[k]; if(!(t&0x88) && b[t]===by*N) return true; }
  for(k=0;k<8;k++){ t=sq+K_OFF[k]; if(!(t&0x88) && b[t]===by*K) return true; }
  for(k=0;k<4;k++){ var d=B_OFF[k]; for(s=sq+d;!(s&0x88);s+=d){ var p=b[s]; if(!p) continue; if(p===by*B||p===by*Q) return true; break; } }
  for(k=0;k<4;k++){ d=R_OFF[k]; for(s=sq+d;!(s&0x88);s+=d){ p=b[s]; if(!p) continue; if(p===by*R||p===by*Q) return true; break; } }
  return false;
};
Pos.prototype.inCheck=function(side){ side=side||this.turn; return this.attacked(side>0?this.kw:this.kb,-side); };
/* 產生（偽）合法走法；capsOnly 只要吃子和升變 */
Pos.prototype.gen=function(capsOnly){
  var b=this.b, us=this.turn, out=[], s, k, t, p, a, d;
  var fwd=us>0?-16:16, startRow=us>0?6:1, promoRow=us>0?0:7;
  for(s=0;s<128;s++){
    if(s&0x88){ s+=7; continue; }
    p=b[s]; if(!p || (p>0)!==(us>0)) continue; a=p>0?p:-p;
    if(a===P){
      t=s+fwd;
      if(!(t&0x88) && !b[t]){
        if((t>>4)===promoRow){ out.push(mv(s,t,Q,0),mv(s,t,R,0),mv(s,t,B,0),mv(s,t,N,0)); }
        else if(!capsOnly){ out.push(mv(s,t,0,0)); if((s>>4)===startRow && !b[t+fwd]) out.push(mv(s,t+fwd,0,4)); }
      }
      for(k=-1;k<=1;k+=2){ t=s+fwd+k; if(t&0x88) continue;
        if(b[t] && (b[t]>0)!==(us>0)){ if((t>>4)===promoRow) out.push(mv(s,t,Q,1),mv(s,t,R,1),mv(s,t,B,1),mv(s,t,N,1)); else out.push(mv(s,t,0,1)); }
        else if(t===this.ep) out.push(mv(s,t,0,2)); }
      continue;
    }
    if(a===N||a===K){ var offs=a===N?N_OFF:K_OFF;
      for(k=0;k<8;k++){ t=s+offs[k]; if(t&0x88) continue; var q=b[t];
        if(!q){ if(!capsOnly) out.push(mv(s,t,0,0)); } else if((q>0)!==(us>0)) out.push(mv(s,t,0,1)); }
      if(a===K && !capsOnly) this.genCastle(s,out);
      continue;
    }
    var dirs=a===B?B_OFF:a===R?R_OFF:K_OFF;
    for(k=0;k<dirs.length;k++){ d=dirs[k];
      for(t=s+d;!(t&0x88);t+=d){ var q2=b[t];
        if(!q2){ if(!capsOnly) out.push(mv(s,t,0,0)); continue; }
        if((q2>0)!==(us>0)) out.push(mv(s,t,0,1)); break; } }
  }
  return out;
};
Pos.prototype.genCastle=function(s,out){
  var b=this.b, us=this.turn;
  if(us>0 && s===0x74){
    if((this.castle&1) && !b[0x75] && !b[0x76] && b[0x77]===R && !this.attacked(0x74,-1) && !this.attacked(0x75,-1) && !this.attacked(0x76,-1)) out.push(mv(0x74,0x76,0,3));
    if((this.castle&2) && !b[0x73] && !b[0x72] && !b[0x71] && b[0x70]===R && !this.attacked(0x74,-1) && !this.attacked(0x73,-1) && !this.attacked(0x72,-1)) out.push(mv(0x74,0x72,0,3));
  } else if(us<0 && s===0x04){
    if((this.castle&4) && !b[0x05] && !b[0x06] && b[0x07]===-R && !this.attacked(0x04,1) && !this.attacked(0x05,1) && !this.attacked(0x06,1)) out.push(mv(0x04,0x06,0,3));
    if((this.castle&8) && !b[0x03] && !b[0x02] && !b[0x01] && b[0x00]===-R && !this.attacked(0x04,1) && !this.attacked(0x03,1) && !this.attacked(0x02,1)) out.push(mv(0x04,0x02,0,3));
  }
};
var CASTLE_MASK=new Int8Array(128).fill(15);
CASTLE_MASK[0x74]=15&~3; CASTLE_MASK[0x77]=15&~1; CASTLE_MASK[0x70]=15&~2; CASTLE_MASK[0x04]=15&~12; CASTLE_MASK[0x07]=15&~4; CASTLE_MASK[0x00]=15&~8;
Pos.prototype.setSq=function(s,p){ var o=this.b[s]; if(o){ this.h1^=ZP1[zi(o,s)]; this.h2^=ZP2[zi(o,s)]; } this.b[s]=p; if(p){ this.h1^=ZP1[zi(p,s)]; this.h2^=ZP2[zi(p,s)]; } };
/* 走一步；回傳被吃的子（0 沒吃） */
Pos.prototype.make=function(m){
  var f=mFrom(m), t=mTo(m), pr=mPro(m), fl=mFlag(m), b=this.b, p=b[f], us=this.turn, cap=b[t];
  this.stack.push([cap, this.castle, this.ep, this.half, this.h1, this.h2, this.kw, this.kb]);
  this.h1^=ZC1[this.castle]; this.h2^=ZC2[this.castle]; if(this.ep>=0){ this.h1^=ZE1[this.ep&7]; this.h2^=ZE2[this.ep&7]; }
  if(fl===2){ var cs=t+(us>0?16:-16); cap=b[cs]; this.setSq(cs,0); this.stack[this.stack.length-1][0]=0; this.stack[this.stack.length-1].push(cs,cap); }
  this.setSq(t,pr?us*pr:p); this.setSq(f,0);
  if(fl===3){ if(t===0x76){ this.setSq(0x75,R); this.setSq(0x77,0); } else if(t===0x72){ this.setSq(0x73,R); this.setSq(0x70,0); }
    else if(t===0x06){ this.setSq(0x05,-R); this.setSq(0x07,0); } else if(t===0x02){ this.setSq(0x03,-R); this.setSq(0x00,0); } }
  if(p===K) this.kw=t; else if(p===-K) this.kb=t;
  this.castle&=CASTLE_MASK[f]&CASTLE_MASK[t];
  this.ep=(fl===4)?(f+t)>>1:-1;
  this.half=(Math.abs(p)===P||cap)?0:this.half+1;
  if(us<0) this.full++;
  this.turn=-us; this.h1^=ZS1; this.h2^=ZS2;
  this.h1^=ZC1[this.castle]; this.h2^=ZC2[this.castle]; if(this.ep>=0){ this.h1^=ZE1[this.ep&7]; this.h2^=ZE2[this.ep&7]; }
  return cap;
};
Pos.prototype.unmake=function(m){
  var f=mFrom(m), t=mTo(m), pr=mPro(m), fl=mFlag(m), b=this.b, u=this.stack.pop();
  this.turn=-this.turn; var us=this.turn;
  if(us<0) this.full--;
  var moved=pr?us*P:b[t];
  b[f]=moved; b[t]=u[0];
  if(fl===2){ b[u[8]]=u[9]; }
  if(fl===3){ if(t===0x76){ b[0x77]=R; b[0x75]=0; } else if(t===0x72){ b[0x70]=R; b[0x73]=0; }
    else if(t===0x06){ b[0x07]=-R; b[0x05]=0; } else if(t===0x02){ b[0x00]=-R; b[0x03]=0; } }
  this.castle=u[1]; this.ep=u[2]; this.half=u[3]; this.h1=u[4]; this.h2=u[5]; this.kw=u[6]; this.kb=u[7];
};
Pos.prototype.legal=function(){ var out=[], L=this.gen(false), us=this.turn; for(var k=0;k<L.length;k++){ this.make(L[k]); if(!this.attacked(us>0?this.kw:this.kb,-us)) out.push(L[k]); this.unmake(L[k]); } return out; };
Pos.prototype.perft=function(d){ if(d===0) return 1; var L=this.gen(false), n=0, us=this.turn; for(var k=0;k<L.length;k++){ this.make(L[k]); if(!this.attacked(us>0?this.kw:this.kb,-us)) n+=d===1?1:this.perft(d-1); this.unmake(L[k]); } return n; };
/* 子力不足：只剩王、王＋一個馬或象、或雙方各一個同色格的象 */
Pos.prototype.insufficient=function(){
  var minors=[], s;
  for(s=0;s<128;s++){ if(s&0x88){ s+=7; continue; } var p=this.b[s], a=p>0?p:-p; if(!p||a===K) continue; if(a===N||a===B) minors.push([a,((s>>4)+(s&7))&1]); else return false; }
  if(minors.length<=1) return true;
  if(minors.length===2 && minors[0][0]===B && minors[1][0]===B && minors[0][1]===minors[1][1]) return true;
  return false;
};
function evaluate(pos){
  var b=pos.b, s=0, mat=0, mw=0, mb=0, s2, i64, p, a;
  for(s2=0;s2<128;s2++){ if(s2&0x88){ s2+=7; continue; } p=b[s2]; if(!p) continue; a=p>0?p:-p; if(a!==K){ if(a!==P) mat+=VAL[a]; if(p>0) mw+=VAL[a]; else mb+=VAL[a]; } }
  var endgame=mat<=2600;
  for(s2=0;s2<128;s2++){ if(s2&0x88){ s2+=7; continue; } p=b[s2]; if(!p) continue; a=p>0?p:-p;
    i64=p>0?to64(s2):(7-(s2>>4))*8+(s2&7);
    var v=VAL[a]+(a===K&&endgame?KEND[i64]:PST[a][i64]);
    s+=p>0?v:-v; }
  /* 殘局收官：多很多子的一方，把對方的王趕到邊邊、自己的王靠過去，才將得死 */
  if(endgame && Math.abs(mw-mb)>=300){
    var strong=mw>mb?1:-1, ek=strong>0?pos.kb:pos.kw, ok2=strong>0?pos.kw:pos.kb;
    var er=ek>>4, ec=ek&7, cd=Math.max(3-er,er-4)+Math.max(3-ec,ec-4), kd=Math.abs(er-(ok2>>4))+Math.abs(ec-(ok2&7));
    s+=strong*(cd*10+(14-kd)*4);
  }
  return s*pos.turn;
}

/* ---------------- 一盤棋 ---------------- */
function Game(fen){ this.start=fen||START; this.pos=new Pos().setFen(this.start); this.moves=[]; this.names=[]; this.caps=[]; this.keys=[this.pos.h1+':'+this.pos.h2]; }
Game.prototype.legal=function(){ return this.pos.legal(); };
Game.prototype.isLegal=function(m){ return this.legal().indexOf(m)>=0; };
Game.prototype.play=function(m){
  var nm=moveName(this.pos,m), cap=this.pos.make(m);
  var chk=this.pos.inCheck(), noMoves=!this.pos.legal().length;
  this.moves.push(m); this.caps.push(cap); this.names.push(nm+(chk?(noMoves?'　將死':'　將軍'):''));
  this.keys.push(this.pos.h1+':'+this.pos.h2);
  return cap;
};
Game.prototype.undo=function(){ if(!this.moves.length) return; var m=this.moves.pop(); this.pos.unmake(m); this.names.pop(); this.caps.pop(); this.keys.pop(); };
Game.prototype.inCheck=function(){ return this.pos.inCheck(); };
Game.prototype.result=function(){
  var L=this.pos.legal();
  if(!L.length) return this.pos.inCheck()?{w:-this.pos.turn, why:'mate'}:{w:0, why:'stale'};
  if(this.pos.half>=100) return {w:0, why:'fifty'};
  var k=this.keys[this.keys.length-1], n=0; for(var j=0;j<this.keys.length;j++) if(this.keys[j]===k) n++;
  if(n>=3) return {w:0, why:'rep'};
  if(this.pos.insufficient()) return {w:0, why:'mat'};
  return null;
};
Game.prototype.fromCode=function(code){ var L=this.legal(); for(var k=0;k<L.length;k++) if(encode(L[k])===code) return L[k]; return -1; };
function encode(m){ var pr=mPro(m); return to64(mFrom(m))*64+to64(mTo(m))+(pr?[0,0,4,3,2,1][pr]*4096:0); }
/* 中文記譜：「馬 g1→f3」、「兵 e4×d5」、「王車易位（短）」、「兵 e7→e8 升后」 */
function moveName(pos,m){
  var f=mFrom(m), t=mTo(m), fl=mFlag(m), pr=mPro(m), p=pos.b[f], a=p>0?p:-p;
  if(fl===3) return (t&7)===6?'王車易位（短）':'王車易位（長）';
  return NAMES[a]+' '+sqName(f)+((fl===1||fl===2)?'×':'→')+sqName(t)+(pr?' 升'+NAMES[pr]:'')+(fl===2?'（吃過路兵）':'');
}

/* ---------------- 電腦 ---------------- */
var MATE=100000, TT_SIZE=1<<19, TT_MASK=TT_SIZE-1;
function Searcher(){ this.tk1=new Int32Array(TT_SIZE); this.tk2=new Int32Array(TT_SIZE); this.tm=new Int32Array(TT_SIZE); this.tv=new Int32Array(TT_SIZE); this.td=new Int8Array(TT_SIZE).fill(-1); this.tf=new Int8Array(TT_SIZE); this.killers=[]; this.hist=new Int32Array(128*128); }
Searcher.prototype.order=function(pos,L,ttm,ply){
  var b=pos.b, ks=this.killers[ply]||[], sc=new Array(L.length);
  for(var k=0;k<L.length;k++){ var m=L[k], s=0, fl=mFlag(m);
    if(m===ttm) s=1e9;
    else if(fl===1||fl===2){ var v=Math.abs(b[mTo(m)])||1, a=Math.abs(b[mFrom(m)]); s=1e8+VAL[v]*10-VAL[a]; }
    else if(mPro(m)) s=9e7+mPro(m);
    else if(m===ks[0]) s=8e7; else if(m===ks[1]) s=7e7;
    else s=this.hist[(mFrom(m)<<7)|mTo(m)];
    sc[k]=s; }
  var idx=L.map(function(_,i){ return i; }).sort(function(x,y){ return sc[y]-sc[x]; });
  return idx.map(function(i){ return L[i]; });
};
Searcher.prototype.quies=function(pos,alpha,beta,ply){
  if((++this.nodes&2047)===0 && Date.now()>this.deadline) this.stop=true;
  var stand=evaluate(pos); if(stand>=beta) return stand; if(stand>alpha) alpha=stand;
  if(ply>this.maxPly) return stand;
  var L=this.order(pos,pos.gen(true),0,ply), us=pos.turn;
  for(var k=0;k<L.length;k++){ var m=L[k];
    pos.make(m); if(pos.attacked(us>0?pos.kw:pos.kb,-us)){ pos.unmake(m); continue; }
    var v=-this.quies(pos,-beta,-alpha,ply+1); pos.unmake(m);
    if(this.stop) return 0;
    if(v>=beta) return v; if(v>alpha) alpha=v; }
  return alpha;
};
Searcher.prototype.search=function(pos,depth,alpha,beta,ply){
  if((++this.nodes&2047)===0 && Date.now()>this.deadline) this.stop=true;
  if(this.stop) return 0;
  if(ply>0){
    if(pos.half>=100) return 0;
    /* 同一方要走的同一個局面以前出現過 → 當作和棋（避免繞圈） */
    var key=pos.h1+':'+pos.h2; for(var j=this.path.length-3;j>=0 && j>=this.path.length-1-pos.half;j-=2) if(this.path[j]===key) return 0;
  }
  var inChk=pos.inCheck(); if(inChk) depth++;
  if(depth<=0) return this.quies(pos,alpha,beta,ply);
  var idx=pos.h1&TT_MASK, ttm=0;
  if(this.tk1[idx]===pos.h1 && this.tk2[idx]===pos.h2){ ttm=this.tm[idx];
    if(ply>0 && this.td[idx]>=depth){ var tv=this.tv[idx], tf=this.tf[idx]; if(tf===0||(tf===1&&tv>=beta)||(tf===2&&tv<=alpha)) return tv; } }
  var L=this.order(pos,pos.gen(false),ttm,ply), us=pos.turn, best=-MATE-1, bestM=0, a0=alpha, legal=0;
  for(var k=0;k<L.length;k++){ var m=L[k];
    pos.make(m); if(pos.attacked(us>0?pos.kw:pos.kb,-us)){ pos.unmake(m); continue; }
    legal++; this.path.push(pos.h1+':'+pos.h2);
    /* 有加亂數的等級：根節點每一步都要算出準確分數再加亂數（用剪枝後的上限加亂數會一直往後挑） */
    var lo=(ply===0 && this.noise)?-MATE-1:alpha;
    var v=-this.search(pos,depth-1,-beta,-lo,ply+1);
    this.path.pop(); pos.unmake(m);
    if(this.stop) return 0;
    if(ply===0 && this.noise) v+=(this.rnd()*this.noise)|0;
    if(ply===0 && this.banned && this.banned.indexOf(m)>=0) v-=5000;
    if(v>best){ best=v; bestM=m; if(ply===0) this.rootBest=m; }
    if(v>alpha) alpha=v;
    if(alpha>=beta){ if(!mFlag(m)&&!mPro(m)){ var kl=this.killers[ply]||(this.killers[ply]=[0,0]); if(kl[0]!==m){ kl[1]=kl[0]; kl[0]=m; } this.hist[(mFrom(m)<<7)|mTo(m)]+=depth*depth; } break; }
  }
  if(!legal) return inChk?-MATE+ply:0;
  this.tk1[idx]=pos.h1; this.tk2[idx]=pos.h2; this.tm[idx]=bestM; this.tv[idx]=best; this.td[idx]=depth; this.tf[idx]=best<=a0?2:best>=beta?1:0;
  return best;
};
/* 想一步：opts.depth、opts.time、opts.noise；hist 是這盤棋到現在的局面（避免、判斷重複） */
Searcher.prototype.think=function(fen,opts,hist){
  var pos=new Pos().setFen(fen), L=pos.legal();
  if(!L.length) return {move:0};
  this.nodes=0; this.stop=false; this.deadline=Date.now()+(opts.time||60000); this.maxPly=64; this.noise=opts.noise||0; this.killers=[];
  var s=opts.seed!=null?opts.seed:(Math.random()*1e9)|0; this.rnd=function(){ s=(s+0x6D2B79F5)|0; var t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; };
  this.path=(hist||[]).slice(); this.path.push(pos.h1+':'+pos.h2);
  this.banned=null;
  var best=L[0], maxD=opts.depth||64, score=0;
  for(var d=1;d<=maxD;d++){
    this.rootBest=0; var v=this.search(pos,d,-MATE-1,MATE+1,0);
    if(this.stop){ if(this.rootBest && d>1) best=this.rootBest; break; }
    if(this.rootBest) best=this.rootBest; score=v;
    if(Math.abs(v)>MATE-100) break;
    if(Date.now()>this.deadline) break;
  }
  return {move:best, code:encode(best), score:score, nodes:this.nodes, depth:d};
};
var S1=null;
/* 電腦下一步（回傳動作編碼）：st = {fen, hist}，lv 1–5 */
function ai(st,lv,o){
  var L=LEVELS[lv]||LEVELS[3], S=S1||(S1=new Searcher());
  var r=S.think(st.fen,{depth:(o&&o.depth)||L.depth, time:(o&&o.time)||L.time||20000, noise:L.noise, seed:o&&o.seed},st.hist);
  return r.move?r.code:-1;
}

var API={P:P,N:N,B:B,R:R,Q:Q,K:K, NAMES:NAMES, GLYPH:GLYPH, START:START, WHY:WHY, LEVELS:LEVELS, Pos:Pos, Game:Game, Searcher:Searcher,
  encode:encode, moveName:moveName, sqName:sqName, to64:to64, to88:to88, mFrom:mFrom, mTo:mTo, mPro:mPro, mFlag:mFlag, evaluate:evaluate, ai:ai};
root.CHESS=API;
if(typeof module!=='undefined' && module.exports) module.exports=API;
/* 在 Web Worker 裡：收到局面就想一步回傳 */
if(typeof importScripts==='function' && typeof document==='undefined' && typeof module==='undefined'){
  self.onmessage=function(e){ var d=e.data; var m=ai(d.st,d.lv,d.o); self.postMessage({id:d.id, m:m}); };
}
})(typeof self!=='undefined'?self:(typeof window!=='undefined'?window:globalThis));
