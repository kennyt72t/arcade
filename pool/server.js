'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {WebSocketServer,WebSocket}=require('ws');
const {createGame,DT}=require('./engine');
const html=fs.readFileSync(path.join(__dirname,'index.html'));
const rooms=new Map(),MAX_ROOMS=120;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/healthz'){res.writeHead(200,{'content-type':'text/plain'});return res.end('OK')}
 if(pathname==='/'||pathname==='/index.html'||pathname==='/nocturnal_kens_8_ball_pool.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'});return res.end(html)}
 res.writeHead(404,{'content-type':'text/plain'});res.end('Not found');
});
const wss=new WebSocketServer({server,path:'/pool-ws',maxPayload:2048,perMessageDeflate:false});
function send(ws,data){if(ws?.readyState===WebSocket.OPEN){if(ws.bufferedAmount>256000){ws.terminate();return}ws.send(JSON.stringify(data))}}
function error(ws,message){send(ws,{type:'error',message})}
function code(){let c;do{c=crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(c));return c}
function cleanName(name,side){return (typeof name==='string'?name.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,24):'')||'Player '+(side+1)}
function ready(r){return r.players.every(p=>p?.readyState===WebSocket.OPEN)}
function publish(r){const game=r.game.snapshot(),isReady=ready(r);for(let side=0;side<2;side++)send(r.players[side],{type:'state',code:r.code,side,ready:isReady,players:r.names,seq:r.seq,votes:[...r.votes],game})}
function assign(ws,r,side,name){ws.room=r;ws.side=side;r.players[side]=ws;r.names[side]=cleanName(name,side);r.lastActivity=Date.now()}
function endRoom(r,ws,message){if(rooms.get(r.code)!==r)return;rooms.delete(r.code);for(const p of r.players){if(!p)continue;p.room=null;if(p!==ws){send(p,{type:'closed',message});p.close(1000)}}}
wss.on('connection',ws=>{
 ws.alive=true;ws.window=Date.now();ws.received=0;ws.on('pong',()=>{ws.alive=true});ws.on('error',()=>{});
 ws.on('message',raw=>{
  let now=Date.now();if(now-ws.window>1000){ws.window=now;ws.received=0}if(++ws.received>25){ws.close(1008,'Too many messages');return}
  let d;try{d=JSON.parse(raw)}catch{return error(ws,'Invalid message.')};if(!d||typeof d!=='object'||typeof d.type!=='string')return;
  if(d.type==='create'||d.type==='join'){
   if(ws.room)return error(ws,'Already in a room.');
   if(d.type==='create'){
    if(rooms.size>=MAX_ROOMS)return error(ws,'All tables are full. Try again later.');
    const c=code(),names=['',''],r={code:c,players:[null,null],names,game:createGame(names),seq:0,votes:new Set(),lastActivity:Date.now(),acc:0};
    rooms.set(c,r);assign(ws,r,0,d.name);publish(r);return;
   }
   const r=rooms.get(String(d.code||'').trim().toUpperCase());if(!r)return error(ws,'Room not found. Check your friend’s code.');if(r.players[1])return error(ws,'Room is full.');
   assign(ws,r,1,d.name);publish(r);return;
  }
  const r=ws.room;if(!r||rooms.get(r.code)!==r||!ready(r))return error(ws,'Wait for your opponent to join.');
  if(d.seq!==r.seq)return error(ws,'The table has changed. Try again.');
  if(d.type==='rack'){
   if(r.game.moving)return error(ws,'Wait for the balls to stop.');r.lastActivity=now;
   r.votes.add(ws.side);
   if(r.votes.size===2){r.game.rack();r.seq++;r.votes.clear();r.acc=0}
   publish(r);return
  }
  if(r.game.turn!==ws.side||r.game.over||r.game.moving)return error(ws,'It is not your turn.');
  let ok=false;
  if(d.type==='shoot'){
   if(typeof d.angle!=='number'||!Number.isFinite(d.angle)||Math.abs(d.angle)>10000||typeof d.power!=='number')return error(ws,'Invalid shot.');
   ok=r.game.shoot(d.angle,d.power);
  }else if(d.type==='place'){
   ok=r.game.place(d.x,d.y);
  }else return error(ws,'Unknown action.');
  if(!ok)return error(ws,d.type==='place'?'Choose an empty spot for the cue ball.':'That shot is not allowed.');
  r.lastActivity=now;r.seq++;r.votes.clear();publish(r)
 });
 ws.on('close',()=>{const r=ws.room;if(r)endRoom(r,ws,'Your opponent disconnected. Create a new room to play again.')});
});
let last=performance.now();
const interval=setInterval(()=>{
 const now=performance.now(),elapsed=Math.min(.15,(now-last)/1000);last=now;
 for(const r of rooms.values()){
  if(!r.game.moving)continue;
  r.acc+=elapsed;const steps=Math.min(27,Math.floor(r.acc/DT));
  if(steps){r.acc-=steps*DT;r.game.tick(steps);if(!r.game.moving){r.acc=0;r.seq++;}publish(r)}
 }
},33);
const heartbeat=setInterval(()=>{
 const now=Date.now();
 for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}
 for(const r of rooms.values())if(now-r.lastActivity>30*60*1000){endRoom(r,null,'Room expired after 30 minutes of inactivity.');}
},30000);
interval.unref();heartbeat.unref();
function shutdown(){clearInterval(interval);clearInterval(heartbeat);for(const ws of wss.clients)ws.close(1001,'Server restarting');server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),2000).unref()}
process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Nocturnal Ken’s Pool server running'));
