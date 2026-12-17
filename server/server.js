'use strict';
/* Dark Kombat online server - zero dependencies (Node 18+).
   HTTP:  GET /health | GET /api/lb | POST /api/botresult
   WS:    /ws  (matchmaking, lockstep input relay, result verification) */
const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const SEARCH=+(process.env.SEARCH_MS||60000),WIDEN1=+(process.env.WIDEN1_MS||25000),WIDEN2=+(process.env.WIDEN2_MS||45000);
const PORT=+process.env.PORT||8787,DATA=process.env.DATA_FILE||path.join(__dirname,'data.json'),MM=+process.env.MM_SCALE||1;
let db={acc:{}};try{db=JSON.parse(fs.readFileSync(DATA,'utf8'))}catch(e){}
let dirty=false;const saveNow=()=>{if(!dirty)return;dirty=false;try{fs.writeFileSync(DATA+'.tmp',JSON.stringify(db));fs.renameSync(DATA+'.tmp',DATA)}catch(e){console.error('save failed',e.message)}};
setInterval(saveNow,10000).unref();for(const sg of['SIGINT','SIGTERM'])process.on(sg,()=>{saveNow();process.exit(0)});
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const clean=n=>String(n||'PLAYER').toUpperCase().replace(/[^A-Z0-9_\-]/g,'').slice(0,10)||'PLAYER';
const addStars=(a,n)=>{const b=Math.min(54,Math.floor(a.stars/3)*3);a.stars=n<0?Math.max(b,a.stars+n):a.stars+n};
function auth(pid,token,name){if(typeof pid!=='string'||pid.length<8||pid.length>64||typeof token!=='string'||token.length<16||token.length>128)return null;
 let a=db.acc[pid];if(!a){if(Object.keys(db.acc).length>500000)return null;a=db.acc[pid]={name:clean(name),th:sha(token),av:'',lv:1,owned:[],stars:0,wins:0,losses:0,bot:{d:'',n:0},created:Date.now()};dirty=true}else if(a.th!==sha(token))return null;
 if(name){const n=clean(name);if(n!==a.name){a.name=n;dirty=true}}return a}
let SHOP=[];try{SHOP=JSON.parse(process.env.SHOP_JSON||'[]')}catch(e){console.error('SHOP_JSON invalid')}
const STRIPE_SECRET=process.env.STRIPE_WEBHOOK_SECRET||'',ADMIN_KEY=process.env.ADMIN_KEY||'',PKG=process.env.PLAY_PACKAGE||'';
const ext={playVerify:null};
const queue=[],matches=new Map(),tickets=new Map(),rooms=new Map();
db.paid=db.paid||{};
function grant(a,id){if(!a.owned)a.owned=[];if(!a.owned.includes(id)){a.owned.push(id);dirty=true;return true}return false}
function stripeVerify(raw,sig,secret){const p=Object.fromEntries(String(sig||'').split(',').map(x=>x.split('=')));const t=p.t,v=p.v1;if(!t||!v||!secret)return false;if(Math.abs(Date.now()/1000-(+t))>300)return false;const h=crypto.createHmac('sha256',secret).update(t+'.'+raw).digest('hex');try{return crypto.timingSafeEqual(Buffer.from(h),Buffer.from(String(v)))}catch(e){return false}}
async function googleToken(){const sa=JSON.parse(process.env.GOOGLE_SA_JSON);const now=Math.floor(Date.now()/1000),b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),hd=b64({alg:'RS256',typ:'JWT'}),cl=b64({iss:sa.client_email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3000}),sig=crypto.createSign('RSA-SHA256').update(hd+'.'+cl).sign(sa.private_key,'base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion='+hd+'.'+cl+'.'+sig});return (await r.json()).access_token}
async function playVerify(productId,token){if(ext.playVerify)return ext.playVerify(productId,token);if(!process.env.GOOGLE_SA_JSON||!PKG)return false;const at=await googleToken(),base='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+PKG+'/purchases/products/'+encodeURIComponent(productId)+'/tokens/'+encodeURIComponent(token);
 const r=await fetch(base,{headers:{Authorization:'Bearer '+at}}),j=await r.json();if(!j||j.purchaseState!==0)return false;if(j.acknowledgementState===0)await fetch(base+':acknowledge',{method:'POST',headers:{Authorization:'Bearer '+at,'Content-Type':'application/json'},body:'{}'});return true}
