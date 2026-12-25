'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Chess}=require('chess.js'),{WebSocketServer,WebSocket}=require('ws');
const html=fs.readFileSync(path.join(__dirname,'index.html'));
const rooms=new Map(),MAX_ROOMS=2000;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/healthz'){res.writeHead(200,{'content-type':'text/plain'});return res.end('OK')}
 if(pathname==='/'||pathname==='/index.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'});return res.end(html)}
 res.writeHead(404,{'content-type':'text/plain'});res.end('Not found');
});
const wss=new WebSocketServer({server,maxPayload:4096});
function send(ws,o){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(o))}
const error=(ws,message)=>send(ws,{type:'error',message});
function publish(room){const moves=room.game.history({verbose:true}).map(m=>({from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{})}));for(const side of ['w','b'])send(room.players[side],{type:'state',code:room.code,yourSide:side,ready:!!(room.players.w&&room.players.b),moves,players:room.names})}
function cleanName(s){return String(s||'Player').trim().slice(0,24)||'Player'}
function code(){let c;do{c=crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(c));return c}
function assign(ws,room,side,name){ws.room=room;ws.side=side;room.players[side]=ws;room.names[side]=cleanName(name)}
wss.on('connection',ws=>{
 ws.alive=true;ws.on('pong',()=>{ws.alive=true});ws.on('error',()=>{});
 ws.on('message',raw=>{
  let d;try{d=JSON.parse(raw)}catch{return}if(!d||typeof d!=='object')return;
  if(d.type==='create'||d.type==='join'){
   if(ws.room)return error(ws,'Already in a room.');
   if(d.type==='create'){if(rooms.size>=MAX_ROOMS)return error(ws,'Server is busy. Try again later.');let c=code(),room={code:c,game:new Chess(),players:{w:null,b:null},names:{w:'',b:''}};rooms.set(c,room);assign(ws,room,'w',d.name);publish(room);return}
   let room=rooms.get(String(d.code||'').trim().toUpperCase());if(!room)return error(ws,'Room not found. Check the code.');if(room.players.b)return error(ws,'Room is full.');assign(ws,room,'b',d.name);publish(room);return
  }
  if(d.type==='move'){
   const room=ws.room;if(!room||rooms.get(room.code)!==room||!room.players.w||!room.players.b)return error(ws,'Wait for your opponent.');
   if(room.game.isGameOver())return error(ws,'Game is over.');
   if(room.game.turn()!==ws.side)return error(ws,'It is not your turn.');
   const m=d.move;if(!m||!/^([a-h][1-8])$/.test(m.from)||!/^([a-h][1-8])$/.test(m.to)||m.promotion&&!/^[qrbn]$/.test(m.promotion))return error(ws,'Invalid move.');
   try{room.game.move({from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{})})}catch{return error(ws,'That move is not legal.')}
   publish(room);
  }
 });
 ws.on('close',()=>{const r=ws.room;if(!r||rooms.get(r.code)!==r)return;rooms.delete(r.code);const other=r.players[ws.side==='w'?'b':'w'];if(other){other.room=null;other.side=null;error(other,'Your opponent disconnected. Create a new room.');other.close()}});
});
const timer=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}},30000);timer.unref();wss.on('close',()=>clearInterval(timer));
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Nocturnal Chess server running'));
