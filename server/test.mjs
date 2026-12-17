import {spawn} from 'node:child_process';import fs from 'node:fs';import crypto from 'node:crypto';
try{fs.unlinkSync('/tmp/dk_t2.json')}catch(e){}
const port=8796,base='http://localhost:'+port,SECRET='whsec_test_secret';
const SHOP=JSON.stringify([{id:'cos_ghost',name:'COSPLAY HANTU UNGU',price:'$5',url:'https://buy.example/ghost',plink:'plink_ghost',playId:'cos_ghost'}]);
const sv=spawn('node',['server.js'],{env:{...process.env,PORT:port,MM_SCALE:'0.05',DATA_FILE:'/tmp/dk_t2.json',SHOP_JSON:SHOP,STRIPE_WEBHOOK_SECRET:SECRET,ADMIN_KEY:'adminkey123'}});
await new Promise(r=>setTimeout(r,700));let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+m)};
const T='tokentokentokentoken1';
function cli(pid,name){return new Promise(res=>{const w=new WebSocket('ws://localhost:'+port+'/ws'),c={w,msgs:[]};w.onmessage=e=>c.msgs.push(JSON.parse(e.data));w.onopen=()=>{w.send(JSON.stringify({t:'hello',pid,token:T,name,av:'ken',lv:7}));res(c)};c.send=o=>w.send(JSON.stringify(o));c.wait=(t,ms=4000)=>new Promise(r=>{const t0=Date.now(),iv=setInterval(()=>{const f=c.msgs.find(m=>m.t===t&&!m._u);if(f){f._u=1;clearInterval(iv);r(f)}else if(Date.now()-t0>ms){clearInterval(iv);r(null)}},15)})})}
const A=await cli('playerAAAA01','alice'),B=await cli('playerBBBB02','bob');await A.wait('ok');await B.wait('ok');
// ranked: no bot ever, server says noopp after the 60 s window (3 s scaled)
const t0=Date.now();A.send({t:'queue',ch:'shadow'});const no=await A.wait('noopp',6000);const dt=(Date.now()-t0)/1000;ok(no&&dt>2.7&&dt<3.8,'ranked search ends with noopp (no bot) after window: '+dt.toFixed(2)+'s');ok(!A.msgs.find(m=>m.t==='bot'),'server never offers a bot in ranked');
// two humans pair
A.send({t:'queue',ch:'shadow'});B.send({t:'queue',ch:'ken'});const ma=await A.wait('match'),mb=await B.wait('match');ok(ma&&mb&&ma.mid===mb.mid&&ma.ranked===true,'ranked pair found, ranked flag true');
await new Promise(r=>setTimeout(r,900));A.send({t:'res',mid:ma.mid,w:ma.side});B.send({t:'res',mid:mb.mid,w:ma.side});const ea=await A.wait('end');ok(ea&&ea.win&&ea.counted&&ea.stars===1,'ranked result counts (+1)');await B.wait('end');
// rooms: unranked, host picks map, guest joins, start
A.send({t:'rcreate',ch:'zayn',sk:''});const r1=await A.wait('roomup');ok(r1&&/^[A-Z0-9]{5}$/.test(r1.code)&&r1.host.ch==='zayn'&&!r1.guest,'room created with 5-char code');
B.send({t:'rjoin',code:r1.code.toLowerCase(),ch:'jax'});const r2=await A.wait('roomup'),r2b=await B.wait('roomup');ok(r2.guest&&r2.guest.name==='BOB'&&r2b.guest.ch==='jax','guest joined (code case-insensitive), both notified');
A.send({t:'rset',map:5});const r3=await B.wait('roomup');ok(r3&&r3.map===5,'host map change reaches guest');A.msgs.forEach(m=>m._u=1);B.send({t:'rset',map:9,ch:'ken'});const r4=await A.wait('roomup');ok(r4.map===5&&r4.guest.ch==='ken','guest cannot change map, can change character');
B.send({t:'rstart'});await new Promise(r=>setTimeout(r,200));ok(!A.msgs.find(m=>m.t==='match'&&!m._u),'only host can start');A.send({t:'rstart'});const m1=await A.wait('match'),m2=await B.wait('match');ok(m1&&m2&&m1.ranked===false&&m1.stage===5&&m1.me.ch==='zayn'&&m2.me.ch==='ken','room match starts unranked on chosen map with chosen characters');
await new Promise(r=>setTimeout(r,900));A.send({t:'res',mid:m1.mid,w:m1.side});B.send({t:'res',mid:m2.mid,w:m1.side});const re=await A.wait('end');ok(re&&re.win&&!re.counted&&re.stars===1,'room match does not change rank');await B.wait('end');
const C=await cli('playerCCCC03','carol');await C.wait('ok');C.send({t:'rjoin',code:'ZZZZZ',ch:'ken'});ok((await C.wait('err'))?.m==='room not found','joining unknown room rejected');
// shop + Stripe webhook (signature) + grant + play verify guards
const shop=await (await fetch(base+'/api/shop?pid=playerAAAA01&token='+T)).json();ok(shop.items[0].price==='$5'&&shop.items[0].url.includes('client_reference_id=playerAAAA01')&&!JSON.stringify(shop).includes('plink'),'shop lists item, price, checkout url with player ref, hides internals');
const ev=JSON.stringify({type:'checkout.session.completed',data:{object:{id:'cs_1',payment_status:'paid',client_reference_id:'playerAAAA01',payment_link:'plink_ghost'}}}),ts=Math.floor(Date.now()/1000),sig=crypto.createHmac('sha256',SECRET).update(ts+'.'+ev).digest('hex');
let r=await fetch(base+'/api/stripe',{method:'POST',headers:{'stripe-signature':`t=${ts},v1=bad`},body:ev});ok(r.status===400,'webhook with bad signature rejected');
r=await fetch(base+'/api/stripe',{method:'POST',headers:{'stripe-signature':`t=${ts},v1=${sig}`},body:ev});ok(r.status===200,'webhook with valid signature accepted');
let me=await (await fetch(base+'/api/me?pid=playerAAAA01&token='+T)).json();ok(me.owned.includes('cos_ghost'),'item granted to the buyer after payment');
await fetch(base+'/api/stripe',{method:'POST',headers:{'stripe-signature':`t=${ts},v1=${sig}`},body:ev});me=await (await fetch(base+'/api/me?pid=playerAAAA01&token='+T)).json();ok(me.owned.filter(x=>x==='cos_ghost').length===1,'replayed webhook does not duplicate');
const oldts=ts-1000,oldsig=crypto.createHmac('sha256',SECRET).update(oldts+'.'+ev).digest('hex');r=await fetch(base+'/api/stripe',{method:'POST',headers:{'stripe-signature':`t=${oldts},v1=${oldsig}`},body:ev});ok(r.status===400,'stale webhook timestamp rejected');
r=await fetch(base+'/api/grant',{method:'POST',headers:{'x-admin-key':'nope'},body:JSON.stringify({pid:'playerBBBB02',item:'cos_ghost'})});ok(r.status===403,'manual grant needs admin key');
r=await fetch(base+'/api/grant',{method:'POST',headers:{'x-admin-key':'adminkey123'},body:JSON.stringify({pid:'playerBBBB02',item:'cos_ghost'})});ok(r.status===200,'manual grant works with admin key');
r=await fetch(base+'/api/play/verify',{method:'POST',body:JSON.stringify({pid:'playerBBBB02',token:T,productId:'cos_ghost',purchaseToken:'abc'})});ok(r.status===402,'Play purchase without Google credentials is NOT granted');
const lb=await (await fetch(base+'/api/lb')).json();ok(lb.rows[0].av==='ken'&&lb.rows[0].lv===7&&lb.rows.every(x=>x.name),'leaderboard has only real accounts with avatar+level');
console.log(`\n${pass} passed, ${fail} failed`);sv.kill();process.exit(fail?1:0)
