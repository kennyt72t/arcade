const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const server=require('./server.cjs');
const origin='https://arcade-gtvq.onrender.com';
let url;
before(async()=>{
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 url='http://127.0.0.1:'+server.address().port;
});
after(()=>{server.close();server.closeAllConnections()});
function client(name){
 const ticket=randomBytes(24).toString('hex');
 let state={};
 async function request(action,args={},expected=200){
  const {serial,round,code}=state;
  const res=await fetch(url+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},
   body:JSON.stringify({action,ticket,serial,round,name,code,...args})});
  assert.equal(res.headers.get('access-control-allow-origin'),origin);
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify(data));
  assert(!JSON.stringify(data).includes(ticket));
  if(res.ok)state=data;
  return data;
 }
 return {get now(){return state},request};
}
test('health, private invites, admission and simultaneous ready',async()=>{
 const health=await fetch(url+'/healthz');
 assert.equal((await health.json()).ok,true);
 const p=client('Blue'),q=client('Gold'),r=client('Visitor');
 const {code,rev}=await p.request('create');
 assert.match(code,/^[A-Z2-9]{6}$/);
 assert.equal((await p.request('create')).code,code);
 await p.request('fire',{i:1},409);
 const wait=p.request('poll',{rev});
 await q.request('join',{code});
 assert.equal((await wait).phase,'setup');
 await r.request('join',{code},409);
 await r.request('poll',{code},401);
 assert.deepEqual(q.now.enemyFleet,[null,null,null,null,null]);
 await p.request('shuffle');
 await Promise.all([q.request('ready'),p.request('ready')]);
 await p.request('poll');await q.request('poll');
 assert.equal(p.now.phase,'battle');
 assert.equal(p.now.turn,q.now.turn);
 await q.request('shuffle',{},409);
 await p.request('leave');
 const left=await q.request('poll');
 assert.equal(left.phase,'closed');assert.equal(left.winner,1);
 await q.request('leave');await p.request('poll',{code},410);
});
test('matchmaking, private scans, turn validation, sinking, rematches and reconnect',async()=>{
 const a=client('Kenny'),b=client('Friend');
 await a.request('quick');await b.request('quick');assert.equal(a.now.code,b.now.code);
 await a.request('poll');
 await a.request('ready');await b.request('ready');await a.request('poll');
 const first=a.now.turn;
 const [p,q]=first===0?[a,b]:[b,a];
 const s=q.now.myFleet.flat();
 const water=Array.from({length:100},(_,i)=>i).filter(i=>!p.now.myFleet.flat().includes(i));
 await q.request('fire',{i:0},409);
 await q.request('scan',{i:0},409);
 for(const i of [-1,100,3.5,'2',null])await p.request('fire',{i},400);
 await p.request('scan',{i:s[0]});
 assert(p.now.events[0].scan>0);
 await q.request('poll');
 assert.equal(q.now.events.length,0);
 assert.equal(q.now.scans,2);
 await p.request('scan',{i:s[1]});await p.request('scan',{i:s[4]},400);
 assert.equal(p.now.scans,0);
 const prior=p.now.serial;
 for(let n=0;n<s.length;n++){
  if(n===1){
   await p.request('fire',{i:s[0]},400);
   await p.request('fire',{i:s[1],serial:prior},409);
  }
  await p.request('fire',{i:s[n]});await q.request('poll');
  if(n===0){
   assert(p.now.enemyFleet.every(v=>v===null));
   assert.deepEqual(p.now.events.at(-1),{by:first,i:s[0],hit:true,sunk:-1});
   await p.request('fire',{i:s[1]},409);
  }
  if(n===4){assert.deepEqual(p.now.enemyFleet[0],q.now.myFleet[0]);assert.equal(p.now.enemyFleet[1],null)}
  if(n<16){await q.request('fire',{i:water[n]});await p.request('poll')}
 }
 assert.equal(p.now.phase,'over');assert.equal(q.now.winner,first);
 assert.deepEqual(q.now.enemyFleet,p.now.myFleet);
 await p.request('rematch');await q.request('rematch');await p.request('poll');
 assert.equal(p.now.round,2);assert.equal(p.now.scans,2);assert.equal(p.now.events.length,0);
 await p.request('ready');await q.request('ready');await p.request('poll');
 assert.equal(p.now.turn,1-first);
 await q.request('fire',{i:14,round:1},409);
 await p.request('leave');await q.request('leave');
});
