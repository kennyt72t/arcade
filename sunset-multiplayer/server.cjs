'use strict';
const http=require('node:http'),crypto=require('node:crypto');
const rooms=new Map(),TTL=60000,MAX_ROOMS=200,MAX_PLAYERS=8;
const origin='https://nocturnalkens80s-arcade.onrender.com';
const clamp=(x,a,b,d=0)=>Number.isFinite(x)?Math.max(a,Math.min(b,x)):d;
function clean(s={}){
 return {name:String(s.name||'Player').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,24)||'Player',
 x:clamp(s.x,-740,150),z:clamp(s.z,-500,500),y:clamp(s.y,-1,250),a:clamp(s.a,-100000,100000),
 v:clamp(s.v,-90,s.ride==='hover'?156:90),car:!!s.car,type:Math.round(clamp(s.type,0,4)),color:Math.round(clamp(s.color,0,0xffffff,0xf52028)),
 gender:s.gender==='male'?'male':'female',outfit:Math.round(clamp(s.outfit,0,5)),ride:['ferris','coaster','hover'].includes(s.ride)?s.ride:'',seat:Math.round(clamp(s.seat,0,15)),rate:clamp(s.rate,1,30,1),pitch:clamp(s.pitch,-.4,.4),bank:clamp(s.bank,-.4,.4),turbo:!!s.turbo,falling:!!s.falling,vy:clamp(s.vy,-48,12),land:clamp(s.land,0,1),splat:clamp(s.splat,0,1.9),mounting:!!s.mounting,mountBlend:clamp(s.mountBlend,0,1),bikeX:clamp(s.bikeX,-740,150),bikeZ:clamp(s.bikeZ,-500,500),bikeY:clamp(s.bikeY,-1,250),bikeA:clamp(s.bikeA,-100000,100000)};
}
function sweep(){let now=Date.now();for(const [code,room] of rooms){for(const [token,p] of room)if(now-p.seen>TTL)room.delete(token);if(!room.size)rooms.delete(code)}}
setInterval(sweep,10000).unref();
function advanceRides(room){const now=Date.now();const r=room.rides||(room.rides={angle:0,distance:0,fr:1,cr:1,time:now});const dt=Math.max(0,(now-r.time)/1000);r.angle=(r.angle+dt*.105*r.fr)%(Math.PI*2);r.distance=(r.distance+dt*4.6*r.cr)%1000000;r.time=now;return r}
function rideState(room){const r=advanceRides(room);r.fr=1;r.cr=1;for(const p of room.values()){if(p.state.ride==='ferris')r.fr=Math.max(r.fr,p.state.rate);if(p.state.ride==='coaster')r.cr=Math.max(r.cr,p.state.rate)}return {...r}}
function hoverPadFree(room){const now=Date.now();for(const p of room.values()){const t=p.state;if((p.launchUntil||0)>now||(t.car||t.ride==='hover'&&t.y<4)&&Math.hypot(t.x-132,t.z+115)<5||t.mounting&&t.ride==='hover'&&t.bikeY<4&&Math.hypot(t.bikeX-132,t.bikeZ+115)<5)return false}return true}
function players(room,token){return [...room].filter(([key])=>key!==token).map(([,p])=>({id:p.id,...p.state}))}
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
async function body(req){let b='';for await(const c of req){b+=c;if(b.length>4096)throw Error('Request too large')}return JSON.parse(b||'{}')}
const server=http.createServer(async(req,res)=>{
 const o=req.headers.origin;if(o&&o!==origin&&o!=='http://localhost:8080'){send(res,403,{error:'Origin not allowed'});return}
 res.setHeader('Access-Control-Allow-Origin',o||origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
 const path=(req.url||'').split('?')[0];
 if(req.method==='GET'&&(path==='/'||path==='/healthz')){send(res,200,{ok:true,service:'Vice Outlaws multiplayer'});return}
 if(req.method!=='POST'){send(res,404,{error:'Not found'});return}
 try{
  const data=await body(req);sweep();
  let code=String(data.room||'').trim(),room=rooms.get(code);
  if(path==='/join'){
   if(!code){
    if(rooms.size>=MAX_ROOMS){send(res,503,{error:'Too many rooms; try later'});return}
    do{code=String(crypto.randomInt(100000,1000000))}while(rooms.has(code));
    room=new Map();rooms.set(code,room)
   }else if(!/^\d{6}$/.test(code)||!room){send(res,404,{error:'Room not found. Check your code.'});return}
   if(room.size>=MAX_PLAYERS){send(res,409,{error:'Room is full (8 players).'});return}
   const token=crypto.randomUUID(),id=crypto.randomUUID();
   advanceRides(room);room.set(token,{id,state:clean(data.state),seen:Date.now()});
   send(res,200,{room:code,token,id,players:players(room,token),rides:rideState(room),padFree:hoverPadFree(room)});return
  }
  const token=String(data.token||''),p=room?.get(token);
  if(!p){send(res,404,{error:'Room expired or disconnected. Rejoin.'});return}
  if(path==='/leave'){room.delete(token);if(!room.size)rooms.delete(code);send(res,200,{ok:true});return}
  if(path==='/launchHover'){if(!hoverPadFree(room)){send(res,409,{error:'Landing pad occupied · move the vehicle away or wait for the pilot to fly clear'});return}p.launchUntil=Date.now()+8000;p.seen=Date.now();send(res,200,{ok:true,padFree:false});return}
  if(path==='/sync'){advanceRides(room);p.state=clean(data.state);if(p.state.ride==='hover'&&!p.state.mounting)p.launchUntil=0;p.seen=Date.now();send(res,200,{players:players(room,token),rides:rideState(room),padFree:hoverPadFree(room)});return}
  send(res,404,{error:'Not found'})
 }catch(e){send(res,400,{error:'Invalid request'})}
});
server.headersTimeout=12000;server.requestTimeout=15000;
server.listen(Number(process.env.PORT)||10000,'0.0.0.0');

