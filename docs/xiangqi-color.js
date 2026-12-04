/* 顏色接龍（卡牌遊戲，簡單版規則）：規則、記錄文字、電腦 AI。
   主畫面用 window.CJ，node 測試用 module.exports。
   108 張牌：紅黃綠藍四色，每色 0 一張、1–9 各兩張、跳過／迴轉／抽 2 各兩張；變色四張、變色抽 4 四張。
   - 每人 7 張，翻開一張數字牌開始。輪到你：出一張「同顏色」或「同數字（同符號）」的牌，變色牌隨時都能出。
   - 不想出或出不了：抽一張。抽到能出的牌可以馬上出，也可以按「不出」換人；抽到不能出的就直接換人。
   - 跳過：下一個人停一次。迴轉：方向相反（兩個人玩時等於跳過）。抽 2：下一個人抽 2 張並停一次。
   - 變色：自己選接下來的顏色。變色抽 4：選顏色，下一個人抽 4 張並停一次。抽 2、抽 4 不能疊。
   - 剩一張時自動喊「最後一張！」。先把手上的牌出完的人贏。
   牌堆抽完時，把棄牌堆（留最上面一張）用固定的種子重新洗，連線雙方洗出來的一樣。 */
(function(root){
'use strict';
var COLORS=['紅','黃','綠','藍'], SHAPES=['●','★','▲','◆'];
var SKIP=10, REV=11, D2=12, WILD=13, W4=14, PASS_CODE=1001, DRAW_CODE=1000;
var CARDS=[], c, v, i;
for(c=0;c<4;c++){ CARDS.push({c:c,v:0}); for(v=1;v<=12;v++){ CARDS.push({c:c,v:v}); CARDS.push({c:c,v:v}); } }
for(i=0;i<4;i++) CARDS.push({c:4,v:WILD});
for(i=0;i<4;i++) CARDS.push({c:4,v:W4});
var NC=CARDS.length;
var WHY={out:'牌出完了'};
var LEVELS=[null,
  {name:'入門', desc:'能出就亂出'},
  {name:'初級', desc:'會挑好出的牌'},
  {name:'中級', desc:'會留變色牌、會卡你'}];

function rng(seed){ var s=seed|0; return function(){ s=(s+0x6D2B79F5)|0; var t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; }; }
function shuffle(arr,seed){ var r=rng(seed), a=arr.slice(); for(var k=a.length-1;k>0;k--){ var j=(r()*(k+1))|0, t=a[k]; a[k]=a[j]; a[j]=t; } return a; }
function card(id){ return CARDS[id]; }
function valName(v){ return v<=9?String(v):v===SKIP?'跳過':v===REV?'迴轉':v===D2?'抽2':v===WILD?'變色':'變色抽4'; }
function cardName(id,col){ var k=CARDS[id]; if(k.c===4) return valName(k.v)+(col!=null&&col>=0?'（選'+COLORS[col]+'）':''); return COLORS[k.c]+valName(k.v); }

/* n 個人、用 seed 洗牌。玩家 0 先出 */
function newGame(n,seed){
  var ids=[]; for(var k=0;k<NC;k++) ids.push(k);
  var deck=shuffle(ids,seed), hands=[], acted=[], p;
  for(p=0;p<n;p++){ hands.push([]); acted.push(0); }
  for(k=0;k<7;k++) for(p=0;p<n;p++) hands[p].push(deck.pop());
  var t=deck.pop(), guard=0;
  while(CARDS[t].v>9 && guard++<NC){ deck.unshift(t); t=deck.pop(); }
  return {n:n, hands:hands, deck:deck, disc:[t], color:CARDS[t].c, turn:0, dir:1, drawn:-1, ply:0, rs:0, seed:seed|0, acted:acted, over:null};
}
function clone(st){ return {n:st.n, hands:st.hands.map(function(h){ return h.slice(); }), deck:st.deck.slice(), disc:st.disc.slice(), color:st.color, turn:st.turn, dir:st.dir,
  drawn:st.drawn, ply:st.ply, rs:st.rs, seed:st.seed, acted:st.acted.slice(), over:st.over}; }
function top(st){ return st.disc[st.disc.length-1]; }
function canPlay(st,id){ var k=CARDS[id], t=CARDS[top(st)]; return k.c===4 || k.c===st.color || k.v===t.v; }
function nextOf(st,k){ return (((st.turn+st.dir*k)%st.n)+st.n)%st.n; }
function reshuffle(s){ var t=s.disc.pop(); s.rs++; s.deck=shuffle(s.disc,(s.seed^0x5bd1e995)+s.rs*7919); s.disc=[t]; }
function drawOne(s,p){ if(!s.deck.length && s.disc.length>1) reshuffle(s); if(!s.deck.length) return -1; var id=s.deck.pop(); s.hands[p].push(id); return id; }

/* 現在可以做的事：{k:'p', id, col} 出牌（變色牌要帶選的顏色）、{k:'d'} 抽一張、{k:'n'} 抽了之後不出 */
function legal(st){
  var out=[]; if(st.over) return out;
  var add=function(id){ if(CARDS[id].c===4){ for(var col=0;col<4;col++) out.push({k:'p', id:id, col:col}); } else out.push({k:'p', id:id, col:CARDS[id].c}); };
  if(st.drawn>=0){ if(canPlay(st,st.drawn)) add(st.drawn); out.push({k:'n'}); return out; }
  var seen={};
  st.hands[st.turn].forEach(function(id){ if(!canPlay(st,id)) return; var key=CARDS[id].c+'-'+CARDS[id].v; if(seen[key]) return; seen[key]=1; add(id); });
  out.push({k:'d'});
  return out;
}
function encode(a){ if(a.k==='d') return DRAW_CODE; if(a.k==='n') return PASS_CODE; return CARDS[a.id].c===4?200+a.id*4+a.col:a.id; }
function decode(code){ if(code===DRAW_CODE) return {k:'d'}; if(code===PASS_CODE) return {k:'n'}; if(code>=200&&code<200+NC*4){ var id=(code-200)>>2; return {k:'p', id:id, col:(code-200)&3}; } return {k:'p', id:code, col:CARDS[code]?CARDS[code].c:-1}; }
function isLegal(st,a){
  if(!a || st.over) return false;
  if(a.k==='d') return st.drawn<0;
  if(a.k==='n') return st.drawn>=0;
  if(a.k!=='p' || !(a.id>=0 && a.id<NC) || st.hands[st.turn].indexOf(a.id)<0) return false;
  if(st.drawn>=0 && a.id!==st.drawn) return false;
  if(!canPlay(st,a.id)) return false;
  return CARDS[a.id].c===4 ? (a.col>=0 && a.col<4) : a.col===CARDS[a.id].c;
}
/* 做一個動作，回傳 {st, info}。info：p 誰、k 做什麼、id 牌、col 顏色、give 下一個人被罰抽幾張、to 被罰的人、skip 被跳過的人、auto 抽了不能出自動換人、last 剩一張 */
function apply(st,a){
  var s=clone(st), p=s.turn, info={p:p, k:a.k};
  s.acted[p]++; s.ply++;
  if(a.k==='d'){
    var id=drawOne(s,p); info.id=id;
    if(id<0 || !canPlay(s,id)){ s.drawn=-1; s.turn=nextOf(s,1); info.auto=true; } else s.drawn=id;
    return {st:s, info:info};
  }
  if(a.k==='n'){ s.drawn=-1; s.turn=nextOf(s,1); return {st:s, info:info}; }
  var h=s.hands[p]; h.splice(h.indexOf(a.id),1); s.disc.push(a.id); s.drawn=-1;
  var k=CARDS[a.id]; s.color=k.c===4?a.col:k.c; info.id=a.id; info.col=s.color;
  if(!h.length){ s.over={w:p, why:'out'}; return {st:s, info:info}; }
  if(h.length===1) info.last=true;
  var step=1;
  if(k.v===SKIP){ step=2; info.skip=nextOf(s,1); }
  else if(k.v===REV){ if(s.n===2){ step=2; info.skip=nextOf(s,1); } else s.dir=-s.dir; }
  else if(k.v===D2||k.v===W4){ var q=nextOf(s,1), m=k.v===D2?2:4; for(var j=0;j<m;j++) drawOne(s,q); info.give=m; info.to=q; step=2; }
  s.turn=nextOf(s,step);
  return {st:s, info:info};
}
function result(st){ return st.over||null; }
function total(st){ var n=st.deck.length+st.disc.length; st.hands.forEach(function(h){ n+=h.length; }); return n; }

/* ---------------- 電腦 ---------------- */
function bestColor(h,except){ var cnt=[0,0,0,0]; h.forEach(function(id){ if(id!==except && CARDS[id].c<4) cnt[CARDS[id].c]+=1+(CARDS[id].v>9?0.5:0); });
  var b=0; for(var k=1;k<4;k++) if(cnt[k]>cnt[b]) b=k; return b; }
function ai(st,lv,R){
  R=R||Math.random;
  var L=legal(st); if(!L.length) return null;
  var p=st.turn, h=st.hands[p], nxt=st.hands[nextOf(st,1)].length;
  var plays=L.filter(function(a){ return a.k==='p'; });
  if(lv<=1){
    if(!plays.length) return L[L.length-1];
    if(st.drawn>=0 && R()<0.3) return {k:'n'};
    var a=plays[(R()*plays.length)|0]; return a;
  }
  if(!plays.length) return L[L.length-1];
  /* 變色牌只留一種顏色：選手上最多的顏色 */
  plays=plays.filter(function(a){ return CARDS[a.id].c<4 || a.col===bestColor(h,a.id); });
  var best=null, bv=-1e9;
  plays.forEach(function(a){
    var k=CARDS[a.id], s=0;
    if(k.c<4){
      s=1+k.v*0.05;
      if(k.c===st.color) s+=0.6;
      if(k.v>9){ s+=0.4; if(lv>=3 && nxt<=2) s+=4; }
      if(lv>=3){ var same=h.filter(function(id){ return CARDS[id].c===k.c && id!==a.id; }).length; s+=same*0.35; }
    } else {
      s=k.v===W4?-3:-2;
      if(lv>=3){ if(nxt<=2) s+=k.v===W4?8:3; if(h.length<=2) s+=4; }
      else if(h.length<=2) s+=3;
    }
    s+=R()*0.05;
    if(s>bv){ bv=s; best=a; }
  });
  /* 抽到能出的牌：初級一定出；中級手上還很多、出的又是變色牌時先留著 */
  if(st.drawn>=0 && lv>=3 && CARDS[best.id].c===4 && h.length>3 && nxt>2) return {k:'n'};
  /* 中級：手上只有變色牌能出、下一家還很多牌時，寧可先抽一張 */
  if(lv>=3 && st.drawn<0 && CARDS[best.id].c===4 && h.length>4 && nxt>3) return {k:'d'};
  return best;
}
/* 這一手的文字（紀錄用） */
function describe(info,col){
  if(info.k==='d') return info.id<0?'沒有牌可以抽了':(info.auto?'抽一張（不能出，換人）':'抽一張');
  if(info.k==='n') return '不出，換人';
  return '出 '+cardName(info.id,CARDS[info.id].c===4?info.col:null);
}

var API={COLORS:COLORS, SHAPES:SHAPES, CARDS:CARDS, NC:NC, SKIP:SKIP, REV:REV, D2:D2, WILD:WILD, W4:W4, DRAW_CODE:DRAW_CODE, PASS_CODE:PASS_CODE, WHY:WHY, LEVELS:LEVELS,
  newGame:newGame, clone:clone, top:top, canPlay:canPlay, legal:legal, isLegal:isLegal, apply:apply, result:result, encode:encode, decode:decode, nextOf:nextOf,
  cardName:cardName, valName:valName, card:card, ai:ai, describe:describe, total:total, shuffle:shuffle};
root.CJ=API;
if(typeof module!=='undefined' && module.exports) module.exports=API;
})(typeof self!=='undefined'?self:(typeof window!=='undefined'?window:globalThis));
