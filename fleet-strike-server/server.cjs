'use strict';
const http = require('node:http');
const {randomInt} = require('node:crypto');
const {makeFleet, strike, sweep} = require('./rules.cjs');

const rooms = new Map();
const tickets = new Map();
const limits = new Map();
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const gamePage = 'https://arcade-gtvq.onrender.com/fleet-strike.html';
const origins = new Set([
 'https://arcade-gtvq.onrender.com',
 'https://nocturnalkens80s-arcade.onrender.com',
 'https://https-nocturnal-arcade-onrender-com.onrender.com'
]);
function uniqueCode(){
 let value;
 do value = Array.from({length:6}, () => alphabet[randomInt(alphabet.length)]).join('');
 while(rooms.has(value));
 return value;
}
function fail(message,status=400){
 const error = new Error(message);
 error.status = status;
 throw error;
}
function makePlayer(ticket,name){
 return {ticket,name,seen:Date.now(),away:false,serial:0,ready:false,again:false,
         fleet:makeFleet(),scans:2,clear:new Set()};
}
function changed(room,activity=true){
 if(activity)room.active=Date.now();
 room.rev++;
 for(const finish of [...room.wait])finish();
}
function expire(room){
 rooms.delete(room.code);
 for(const player of room.players)tickets.delete(player.ticket);
 room.expired=true;
 changed(room,false);
}
function presence(room,now=Date.now()){
 let notify=false;
 for(const player of room.players){
  const away=now-player.seen>46000;
  if(away!==player.away){player.away=away;notify=true}
 }
 if(notify)changed(room,false);
}
const cleanup=setInterval(()=>{
 const now=Date.now();
 for(const room of rooms.values()){
  const idle = now-room.active;
  if(idle>3600000 || (room.phase==='waiting' && idle>900000) ||
     (room.phase==='closed' && idle>120000) ||
     room.players.every(p=>now-p.seen>240000))expire(room);
  else presence(room,now);
 }
 for(const [key,entry] of limits)if(entry.until<=now)limits.delete(key);
},5000);
cleanup.unref();
function admit({ticket,name,action,code}){
 if(tickets.has(ticket))return tickets.get(ticket);
 name=typeof name==='string'?Array.from(name.replace(/[^\p{L}\p{N} ._'-]/gu,'').trim()).slice(0,16).join(''):'';
 if(!name)fail('Enter your player name.');
 let room;
 if(action==='join'){
  room=rooms.get(code);
  if(!room)fail('Room not found. Check the six-character code.',404);
  if(room.phase!=='waiting'||room.players.length>1)fail('That room is full or closed.',409);
 }else if(action==='quick'){
  for(const candidate of rooms.values()){
   if(candidate.quick && candidate.phase==='waiting' && Date.now()-candidate.players[0].seen<24000){
    room=candidate;break;
   }
  }
 }
 const player=makePlayer(ticket,name);
 if(!room){
  if(rooms.size>=500)fail('All rooms are in use. Please try again later.',503);
  room={code:uniqueCode(),phase:'waiting',quick:action==='quick',players:[],rev:0,
        wait:new Set(),round:1,events:[],starter:randomInt(2),turn:null,winner:null,left:null};
  rooms.set(room.code,room);
 }else room.phase='setup';
 room.players.push(player);
 tickets.set(ticket,room);
 changed(room);
 return room;
}
// Each response belongs to one seat. Never serialize the room or a rival's unsunk fleet.
function snapshot(room,me){
 const rival=room.players[1-me];
 const finished=room.phase==='over' || (room.phase==='closed' && room.winner!==null);
 return {
  code:room.code,quick:room.quick,phase:room.phase,rev:room.rev,round:room.round,
  me,serial:room.players[me].serial,turn:room.turn,winner:room.winner,left:room.left,
  players:room.players.map(({name,ready,again,away})=>({name,ready,again,away})),
  myFleet:room.players[me].fleet.ships.map(s=>s.cells),
  enemyFleet:rival?rival.fleet.ships.map(s=>finished||s.dead?s.cells:null):Array(5).fill(null),
  scans:room.players[me].scans,
  events:room.events.filter(e=>e.scan===undefined||e.by===me)
 };
}
function play(room,me,data){
 const self=room.players[me],opp=room.players[1-me],a=data.action;
 if(a==='leave'){
  if(room.phase==='closed'||!opp){expire(room);return}
  if(room.phase==='battle')room.winner=1-me;
  room.left=me;room.phase='closed';room.turn=null;
  changed(room);return;
 }
 if(room.phase==='closed')fail('This room has closed.',409);
 // Ignore retried or out-of-order moves, including an old turn after a rematch.
 if(data.serial!==self.serial || data.round!==room.round)fail('Board changed. Updating your game.',409);
 if(a==='shuffle'||a==='ready'){
  if(room.phase!=='setup'||self.ready)fail('Your fleet is already locked in.',409);
  if(a==='shuffle')self.fleet=makeFleet();
  else{
   self.ready=true;
   if(opp.ready){room.phase='battle';room.turn=room.starter}
  }
 }else if(a==='rematch'){
  if(room.phase!=='over')fail('The current game is still underway.',409);
  self.again=true;
  if(opp.again){
   room.round++;room.starter=1-room.starter;room.winner=null;room.turn=null;
   room.events=[];room.phase='setup';
   for(const p of room.players){
    p.ready=false;p.again=false;p.fleet=makeFleet();p.clear.clear();p.scans=2;
   }
  }
 }else if(a==='scan'||a==='fire'){
  if(room.phase!=='battle'||room.turn!==me)fail('Wait for your turn.',409);
  const i=data.i;
  if(!Number.isInteger(i)||i<0||i>99)fail('Choose a square on the grid.');
  if(a==='scan'){
   if(!self.scans)fail('You have used both scans.');
   const {count,cells}=sweep(opp.fleet,i);
   if(cells.every(v=>opp.fleet.shots.has(v)||self.clear.has(v)))fail('Area already cleared. Scan another square.');
   self.scans--;
   if(!count)for(const c of cells)self.clear.add(c);
   room.events.push({by:me,i,scan:count});
  }else{
   if(self.clear.has(i)||opp.fleet.shots.has(i))fail('Choose an unexplored square.');
   const result=strike(opp.fleet,i);
   room.events.push({by:me,i,hit:result.hit,sunk:result.sunk?result.ship.id:-1});
   if(result.won){room.winner=me;room.turn=null;room.phase='over'}
   else room.turn=1-me;
  }
 }else fail('Unknown game action.');
 self.serial++;
 changed(room);
}
function json(res,status,body){
 if(res.destroyed||res.writableEnded)return;
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(body));
}
function handle(data,res){
 const {ticket,action,code}=data;
 if(typeof ticket!=='string'||!/^[0-9a-f]{48}$/.test(ticket))fail('Session missing. Reopen multiplayer.',401);
 const entry=['create','quick','join'].includes(action);
 const room=entry?admit(data):rooms.get(code);
 if(!room)fail('This room expired. Start a new match.',410);
 const me=room.players.findIndex(p=>p.ticket===ticket);
 if(me<0)fail('This seat is no longer available.',401);
 room.players[me].seen=Date.now();
 presence(room);
 if(!entry&&action!=='poll'){
  play(room,me,data);
  if(action==='leave')return json(res,200,{left:true});
 }
 const send=()=>room.expired?json(res,410,{error:'Room closed.'}):json(res,200,snapshot(room,me));
 if(action==='poll' && data.rev===room.rev && room.phase!=='closed'){
  if(room.wait.size>=8)fail('Too many connections. Retrying shortly.',429);
  const clear=()=>{clearTimeout(timer);room.wait.delete(finish);res.removeListener('close',clear)};
  const finish=()=>{clear();send()};
  const timer=setTimeout(finish,13000);
  room.wait.add(finish);
  res.once('close',clear);
  return;
 }
 send();
}
function allowance(key,max){
 let item=limits.get(key);
 if(!item||item.until<Date.now()){
  item={count:0,until:Date.now()+60000};limits.set(key,item);
 }
 if(++item.count>max)fail('Please wait before trying again.',429);
}
const server=http.createServer(async(req,res)=>{
 const origin=req.headers.origin;
 if(origin&&origins.has(origin)){
  res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');
  res.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
 }
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
 if(req.url==='/healthz')return json(res,200,{game:'Fleet Strike',ok:true});
 if(req.url==='/'&&['GET','HEAD'].includes(req.method)){
  res.writeHead(302,{Location:gamePage});return res.end();
 }
 if(req.method!=='POST'||req.url!=='/api')return json(res,404,{error:'Unknown route.'});
 if(origin&&!origins.has(origin))return json(res,403,{error:'Open Fleet Strike at the arcade to play online.'});
 try{
  const ip=String(req.headers['cf-connecting-ip']||req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim();
  allowance(ip,420);
  let body='';
  req.setEncoding('utf8');
  for await(const part of req){body+=part;if(body.length>2048)fail('Request too large.',413)}
  let data;
  try{data=JSON.parse(body)}catch{fail('Invalid request.')}
  if(!data||typeof data!=='object')fail('Invalid request.');
  if(['create','join','quick'].includes(data.action))allowance('join:'+ip,35);
  handle(data,res);
 }catch(error){
  json(res,error.status||500,{error:error.status?error.message:'The game server could not process this move.'});
 }
});
if(require.main===module)server.listen(Number(process.env.PORT)||10000,'0.0.0.0',()=>console.log('Fleet Strike is ready.'));
module.exports=server;
