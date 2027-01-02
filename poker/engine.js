(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Poker=api})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const START=100,MAX_DRAW=5,SUITS=['♠','♥','♦','♣'],LABELS=['High Card','Low Pair','Two Pair','Three of a Kind','Straight','Flush','Full House','Four of a Kind','Straight Flush'];
const PAY={'Royal Flush':250,'Straight Flush':50,'Four of a Kind':25,'Full House':9,'Flush':6,'Straight':4,'Three of a Kind':3,'Two Pair':2,'Jacks or Better':1};
function rankName(r){return ({11:'J',12:'Q',13:'K',14:'A'})[r]||String(r)}
function deck(rng=Math.random){const d=[];for(const s of SUITS)for(let r=2;r<=14;r++)d.push({r,s});for(let i=d.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[d[i],d[j]]=[d[j],d[i]]}return d}
function score(cards){if(cards.length!==5)return {category:0,label:'—',values:[],points:0};const counts={};for(const c of cards)counts[c.r]=(counts[c.r]||0)+1;const groups=Object.entries(counts).map(([r,n])=>({r:Number(r),n})).sort((a,b)=>b.n-a.n||b.r-a.r),ranks=cards.map(c=>c.r).sort((a,b)=>b-a),flush=cards.every(c=>c.s===cards[0].s),straight=groups.length===5&&(ranks[0]-ranks[4]===4||ranks.join(',')==='14,5,4,3,2'),hi=straight?(ranks[0]===14&&ranks[1]===5?5:ranks[0]):0;let v;if(straight&&flush)v=[8,hi];else if(groups[0].n===4)v=[7,groups[0].r,groups[1].r];else if(groups[0].n===3&&groups[1].n===2)v=[6,groups[0].r,groups[1].r];else if(flush)v=[5,...ranks];else if(straight)v=[4,hi];else if(groups[0].n===3)v=[3,groups[0].r,...groups.slice(1).map(g=>g.r)];else if(groups[0].n===2&&groups[1].n===2)v=[2,groups[0].r,groups[1].r,groups[2].r];else if(groups[0].n===2)v=[1,groups[0].r,...groups.slice(1).map(g=>g.r)];else v=[0,...ranks];const label=v[0]===8&&hi===14?'Royal Flush':v[0]===1&&v[1]>=11?'Jacks or Better':LABELS[v[0]];return{category:v[0],label,values:v,points:PAY[label]||0}}
function compare(a,b){for(let i=0;i<Math.max(a.values.length,b.values.length);i++){const x=(a.values[i]||0)-(b.values[i]||0);if(x)return Math.sign(x)}return 0}
const player=(name,bot=false)=>({name,bot,points:START,cards:[],won:0,last:''});
function make(players){return {players:players.map(p=>player(p.name,p.bot)),phase:'lobby',dealer:-1,turn:-1,drawRound:0,pending:[],deck:[],discard:[],handNo:0,log:[],result:'',winners:[]}}
function log(g,msg){g.log.push(msg);if(g.log.length>50)g.log.shift()}
function next(g,after,candidates){for(let k=1;k<=g.players.length;k++){let i=(after+k+g.players.length)%g.players.length;if(candidates.includes(i))return i}return -1}
function sort(cards){cards.sort((a,b)=>b.r-a.r||SUITS.indexOf(a.s)-SUITS.indexOf(b.s))}
function start(g,rng=Math.random){
 if(!['lobby','end'].includes(g.phase)||g.players.length<2||g.players.length>4)return false;
 g.handNo++;g.dealer=(g.dealer+1)%g.players.length;g.deck=deck(rng);g.discard=[];g.rng=rng;g.log=[];g.result='';g.winners=[];g.drawRound=0;
 for(const p of g.players)Object.assign(p,{cards:[],won:0,last:''});
 // The Donkey nickname is an intentionally special arcade rule. Reserve a distinct royal per qualifying player before the deal.
 g.royals=g.players.map(p=>{
  if(p.bot||String(p.name).trim().toLowerCase()!=='donkey')return null;
  const suit=g.deck.find(c=>c.r>=10).s;
  const royal=g.deck.filter(c=>c.s===suit&&c.r>=10);
  g.deck=g.deck.filter(c=>!(c.s===suit&&c.r>=10));
  return royal
 });
 if(g.royals.some(Boolean))log(g,'Donkey bonus active: guaranteed royal flush at showdown.');
 for(let r=0;r<5;r++)for(let k=1;k<=g.players.length;k++)g.players[(g.dealer+k)%g.players.length].cards.push(g.deck.pop());
 g.players.forEach(p=>sort(p.cards));log(g,'Hand '+g.handNo+' — five cards each.');beginDraw(g);return true
}
function beginDraw(g){g.phase='draw';g.drawRound++;g.pending=g.players.map((_,i)=>i);g.players.forEach(p=>p.last='');g.turn=next(g,g.dealer,g.pending);log(g,'Draw '+g.drawRound+' of 2: hold any cards or replace all five.')}
function legal(g,i){return {turn:g.phase==='draw'&&g.turn===i&&!!g.players[i],draw:g.phase==='draw'&&g.turn===i&&!!g.players[i]}}
function take(g){
 if(!g.deck.length){
  g.deck=g.discard;g.discard=[];
  for(let i=g.deck.length-1;i>0;i--){const j=Math.floor(g.rng()*(i+1));[g.deck[i],g.deck[j]]=[g.deck[j],g.deck[i]]}
 }
 return g.deck.pop()
}
function act(g,i,action){
 if(!legal(g,i).turn)return 'Not your turn.';
 if(!action||action.type!=='draw'||!Array.isArray(action.indices)||action.indices.length>MAX_DRAW||new Set(action.indices).size!==action.indices.length||action.indices.some(x=>!Number.isInteger(x)||x<0||x>4))return 'Choose zero to five cards to replace.';
 const p=g.players[i],discarded=action.indices.map(n=>p.cards[n]);
 // Recycle prior discards only when the shared deck runs out; never return a card discarded in this same action.
 for(const n of action.indices)p.cards[n]=take(g);
 g.discard.push(...discarded);sort(p.cards);
 p.last=action.indices.length?'Drew '+action.indices.length:'Kept all five';log(g,p.name+' '+p.last.toLowerCase()+'.');g.pending=g.pending.filter(x=>x!==i);
 if(g.pending.length)g.turn=next(g,i,g.pending);else if(g.drawRound===1)beginDraw(g);else finish(g);
 return null
}
function finish(g){
 // Apply the reserved royal at showdown, even when the special player kept all five.
 for(const [i,royal] of (g.royals||[]).entries())if(royal){g.discard.push(...g.players[i].cards);g.players[i].cards=royal;sort(g.players[i].cards);g.royals[i]=null}
 const ranks=g.players.map(p=>score(p.cards));
 for(const [i,p] of g.players.entries()){p.won=ranks[i].points;p.points+=p.won;p.last=ranks[i].label+' (+'+p.won+' pts)'}
 const qualified=ranks.map((r,i)=>r.points>0?i:-1).filter(i=>i>=0);
 let best=qualified[0];for(const i of qualified)if(compare(ranks[i],ranks[best])>0)best=i;
 g.winners=qualified.filter(i=>compare(ranks[i],ranks[best])===0);
 g.result=g.winners.length?g.winners.map(i=>g.players[i].name+' — '+ranks[i].label+' (+'+ranks[i].points+' pts)').join(' • ')+(g.winners.length===1?' wins the hand!':' — tied for best hand!'):'No qualifying hand — no points awarded.';
 g.phase='end';g.turn=-1;g.pending=[];log(g,g.result)
}
function botAction(g,i){
 const p=g.players[i],s=score(p.cards);if(s.category>=4)return {type:'draw',indices:[]};
 const counts={};p.cards.forEach(c=>counts[c.r]=(counts[c.r]||0)+1);
 let keep=p.cards.map((c,k)=>counts[c.r]>1?k:-1).filter(k=>k>=0);
 if(!keep.length){const ss={};p.cards.forEach(c=>ss[c.s]=(ss[c.s]||0)+1);const four=Object.keys(ss).find(x=>ss[x]===4);keep=four?p.cards.map((c,k)=>c.s===four?k:-1).filter(k=>k>=0):p.cards.map((c,k)=>c.r>=11?k:-1).filter(k=>k>=0)}
 return {type:'draw',indices:p.cards.map((_,k)=>k).filter(k=>!keep.includes(k))}
}
function view(g,i){return {phase:g.phase,dealer:g.dealer,turn:g.turn,drawRound:g.drawRound,handNo:g.handNo,result:g.result,winners:g.winners,log:g.log.slice(-12),legal:legal(g,i),players:g.players.map((p,k)=>({name:p.name,bot:p.bot,points:p.points,won:p.won,last:p.last,count:p.cards.length,cards:k===i||g.phase==='end'?p.cards.map(c=>({...c})):null,rank:k===i||g.phase==='end'?score(p.cards).label:null}))}}
return {make,start,act,score,compare,botAction,legal,view,rankName,PAY,START,MAX_DRAW};
});