const BOTS=['Aldo','Rizky','Nova','Kenji','Luna','Dimas','Sora','Vega','Bima','Raka','Kai','Mira','Yuki','Arga','Zed'],SUF=['ID','XX','GG','Pro','YT','_','77','99'];
const rnd=a=>a[crypto.randomInt(0,a.length)];
function send(s,o){if(!s||s.closed)return;try{s.sock.write(frame(JSON.stringify(o)))}catch(e){}}
function frame(str){const p=Buffer.from(str),n=p.length;let h;if(n<126)h=Buffer.from([0x81,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=0x81;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x81;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}return Buffer.concat([h,p])}
function jsonRes(res,o,code=200){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(o))}
const server=http.createServer((req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/health')return jsonRes(res,{ok:true,players:Object.keys(db.acc).length,queue:queue.length,matches:matches.size});
 if(u.pathname==='/api/lb'){const a=auth(u.searchParams.get('pid'),u.searchParams.get('token'));const all=Object.values(db.acc).sort((x,y)=>y.stars-x.stars||x.created-y.created);
  return jsonRes(res,{rows:all.slice(0,100).map(x=>({name:x.name,stars:x.stars,av:x.av||'',lv:x.lv||1})),me:a?{name:a.name,stars:a.stars}:null,rank:a?all.indexOf(a)+1:0,total:all.length})}
 if(u.pathname==='/api/botresult'&&req.method==='POST'){let body='';req.on('data',c=>{body+=c;if(body.length>2048)req.destroy()});req.on('end',()=>{let b;try{b=JSON.parse(body)}catch(e){return jsonRes(res,{error:'bad json'},400)}
   const a=auth(b.pid,b.token),tk=tickets.get(b.ticket);if(!a||!tk||tk.pid!==b.pid||tk.used)return jsonRes(res,{error:'bad ticket'},400);tk.used=true;
   const el=(Date.now()-tk.t)/1000,day=new Date().toISOString().slice(0,10);if(a.bot.d!==day)a.bot={d:day,n:0};let applied=0;
   if(b.win){if(el>=20*MM&&a.bot.n<6){addStars(a,1);a.bot.n++;a.wins++;applied=1}}else{addStars(a,-1);a.losses++;applied=-1}
   dirty=true;jsonRes(res,{stars:a.stars,applied,botLeft:Math.max(0,6-a.bot.n)})});return}
 if(u.pathname==='/api/shop'){const a=auth(u.searchParams.get('pid'),u.searchParams.get('token'));return jsonRes(res,{items:SHOP.map(i=>({id:i.id,name:i.name,price:i.price,playId:i.playId||i.id,url:a&&i.url?i.url+(i.url.includes('?')?'&':'?')+'client_reference_id='+encodeURIComponent(u.searchParams.get('pid')):''})),owned:a?(a.owned||[]):[]})}
 if(u.pathname==='/api/me'){const a=auth(u.searchParams.get('pid'),u.searchParams.get('token'));if(!a)return jsonRes(res,{error:'auth'},401);return jsonRes(res,{name:a.name,stars:a.stars,owned:a.owned||[]})}
 if(req.method==='POST'&&['/api/stripe','/api/grant','/api/play/verify'].includes(u.pathname)){const chunks=[];let n=0;req.on('data',c=>{n+=c.length;if(n>20000)req.destroy();else chunks.push(c)});req.on('end',async()=>{const raw=Buffer.concat(chunks).toString();let b;try{b=JSON.parse(raw)}catch(e){return jsonRes(res,{error:'bad json'},400)}
  if(u.pathname==='/api/stripe'){if(!stripeVerify(raw,req.headers['stripe-signature'],STRIPE_SECRET))return jsonRes(res,{error:'bad signature'},400);
   if(b.type==='checkout.session.completed'){const se=b.data&&b.data.object||{};if(se.payment_status==='paid'&&!db.paid[se.id]){const a=db.acc[se.client_reference_id],it=SHOP.find(i=>i.plink&&i.plink===se.payment_link);if(a&&it){grant(a,it.id);db.paid[se.id]=Date.now();dirty=true}}}return jsonRes(res,{received:true})}
  if(u.pathname==='/api/grant'){if(!ADMIN_KEY||req.headers['x-admin-key']!==ADMIN_KEY)return jsonRes(res,{error:'forbidden'},403);const a=db.acc[b.pid];if(!a||!SHOP.find(i=>i.id===b.item))return jsonRes(res,{error:'not found'},404);grant(a,b.item);return jsonRes(res,{ok:true})}
  const a=auth(b.pid,b.token),it=SHOP.find(i=>(i.playId||i.id)===b.productId);if(!a||!it||typeof b.purchaseToken!=='string'||b.purchaseToken.length>400)return jsonRes(res,{error:'bad request'},400);
  const key='play:'+b.purchaseToken;if(db.paid[key]&&db.paid[key]!==b.pid)return jsonRes(res,{error:'token used'},400);let ok=false;try{ok=await playVerify(b.productId,b.purchaseToken)}catch(e){}
  if(!ok)return jsonRes(res,{error:'not verified'},402);db.paid[key]=b.pid;grant(a,it.id);dirty=true;return jsonRes(res,{ok:true,owned:a.owned})});return}
 const f=path.join(__dirname,'..','public',u.pathname==='/'?'index.html':path.basename(u.pathname));
 fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end('not found')}const ext=path.extname(f);res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'}[ext]||'application/octet-stream'});res.end(d)})});
server.on('upgrade',(req,sock)=>{if(!req.url.startsWith('/ws')||!req.headers['sec-websocket-key']){sock.destroy();return}
 sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
 const s={sock,buf:Buffer.alloc(0),closed:false,acc:null,pid:null,entry:null,match:null,side:0,last:Date.now(),cnt:0,cntT:Date.now()};
 sock.setNoDelay(true);
 sock.on('data',d=>{s.buf=Buffer.concat([s.buf,d]);try{parse(s)}catch(e){close(s)}});sock.on('close',()=>onClose(s));sock.on('error',()=>{});});
function parse(s){while(s.buf.length>=2){const b0=s.buf[0],b1=s.buf[1],op=b0&15,masked=!!(b1&128);let len=b1&127,off=2;
  if(len===126){if(s.buf.length<4)return;len=s.buf.readUInt16BE(2);off=4}else if(len===127){if(s.buf.length<10)return;len=Number(s.buf.readBigUInt64BE(2));off=10}
  if(!(b0&128)||len>4096||!masked)return close(s);const need=off+4+len;if(s.buf.length<need)return;const mk=s.buf.slice(off,off+4),pl=Buffer.from(s.buf.slice(off+4,need));for(let i=0;i<pl.length;i++)pl[i]^=mk[i&3];s.buf=s.buf.slice(need);
  if(op===8)return close(s);if(op===9){try{s.sock.write(Buffer.from([0x8a,0]))}catch(e){}continue}if(op!==1)continue;
  const now=Date.now();if(now-s.cntT>1000){s.cnt=0;s.cntT=now}if(++s.cnt>400)return close(s);s.last=now;let m;try{m=JSON.parse(pl.toString())}catch(e){continue}handle(s,m)}}
function close(s){if(s.closed)return;try{s.sock.end()}catch(e){}onClose(s)}
function onClose(s){if(s.closed)return;s.closed=true;leaveRoom(s);if(s.entry){const i=queue.indexOf(s.entry);if(i>=0)queue.splice(i,1);s.entry=null}if(s.match)finish(s.match,1-s.side,'disconnect')}
function handle(s,m){switch(m.t){
 case'hello':{const a=auth(m.pid,m.token,m.name);if(!a){send(s,{t:'err',m:'auth'});return close(s)}if(typeof m.av==='string'&&/^[a-z]{0,10}$/.test(m.av))a.av=m.av;if(Number.isInteger(m.lv)&&m.lv>0&&m.lv<1000)a.lv=m.lv;s.acc=a;s.pid=m.pid;send(s,{t:'ok',stars:a.stars,name:a.name});break}
 case'p':send(s,{t:'p'});break;
 case'queue':{if(!s.acc||s.match||s.entry)return;if(typeof m.ch!=='string'||!/^[a-z]{2,10}$/.test(m.ch))return;const sk=typeof m.sk==='string'&&/^[a-z_]{0,24}$/.test(m.sk)?m.sk:'';
  const e={s,ch:m.ch,sk,ranked:true,t:Date.now(),dl:Date.now()+SEARCH*MM};s.entry=e;queue.push(e);tryPair();break}
 case'cancel':{if(s.entry){const i=queue.indexOf(s.entry);if(i>=0)queue.splice(i,1);s.entry=null}break}
 case'in':{const mt=s.match;if(!mt||!Number.isInteger(m.f)||!Array.isArray(m.i)||m.i.length!==7)return;send(mt.p[1-s.side],{t:'in',f:m.f,i:m.i});break}
 case'h':{const mt=s.match;if(!mt||!Number.isInteger(m.f)||!Number.isInteger(m.h))return;const r=mt.h[m.f]||(mt.h[m.f]=[null,null]);r[s.side]=m.h;if(r[0]!==null&&r[1]!==null){if(r[0]!==r[1]){mt.desync=true;finish(mt,null,'desync')}delete mt.h[m.f]}break}
 case'res':{const mt=s.match;if(!mt||(m.w!==0&&m.w!==1))return;mt.rep[s.side]=m.w;if(mt.rep[0]!==null&&mt.rep[1]!==null)finish(mt,mt.rep[0]===mt.rep[1]?m.w:null,mt.rep[0]===mt.rep[1]?'result':'mismatch');
  else if(!mt.tm)mt.tm=setTimeout(()=>{if(mt.done)return;const o=mt.p[1-s.side];finish(mt,(!o||o.closed)?m.w:null,(!o||o.closed)?'result':'timeout')},12000*MM);break}
 case'rcreate':{if(!s.acc||s.match||s.entry||s.room)return;if(typeof m.ch!=='string'||!/^[a-z]{2,10}$/.test(m.ch))return;let code;do{code=Array.from({length:5},()=>'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[crypto.randomInt(0,31)]).join('')}while(rooms.has(code));
  const r={code,host:s,guest:null,hch:m.ch,hsk:typeof m.sk==='string'&&/^[a-z_]{0,24}$/.test(m.sk)?m.sk:'',gch:'',gsk:'',map:-1};rooms.set(code,r);s.room=r;send(s,roomState(r));break}
 case'rjoin':{if(!s.acc||s.match||s.entry||s.room)return;const r=rooms.get(String(m.code||'').toUpperCase());if(!r){send(s,{t:'err',m:'room not found'});return}if(r.guest){send(s,{t:'err',m:'room full'});return}if(typeof m.ch!=='string'||!/^[a-z]{2,10}$/.test(m.ch))return;
  r.guest=s;r.gch=m.ch;r.gsk=typeof m.sk==='string'&&/^[a-z_]{0,24}$/.test(m.sk)?m.sk:'';s.room=r;roomSend(r,roomState(r));break}
 case'rset':{const r=s.room;if(!r)return;if(r.host===s){if(Number.isInteger(m.map)&&m.map>=-1&&m.map<18)r.map=m.map}if(typeof m.ch==='string'&&/^[a-z]{2,10}$/.test(m.ch)){const sk=typeof m.sk==='string'&&/^[a-z_]{0,24}$/.test(m.sk)?m.sk:'';if(r.host===s){r.hch=m.ch;r.hsk=sk}else{r.gch=m.ch;r.gsk=sk}}roomSend(r,roomState(r));break}
 case'rstart':{const r=s.room;if(!r||r.host!==s||!r.guest)return;rooms.delete(r.code);s.room=null;r.guest.room=null;startMatch({s:r.host,ch:r.hch,sk:r.hsk},{s:r.guest,ch:r.gch,sk:r.gsk},false,r.map,true);break}
 case'rleave':leaveRoom(s);break
 case'ff':{if(s.match)finish(s.match,1-s.side,'forfeit');break}}}
function roomSend(r,o){send(r.host,o);send(r.guest,o)}
function roomState(r){return{t:'roomup',code:r.code,map:r.map,host:{name:r.host.acc.name,ch:r.hch,sk:r.hsk,stars:r.host.acc.stars},guest:r.guest?{name:r.guest.acc.name,ch:r.gch,sk:r.gsk,stars:r.guest.acc.stars}:null}}
function leaveRoom(s,why){const r=s.room;if(!r)return;s.room=null;if(r.host===s){rooms.delete(r.code);if(r.guest){r.guest.room=null;send(r.guest,{t:'roomx',why:why||'host left'})}}else if(r.guest===s){r.guest=null;send(r.host,roomState(r))}}
function tryPair(){for(let i=0;i<queue.length;i++)for(let j=i+1;j<queue.length;j++){const a=queue[i],b=queue[j];if(a.s.pid===b.s.pid)continue;const wt=Date.now()-Math.min(a.t,b.t),allow=wt<WIDEN1*MM?6:wt<WIDEN2*MM?15:999;if(Math.abs(a.s.acc.stars-b.s.acc.stars)<=allow){queue.splice(j,1);queue.splice(i,1);return startMatch(a,b),tryPair()}}}
function startMatch(a,b,ranked=true,stage,keep){if(!keep&&Math.random()<.5)[a,b]=[b,a];const mid=crypto.randomBytes(6).toString('hex'),m={mid,p:[a.s,b.s],seed:crypto.randomInt(1,2**31-1),stage:(Number.isInteger(stage)&&stage>=0&&stage<18)?stage:crypto.randomInt(0,18),ranked,t:Date.now(),h:{},rep:[null,null],done:false,desync:false};matches.set(mid,m);
 [a,b].forEach((e,i)=>{const o=i?a:b;e.s.match=m;e.s.side=i;e.s.entry=null;send(e.s,{t:'match',mid,ranked,side:i,seed:m.seed,stage:m.stage,me:{name:e.s.acc.name,stars:e.s.acc.stars,ch:e.ch,sk:e.sk},opp:{name:o.s.acc.name,stars:o.s.acc.stars,ch:o.ch,sk:o.sk}})})}
function finish(m,w,reason){if(m.done)return;m.done=true;clearTimeout(m.tm);matches.delete(m.mid);const ok=m.ranked&&!m.desync&&w!==null&&(Date.now()-m.t)/1000>=15*MM&&reason!=='desync'&&reason!=='mismatch'&&reason!=='timeout';
 if(ok){const W=m.p[w].acc,L=m.p[1-w].acc;addStars(W,1);addStars(L,-1);W.wins++;L.losses++;dirty=true}
 m.p.forEach((s,i)=>{if(!s)return;s.match=null;send(s,{t:'end',reason,win:w===i,draw:w===null,counted:ok,stars:s.acc.stars})})}
setInterval(()=>{const now=Date.now();tryPair();for(let i=queue.length-1;i>=0;i--){const e=queue[i];if(now>=e.dl){queue.splice(i,1);e.s.entry=null;send(e.s,{t:'noopp'})}}
 for(const [k,v] of tickets)if(now-v.t>3600000)tickets.delete(k);
 for(const s of wsAll())if(now-s.last>45000)close(s)},250).unref();
const conns=new Set();server.on('connection',k=>{});function wsAll(){const r=[];for(const m of matches.values())r.push(...m.p);for(const e of queue)r.push(e.s);return r}
if(require.main===module)server.listen(PORT,()=>console.log('Dark Kombat server on :'+PORT));
module.exports={server};
