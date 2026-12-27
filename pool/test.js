'use strict';
const assert=require('node:assert/strict');
const {createGame}=require('./engine');
const {spawn}=require('node:child_process'),{WebSocket}=require('ws'),path=require('node:path');
const net=require('node:net');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const g=createGame(['Alice','Bob']);
 assert.equal(g.snapshot().balls.length,16);
 assert.equal(g.shoot(NaN,80),false);
 assert.equal(g.shoot(0,101),false);
 assert.equal(g.shoot(0,100),true);
 assert.equal(g.shoot(0,100),false);
 for(let i=0;i<1200&&g.moving;i++)g.tick(6);
 assert.equal(g.moving,false);
 assert.ok(g.snapshot().balls.some(b=>b.n&&Math.hypot(b.vx,b.vy)===0&&Math.abs(b.x-745)>35));
 g.rack();assert.equal(g.shoot(Math.PI,8),true);
 for(let i=0;i<1200&&g.moving;i++)g.tick(6);
 assert.equal(g.turn,1);assert.equal(g.placement,true);
 assert.equal(g.place(0,0),false);assert.equal(g.place(745,250),false);assert.equal(g.place(245,250),true);
 assert.equal(g.placement,false);
 const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const child=spawn(process.execPath,[path.join(__dirname,'server.js')],{env:{...process.env,PORT:String(port)},stdio:'pipe'});
 let clients=[];
 try{
  for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:'+port+'/healthz')).ok)break}catch{}await delay(50)}
  assert.equal((await fetch('http://127.0.0.1:'+port+'/healthz')).status,200);
  function open(){return new Promise((resolve,reject)=>{const ws=new WebSocket('ws://127.0.0.1:'+port+'/pool-ws');clients.push(ws);ws.messages=[];ws.on('message',m=>ws.messages.push(JSON.parse(m)));ws.once('open',()=>resolve(ws));ws.once('error',reject)})}
  function send(ws,d){ws.send(JSON.stringify(d))}
  async function wait(ws,predicate){for(let i=0;i<300;i++){const k=ws.messages.findIndex(predicate);if(k>=0)return ws.messages.splice(k,1)[0];await delay(30)}throw new Error('Timed out waiting for message')}
  const a=await open(),b=await open(),c=await open();
  send(a,{type:'create',name:'Alice'});const lobby=await wait(a,m=>m.type==='state');assert.equal(lobby.ready,false);
  send(b,{type:'join',code:lobby.code,name:'Bob'});
  const p1=await wait(a,m=>m.type==='state'&&m.ready),p2=await wait(b,m=>m.type==='state'&&m.ready);
  assert.equal(p1.side,0);assert.equal(p2.side,1);assert.deepEqual(p1.game.balls,p2.game.balls);
  send(c,{type:'join',code:lobby.code});assert.match((await wait(c,m=>m.type==='error')).message,/full/i);
  send(b,{type:'shoot',seq:p2.seq,angle:0,power:100});assert.match((await wait(b,m=>m.type==='error')).message,/turn/i);
  send(a,{type:'shoot',seq:p1.seq,angle:Math.PI,power:8});const moving=await wait(b,m=>m.type==='state'&&m.game.moving);
  assert.equal(moving.game.turn,0);
  const settled=await wait(b,m=>m.type==='state'&&!m.game.moving&&m.game.placement);
  const settledA=await wait(a,m=>m.type==='state'&&!m.game.moving&&m.game.placement);
  assert.deepEqual(settledA.game.balls,settled.game.balls);assert.equal(settled.game.turn,1);
  send(b,{type:'place',seq:settled.seq,x:745,y:250});assert.match((await wait(b,m=>m.type==='error')).message,/empty spot/i);
  send(b,{type:'place',seq:settled.seq,x:245,y:250});const placed=await wait(b,m=>m.type==='state'&&m.seq>settled.seq&&!m.game.placement);assert.equal(placed.game.balls[0].x,245);
  send(a,{type:'rack',seq:placed.seq});const vote=await wait(b,m=>m.type==='state'&&m.votes.length===1);assert.deepEqual(vote.votes,[0]);
  send(b,{type:'rack',seq:placed.seq});const reset=await wait(b,m=>m.type==='state'&&m.seq>placed.seq&&m.game.openBreak);assert.equal(reset.game.turn,0);assert.equal(reset.game.balls.filter(ball=>ball.sunk).length,0);
  a.close();assert.equal((await wait(b,m=>m.type==='closed')).type,'closed');
  console.log('PASS: physics, private rooms, full-room rejection, turn validation, synchronized shot, foul, ball in hand, rematch, disconnect');
 }finally{for(const ws of clients)ws.terminate();child.kill()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
