/* 圍棋（9 路）：規則、數地、記譜、電腦 AI。
   同一份檔案給三個地方用：主畫面（window.GO）、電腦思考的 Web Worker、node 測試（module.exports）。
   棋盤 9×9，格子索引 = 列*9 + 行（第 0 列在最上面），81 = 虛手（停一手）。黑子 1、白子 -1，黑先。
   - 一塊棋旁邊的空點叫「氣」，氣被對方全部堵住就被提走。
   - 不能下在沒有氣的地方（自殺），除非這一手可以提掉對方的子。
   - 不能讓棋盤變回以前出現過的樣子（打劫：要先在別的地方下一手才能提回來）。
   兩種玩法（md）：
   - 'cap' 吃子棋：先吃到 target 顆（5 顆）對方的子就贏。雙方連續虛手：吃得多的贏，一樣多算和棋。
   - 'area' 正規：雙方連續虛手就結束，用數子法：自己的子＋只被自己圍住的空點，黑方再扣 komi（7）。
     死棋不會自動拿掉，所以對方的死棋要先吃掉再虛手。
   電腦：入門用簡單規則（能吃就吃、被叫吃就逃），初級、中級用蒙地卡羅樹搜尋（MCTS＋RAVE）。 */
(function(root){
'use strict';
var N=9, NN=81, PASS=81, KOMI=7, TARGET=5;
var COLS='ABCDEFGHJ';
var WHY={cap:'先吃到 5 顆', capmore:'雙方都虛手，吃得比較多', capeq:'雙方都虛手，吃的一樣多', score:'雙方都虛手，數地'};
var LEVELS=[null,
  {name:'入門', desc:'能吃就吃，常常亂下'},
  {name:'初級', desc:'會吃子也會逃'},
  {name:'中級', desc:'想 1.5 秒，算得比較深'}];
var NB=[];
for(var i0=0;i0<NN;i0++){ var r0=(i0/N)|0, c0=i0%N, L0=[];
  if(r0>0) L0.push(i0-N); if(r0<N-1) L0.push(i0+N); if(c0>0) L0.push(i0-1); if(c0<N-1) L0.push(i0+1); NB.push(L0); }

function key(b){ var s=''; for(var i=0;i<NN;i++) s+=b[i]===1?'x':b[i]===-1?'o':'.'; return s; }
function newGame(md){
  var b=[]; for(var i=0;i<NN;i++) b.push(0);
  return {b:b, turn:1, ply:0, last:-1, passes:0, caps:{'1':0,'-1':0}, ko:-1, md:md==='cap'?'cap':'area', target:TARGET, komi:KOMI, hs:[key(b)]};
}
function clone(st){ return {b:st.b.slice(), turn:st.turn, ply:st.ply, last:st.last, passes:st.passes, caps:{'1':st.caps['1'],'-1':st.caps['-1']}, ko:st.ko, md:st.md, target:st.target, komi:st.komi, hs:st.hs.slice()}; }
function name(m){ return m===PASS?'虛手':COLS[m%N]+(N-((m/N)|0)); }
/* 一塊棋：stones 子、libs 氣的數量、lib 其中一口氣 */
function group(b,i){
  var col=b[i], seen={}, stack=[i], stones=[], libs={}, nl=0, lib=-1; seen[i]=1;
  while(stack.length){ var p=stack.pop(); stones.push(p);
    for(var k=0;k<NB[p].length;k++){ var q=NB[p][k];
      if(b[q]===0){ if(!libs[q]){ libs[q]=1; nl++; lib=q; } }
      else if(b[q]===col && !seen[q]){ seen[q]=1; stack.push(q); } } }
  return {stones:stones, libs:nl, lib:lib};
}
/* 試下一手：不合規則回傳 null；合規則回傳 {st, cap:[被提的子]} */
function tryPlay(st,m){
  if(m===PASS){ var s0=clone(st); s0.turn=-st.turn; s0.ply++; s0.last=PASS; s0.passes++; s0.ko=-1; return {st:s0, cap:[]}; }
  if(typeof m!=='number' || (m|0)!==m || m<0 || m>=NN || st.b[m]!==0) return null;
  var b=st.b.slice(), c=st.turn, cap=[], k;
  b[m]=c;
  for(k=0;k<NB[m].length;k++){ var q=NB[m][k];
    if(b[q]===-c){ var g=group(b,q); if(g.libs===0) g.stones.forEach(function(x){ b[x]=0; cap.push(x); }); } }
  var own=group(b,m); if(own.libs===0) return null;
  var kk=key(b); if(st.hs.indexOf(kk)>=0) return null;
  var s=clone(st); s.b=b; s.turn=-c; s.ply++; s.last=m; s.passes=0; s.caps[String(c)]+=cap.length; s.hs.push(kk);
  s.ko=(cap.length===1 && own.stones.length===1 && own.libs===1)?cap[0]:-1;
  return {st:s, cap:cap};
}
function result(st){
  if(st.md==='cap'){
    if(st.caps['1']>=st.target) return {w:1, why:'cap'};
    if(st.caps['-1']>=st.target) return {w:-1, why:'cap'};
    if(st.passes>=2){ var d=st.caps['1']-st.caps['-1']; return {w:d>0?1:d<0?-1:0, why:d?'capmore':'capeq'}; }
    return null;
  }
  if(st.passes>=2){ var sc=score(st.b), diff=sc.b-sc.w-st.komi; return {w:diff>0?1:diff<0?-1:0, why:'score', sb:sc.b, sw:sc.w, komi:st.komi}; }
  return null;
}
function isLegal(st,m){ return !result(st) && !!tryPlay(st,m); }
function play(st,m){ var r=tryPlay(st,m); return r?r.st:null; }
/* 數子法：自己的子＋只碰到自己顏色的空地。own[i]：1 黑、-1 白、0 都不算 */
function score(b){
  var own=[], seen=[], sb=0, sw=0, i;
  for(i=0;i<NN;i++){ own.push(b[i]); seen.push(0); if(b[i]===1) sb++; else if(b[i]===-1) sw++; }
  for(i=0;i<NN;i++){ if(b[i]!==0 || seen[i]) continue;
    var reg=[], stack=[i], tb=false, tw=false; seen[i]=1;
    while(stack.length){ var p=stack.pop(); reg.push(p);
      for(var k=0;k<NB[p].length;k++){ var q=NB[p][k]; if(b[q]===1) tb=true; else if(b[q]===-1) tw=true; else if(!seen[q]){ seen[q]=1; stack.push(q); } } }
    var o=(tb&&!tw)?1:(tw&&!tb)?-1:0;
    reg.forEach(function(x){ own[x]=o; }); if(o>0) sb+=reg.length; else if(o<0) sw+=reg.length; }
  return {b:sb, w:sw, own:own};
}
function legalMoves(st){ var out=[]; if(result(st)) return out; for(var i=0;i<NN;i++) if(st.b[i]===0 && tryPlay(st,i)) out.push(i); out.push(PASS); return out; }

/* ================= 電腦：快速棋盤（給模擬用，打劫只看單劫） ================= */
var W=N+2, S=W*W, EMPTY=0, OFF=3;
var DIR=[1,-1,W,-W], DIAG=[W+1,W-1,-W+1,-W-1];
function toP(i){ return (((i/N)|0)+1)*W+(i%N)+1; }
function toI(p){ return ((p/W)|0)*N-N+(p%W)-1; }
function FB(){
  this.color=new Int8Array(S); this.cid=new Int16Array(S); this.cnext=new Int16Array(S); this.csize=new Int16Array(S);
  this.lc=new Int32Array(S); this.ls=new Int32Array(S); this.ls2=new Int32Array(S);
  this.emp=new Int16Array(S); this.epos=new Int16Array(S); this.ne=0;
  this.ko=0; this.toPlay=1; this.caps=[0,0,0]; this.passes=0; this.last=0;
}
FB.prototype.copy=function(o){
  this.color.set(o.color); this.cid.set(o.cid); this.cnext.set(o.cnext); this.csize.set(o.csize);
  this.lc.set(o.lc); this.ls.set(o.ls); this.ls2.set(o.ls2); this.emp.set(o.emp); this.epos.set(o.epos); this.ne=o.ne;
  this.ko=o.ko; this.toPlay=o.toPlay; this.caps[1]=o.caps[1]; this.caps[2]=o.caps[2]; this.passes=o.passes; this.last=o.last;
};
FB.prototype.init=function(st){
  var p, i;
  for(p=0;p<S;p++) this.color[p]=OFF;
  this.ne=0;
  for(i=0;i<NN;i++){ p=toP(i); this.color[p]=EMPTY; this.epos[p]=this.ne; this.emp[this.ne++]=p; }
  for(i=0;i<NN;i++) if(st.b[i]) this.place(toP(i), st.b[i]===1?1:2);
  this.ko=st.ko>=0?toP(st.ko):0; this.toPlay=st.turn===1?1:2; this.caps[1]=st.caps['1']; this.caps[2]=st.caps['-1'];
  this.passes=st.passes; this.last=(st.last>=0&&st.last<NN)?toP(st.last):0;
};
FB.prototype.addLib=function(c,p){ this.lc[c]++; this.ls[c]+=p; this.ls2[c]+=p*p; };
FB.prototype.delLib=function(c,p){ this.lc[c]--; this.ls[c]-=p; this.ls2[c]-=p*p; };
FB.prototype.atari=function(c){ var n=this.lc[c]; return n>0 && n*this.ls2[c]===this.ls[c]*this.ls[c]; };
FB.prototype.atariLib=function(c){ return (this.ls[c]/this.lc[c])|0; };
FB.prototype.rmEmpty=function(p){ var k=this.epos[p], last=this.emp[--this.ne]; this.emp[k]=last; this.epos[last]=k; };
FB.prototype.addEmpty=function(p){ this.epos[p]=this.ne; this.emp[this.ne++]=p; };
/* 放一顆子（不檢查合不合法）：更新氣、合併、提子，回傳提掉幾顆 */
FB.prototype.place=function(p,col){
  var opp=3-col, k, q, c, total=0, lastCap=0;
  this.rmEmpty(p); this.color[p]=col; this.cid[p]=p; this.cnext[p]=p; this.csize[p]=1; this.lc[p]=0; this.ls[p]=0; this.ls2[p]=0;
  for(k=0;k<4;k++){ q=p+DIR[k]; var cq=this.color[q];
    if(cq===EMPTY) this.addLib(p,q); else if(cq===1||cq===2) this.delLib(this.cid[q],p); }
  for(k=0;k<4;k++){ q=p+DIR[k]; if(this.color[q]===col && this.cid[q]!==this.cid[p]) this.merge(this.cid[q],this.cid[p]); }
  for(k=0;k<4;k++){ q=p+DIR[k]; if(this.color[q]===opp){ c=this.cid[q]; if(this.lc[c]===0){ var n=this.csize[c]; total+=n; if(n===1) lastCap=c; this.capture(c); } } }
  this.ko=0;
  if(total===1){ var me=this.cid[p]; if(this.csize[me]===1 && this.lc[me]===1) this.ko=lastCap; }
  return total;
};
FB.prototype.merge=function(a,b){
  if(this.csize[a]<this.csize[b]){ var t=a; a=b; b=t; }
  var s=b; do{ this.cid[s]=a; s=this.cnext[s]; } while(s!==b);
  var na=this.cnext[a]; this.cnext[a]=this.cnext[b]; this.cnext[b]=na;
  this.csize[a]+=this.csize[b]; this.lc[a]+=this.lc[b]; this.ls[a]+=this.ls[b]; this.ls2[a]+=this.ls2[b];
};
FB.prototype.capture=function(c){
  var list=[], s=c; do{ list.push(s); s=this.cnext[s]; } while(s!==c);
  for(var i=0;i<list.length;i++){ this.color[list[i]]=EMPTY; this.addEmpty(list[i]); }
  for(i=0;i<list.length;i++){ var p=list[i];
    for(var k=0;k<4;k++){ var q=p+DIR[k], cq=this.color[q]; if(cq===1||cq===2) this.addLib(this.cid[q],p); } }
};
FB.prototype.legal=function(p,col){
  if(this.color[p]!==EMPTY || p===this.ko) return false;
  var opp=3-col;
  for(var k=0;k<4;k++){ var q=p+DIR[k], cq=this.color[q];
    if(cq===EMPTY) return true;
    if(cq===col && !this.atari(this.cid[q])) return true;
    if(cq===opp && this.atari(this.cid[q])) return true; }
  return false;
};
/* 自己的眼：上下左右都是自己（或棋盤外），斜角的對方子不超過 1 顆（在邊上 0 顆） */
FB.prototype.eye=function(p,col){
  for(var k=0;k<4;k++){ var cq=this.color[p+DIR[k]]; if(cq!==col && cq!==OFF) return false; }
  var bad=0, off=0; for(k=0;k<4;k++){ var cd=this.color[p+DIAG[k]]; if(cd===OFF) off=1; else if(cd===3-col) bad++; }
  return bad+off<2;
};
FB.prototype.play=function(p){
  var col=this.toPlay;
  if(p===0){ this.passes++; this.ko=0; this.last=0; }
  else { this.passes=0; this.caps[col]+=this.place(p,col); this.last=p; }
  this.toPlay=3-col;
};
/* 下完一手大概會有幾口氣（逃跑時用） */
FB.prototype.libsAfter=function(p,col){
  var n=0, seen=[], k, q;
  for(k=0;k<4;k++){ q=p+DIR[k]; if(this.color[q]===EMPTY && seen.indexOf(q)<0){ seen.push(q); n++; } }
  for(k=0;k<4;k++){ q=p+DIR[k]; if(this.color[q]===col){ var c=this.cid[q]; n+=this.atari(c)?0:2; } }
  return n;
};
/* 模擬時的走法：先看上一手附近能不能吃、要不要逃，其他隨機（不填自己的眼） */
FB.prototype.policy=function(rnd){
  var col=this.toPlay, opp=3-col, L=this.last, k, q;
  if(L && rnd()<0.92){
    if(this.color[L]===opp){ var c=this.cid[L]; if(this.atari(c)){ var lp=this.atariLib(c); if(this.legal(lp,col)) return lp; } }
    for(k=0;k<4;k++){ q=L+DIR[k];
      if(this.color[q]===opp){ var c2=this.cid[q]; if(this.atari(c2)){ var lp2=this.atariLib(c2); if(this.legal(lp2,col)) return lp2; } }
      else if(this.color[q]===col){ var c3=this.cid[q]; if(this.atari(c3)){ var lp3=this.atariLib(c3); if(this.legal(lp3,col) && this.libsAfter(lp3,col)>=2) return lp3; } } }
  }
  var n=this.ne; if(!n) return 0;
  var start=(rnd()*n)|0;
  for(k=0;k<n;k++){ var p=this.emp[(start+k)%n]; if(this.eye(p,col)) continue; if(this.legal(p,col)) return p; }
  return 0;
};
/* 下到底：回傳贏家 1 黑、2 白、0 和；seq 記下每一手（給 RAVE 用） */
FB.prototype.playout=function(rnd,md,target,komi,seq){
  var max=NN*3;
  for(var t=0;t<max;t++){
    if(md==='cap' && (this.caps[1]>=target || this.caps[2]>=target)) break;
    if(this.passes>=2) break;
    var col=this.toPlay, p=this.policy(rnd); this.play(p); if(seq) seq.push(p*4+col);
  }
  return this.winner(md,target,komi);
};
FB.prototype.winner=function(md,target,komi){
  if(md==='cap'){
    if(this.caps[1]>=target) return 1; if(this.caps[2]>=target) return 2;
    var d=this.caps[1]-this.caps[2]; return d>0?1:d<0?2:0;
  }
  var sb=0, sw=0;
  for(var i=0;i<NN;i++){ var p=toP(i), c=this.color[p];
    if(c===1) sb++; else if(c===2) sw++;
    else { var b=0, w=0; for(var k=0;k<4;k++){ var cq=this.color[p+DIR[k]]; if(cq===1) b++; else if(cq===2) w++; } if(b&&!w) sb++; else if(w&&!b) sw++; } }
  var diff=sb-sw-komi; return diff>0?1:diff<0?2:0;
};

/* ================= MCTS＋RAVE ================= */
function mkRnd(seed){ var s=seed|0; return function(){ s=(s+0x6D2B79F5)|0; var t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; }; }
function Node(m,who,par){ this.m=m; this.who=who; this.par=par; this.ch=null; this.n=0; this.w=0; this.rn=0; this.rw=0; }
/* 一開始的「經驗值」：能吃子、能救被叫吃的子比較好；邊線第一線、虛手比較差 */
function prior(fb,p,col){
  if(p===0) return [10,0.1];
  var opp=3-col, k, q, best=0.5, r=((p/W)|0), c=p%W;
  for(k=0;k<4;k++){ q=p+DIR[k];
    if(fb.color[q]===opp && fb.atari(fb.cid[q])) best=Math.max(best,0.9);
    else if(fb.color[q]===col && fb.atari(fb.cid[q]) && fb.libsAfter(p,col)>=2) best=Math.max(best,0.8); }
  if(best===0.5){
    if(r===1||r===N||c===1||c===N) best=0.35;
    if(fb.last){ var lr=((fb.last/W)|0), lc=fb.last%W; if(Math.abs(lr-r)<=1 && Math.abs(lc-c)<=1) best=Math.max(best,0.58); }
  }
  return [14,best];
}
function expand(node,fb,rootLegal){
  var col=fb.toPlay, ch=[];
  if(rootLegal){ rootLegal.forEach(function(p){ var pr=prior(fb,p,col), nd=new Node(p,col,node); nd.rn=pr[0]; nd.rw=pr[0]*pr[1]; ch.push(nd); }); }
  else {
    for(var k=0;k<fb.ne;k++){ var p=fb.emp[k]; if(fb.eye(p,col) || !fb.legal(p,col)) continue;
      var pr=prior(fb,p,col), nd=new Node(p,col,node); nd.rn=pr[0]; nd.rw=pr[0]*pr[1]; ch.push(nd); }
    var ps=new Node(0,col,node); ps.rn=10; ps.rw=ch.length?0.5:5; ch.push(ps);
  }
  node.ch=ch;
}
function select(node){
  var best=null, bv=-1, lg=Math.log(node.n+1);
  for(var k=0;k<node.ch.length;k++){ var c=node.ch[k];
    var q=c.n?c.w/c.n:0.5, rq=c.rn?c.rw/c.rn:0.5, beta=c.rn/(c.rn+c.n+c.rn*c.n/1500);
    var v=(1-beta)*q+beta*rq+0.1*Math.sqrt(lg/(c.n+1));
    if(v>bv){ bv=v; best=c; } }
  return best;
}
function mcts(st,opt){
  var rnd=mkRnd(opt.seed!=null?opt.seed:(Math.random()*1e9)|0);
  var base=new FB(); base.init(st);
  var legal=legalMoves(st).map(function(m){ return m===PASS?0:toP(m); });
  var rootLegal=legal.filter(function(p){ return p===0 || !base.eye(p,base.toPlay); });
  if(rootLegal.indexOf(0)<0) rootLegal.push(0);
  var root=new Node(-1,3-base.toPlay,null); expand(root,base,rootLegal);
  var fb=new FB(), first=new Int32Array(S*3), t0=Date.now(), it=0, seq=[];
  while(it<opt.playouts && (it&63 || Date.now()-t0<opt.time)){
    it++; fb.copy(base); var node=root, path=[root]; seq.length=0;
    while(node.ch && node.n>0){
      if(fb.passes>=2 || (st.md==='cap' && (fb.caps[1]>=st.target||fb.caps[2]>=st.target))) break;
      node=select(node); fb.play(node.m); seq.push(node.m*4+node.who); path.push(node);
      if(!node.ch && node.n>0) break;
    }
    if(!node.ch && !(fb.passes>=2 || (st.md==='cap' && (fb.caps[1]>=st.target||fb.caps[2]>=st.target)))){
      if(node.n>0 || node===root){ expand(node,fb,null); if(node.ch.length){ node=select(node); fb.play(node.m); seq.push(node.m*4+node.who); path.push(node); } }
    }
    var treeLen=seq.length;
    var win=fb.playout(rnd,st.md,st.target,st.komi,seq);
    /* RAVE：記下每個點第一次被哪一方下 */
    first.fill(0x7fffffff);
    for(var j=seq.length-1;j>=0;j--){ var mv=seq[j]>>2, cl=seq[j]&3; if(mv) first[mv*3+cl]=j; }
    for(var d=0;d<path.length;d++){
      var nd=path[d]; nd.n++; nd.w+=(win===nd.who)?1:(win===0?0.5:0);
      if(nd.ch && d<treeLen+1){
        for(var k=0;k<nd.ch.length;k++){ var c=nd.ch[k]; if(!c.m) continue;
          if(first[c.m*3+c.who]>=d){ c.rn++; c.rw+=(win===c.who)?1:(win===0?0.5:0); } }
      }
    }
  }
  var best=null; root.ch.forEach(function(c){ if(!best || c.n>best.n) best=c; });
  var wr=best&&best.n?best.w/best.n:0.5;
  return {m:best?best.m:0, wr:wr, it:it, root:root};
}

/* 電腦下一步。lv：1 入門、2 初級、3 中級；o.time／o.playouts 可以改思考量 */
function ai(st,lv,o){
  o=o||{};
  if(result(st)) return -1;
  var me=st.turn, legal=legalMoves(st);
  var moves=legal.filter(function(m){ return m!==PASS; });
  /* 正規圍棋：對方剛虛手、現在數地我已經贏了，就跟著虛手結束 */
  if(st.md==='area' && st.passes===1){ var sc=score(st.b), diff=(sc.b-sc.w-st.komi)*me; if(diff>0) return PASS; }
  if(!moves.length) return PASS;
  if(lv<=1) return easy(st,moves);
  var r=mcts(st,{playouts:o.playouts||(lv===2?1500:60000), time:o.time||(lv===2?500:1500), seed:o.seed});
  var m=r.m===0?PASS:toI(r.m);
  if(st.md==='area'){
    /* 後半盤已經贏了，又只剩在自己地盤裡填子：直接虛手，不要一直填自己的地 */
    var sc0=score(st.b);
    if(m!==PASS && st.ply>=30 && (sc0.b-sc0.w-st.komi)*me>0 && r.wr>0.85 && sc0.own[m]===me) return PASS;
    if(st.passes===1 && r.wr<0.15) return PASS;
    if(m===PASS){ var sc2=score(st.b); if((sc2.b-sc2.w-st.komi)*me<=0 && r.wr>0.3){ /* 還沒贏就先不要虛手 */
      var alt=null; r.root.ch.forEach(function(c){ if(c.m && (!alt || c.n>alt.n)) alt=c; }); if(alt) m=toI(alt.m); } }
  } else if(m===PASS && moves.length){ var alt2=null; r.root.ch.forEach(function(c){ if(c.m && (!alt2 || c.n>alt2.n)) alt2=c; }); if(alt2) m=toI(alt2.m); }
  return m;
}
/* 入門：能吃就吃（60%）、被叫吃就逃（50%），不然在棋子附近亂下，不填自己的眼 */
function easy(st,moves){
  var fb=new FB(); fb.init(st); var col=fb.toPlay, R=Math.random, i, k;
  var caps=[], saves=[];
  moves.forEach(function(m){ var p=toP(m);
    for(k=0;k<4;k++){ var q=p+DIR[k];
      if(fb.color[q]===3-col && fb.atari(fb.cid[q])) caps.push(m);
      else if(fb.color[q]===col && fb.atari(fb.cid[q]) && fb.libsAfter(p,col)>=2) saves.push(m); } });
  if(caps.length && R()<0.6) return caps[(R()*caps.length)|0];
  if(saves.length && R()<0.5) return saves[(R()*saves.length)|0];
  var ok=moves.filter(function(m){ return !fb.eye(toP(m),col); });
  if(!ok.length) return PASS;
  var near=ok.filter(function(m){ var r=(m/N)|0, c=m%N; for(var dr=-2;dr<=2;dr++) for(var dc=-2;dc<=2;dc++){ var rr=r+dr, cc=c+dc; if(rr>=0&&rr<N&&cc>=0&&cc<N&&st.b[rr*N+cc]) return true; } return false; });
  var pool=(near.length && R()<0.8)?near:ok;
  return pool[(R()*pool.length)|0];
}

var API={N:N, NN:NN, PASS:PASS, KOMI:KOMI, TARGET:TARGET, WHY:WHY, LEVELS:LEVELS, NB:NB, newGame:newGame, clone:clone, name:name, key:key, group:group,
  tryPlay:tryPlay, play:play, isLegal:isLegal, result:result, score:score, legalMoves:legalMoves, ai:ai, mcts:mcts, FB:FB, toP:toP, toI:toI};
root.GO=API;
if(typeof module!=='undefined' && module.exports) module.exports=API;
/* 在 Web Worker 裡：收到局面就想一步回傳 */
if(typeof importScripts==='function' && typeof document==='undefined' && typeof module==='undefined'){
  self.onmessage=function(e){ var d=e.data; var m=ai(d.st,d.lv,d.o); self.postMessage({id:d.id, m:m}); };
}
})(typeof self!=='undefined'?self:(typeof window!=='undefined'?window:globalThis));
