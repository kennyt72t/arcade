'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('./engine');
const hand=(rs,ss=['♠','♥','♦','♣','♠'])=>rs.map((r,i)=>({r,s:ss[i]}));
const suited=['♠','♠','♠','♠','♠'];
test('Video Poker 86 base point table including royal, wheel, and low pair',()=>{
 for(const [cards,label,points] of [
 [hand([10,11,12,13,14],suited),'Royal Flush',250],
 [hand([5,6,7,8,9],suited),'Straight Flush',50],
 [hand([9,9,9,9,2]),'Four of a Kind',25],
 [hand([9,9,9,2,2]),'Full House',9],
 [hand([2,4,7,9,13],suited),'Flush',6],
 [hand([14,2,3,4,5]),'Straight',4],
 [hand([9,9,9,3,2]),'Three of a Kind',3],
 [hand([9,9,3,3,2]),'Two Pair',2],
 [hand([11,11,9,3,2]),'Jacks or Better',1],
 [hand([10,10,9,3,2]),'Low Pair',0],
 [hand([14,10,9,3,2]),'High Card',0]]) {
 const result=P.score(cards);assert.equal(result.label,label);assert.equal(result.points,points);
 }
});
test('two rounds for two to four players, all-five replacement, private hands, no duplicate live cards',()=>{
 for(let n=2;n<=4;n++)for(let trial=0;trial<30;trial++){
  const g=P.make(Array.from({length:n},(_,i)=>({name:'P'+i})));
  assert(g.players.every(p=>p.points===100));assert(P.start(g));assert.equal(g.drawRound,1);assert(g.players.every(p=>p.points===100));
  assert.equal(P.view(g,0).players[1].cards,null);
  assert(P.act(g,g.turn,{type:'fold'}));assert(P.act(g,(g.turn+1)%n,{type:'draw',indices:[]}));
  assert(P.act(g,g.turn,{type:'draw',indices:[1,1]}));
  for(let i=0;i<n*2;i++){
   assert.equal(g.drawRound,i<n?1:2);
   const seat=g.turn,before=g.players[seat].cards.map(c=>c.r+c.s);
   assert.equal(P.act(g,seat,{type:'draw',indices:[0,1,2,3,4]}),null);
   assert(g.players[seat].cards.every(c=>!before.includes(c.r+c.s)));
   const cards=g.players.flatMap(p=>p.cards).concat(g.deck,g.discard);
   assert.equal(cards.length,52);assert.equal(new Set(cards.map(c=>c.r+c.s)).size,52);
  }
  assert.equal(g.phase,'end');assert.equal(g.turn,-1);
  assert(g.players.every(p=>p.points===100+P.score(p.cards).points));
  assert(P.view(g,0).players[1].cards);
  const totals=g.players.map(p=>p.points);assert(P.start(g));assert.deepEqual(g.players.map(p=>p.points),totals);
 }
});
test('all seats earn their own points; tie and no-qualifying-hand behavior',()=>{
 const g=P.make([{name:'A'},{name:'B'}]);P.start(g);
 g.players[0].cards=hand([11,11,9,3,2]);g.players[1].cards=hand([8,8,8,4,2]);
 for(let i=0;i<4;i++)assert.equal(P.act(g,g.turn,{type:'draw',indices:[]}),null);
 assert.deepEqual(g.players.map(p=>p.points),[101,103]);assert.deepEqual(g.winners,[1]);
 P.start(g);g.players[0].cards=hand([2,4,7,9,13]);g.players[1].cards=hand([2,4,7,9,13]);
 for(let i=0;i<4;i++)P.act(g,g.turn,{type:'draw',indices:[]});
 assert.deepEqual(g.players.map(p=>p.points),[101,103]);assert.deepEqual(g.winners,[]);
});
test('solo bots complete hands and legal moves; kept cards survive each draw',()=>{
 const g=P.make([{name:'A'},...['Ace','Lucky','Maverick'].map(name=>({name,bot:true}))]);P.start(g);
 for(let i=0;i<8;i++){
 const p=g.players[g.turn],action=p.bot?P.botAction(g,g.turn):{type:'draw',indices:[1,3]};
 const keep=p.cards.filter((_,i)=>!action.indices.includes(i));assert.equal(P.act(g,g.turn,action),null);
 assert(keep.every(c=>p.cards.includes(c)));
 }
 assert.equal(g.phase,'end');
});
test('equal qualifying hands share winner status and each receives full points',()=>{
 const g=P.make([{name:'A'},{name:'B'}]);P.start(g);
 g.players[0].cards=hand([11,11,9,3,2]);g.players[1].cards=hand([11,11,9,3,2],['♦','♣','♥','♠','♦']);
 for(let i=0;i<4;i++)P.act(g,g.turn,{type:'draw',indices:[]});
 assert.deepEqual(g.players.map(p=>p.points),[101,101]);assert.deepEqual(g.winners,[0,1]);
});

test('Donkey gets a royal every hand with any draw choice, no duplicate cards, and 250 points',()=>{
 for(const names of [['donkey','Ace'],[' DonKey ','Ace','Lucky','Maverick'],['Donkey','DONKEY','donkey','Donkey']]){
  const g=P.make(names.map(name=>({name})));
  for(let hand=1;hand<=20;hand++){
   assert(P.start(g));
   for(let i=0;i<names.length*2;i++){
    const action={type:'draw',indices:hand%2?[0,1,2,3,4]:[]};
    assert.equal(P.act(g,g.turn,action),null);
    const all=g.players.flatMap(p=>p.cards).concat(g.deck,g.discard,(g.royals||[]).flatMap(x=>x||[]));
    assert.equal(all.length,52);assert.equal(new Set(all.map(c=>c.r+c.s)).size,52);
   }
   assert.equal(g.phase,'end');
   names.forEach((name,i)=>{
    if(name.trim().toLowerCase()==='donkey'){
     assert.equal(P.score(g.players[i].cards).label,'Royal Flush');
     assert.equal(g.players[i].won,250);assert.equal(g.players[i].points,100+250*hand);assert(g.winners.includes(i));
    }
   });
  }
 }
});
