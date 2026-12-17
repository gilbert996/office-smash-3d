'use strict';
// Optional desktop mode. No packages, external signalling or internet connection needed.
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFile} = require('node:child_process');
const LO='127.0.0.1';
const GAME=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const ipv4=s=>s.split('.').reduce((r,v)=>r<<8|Number(v),0);
function isPrivate(s){
 const [a,b]=s.split('.').map(Number);
 return a===10||a===192&&b===168||a===172&&b>=16&&b<32
}
function pickNetwork(){
 const all=[];
 for(const [name,entries] of Object.entries(os.networkInterfaces())){
  for(const it of entries){
   if(it.internal||!(it.family==='IPv4'||it.family===4)||!isPrivate(it.address)||!it.netmask||it.netmask==='0.0.0.0')continue;
   let score=/wi-?fi|wlan|无线|以太网|ethernet|^en\d|^enp|^eth\d/i.test(name)?10:1;
   if(/virtual|vmware|vethernet|vpn|docker|hyper-v|tailscale|tunnel|tun\d|tap-|wsl|zerotier|bluetooth|vmnet|本地连接\*/i.test(name))score=-10;
   all.push({name,ip:it.address,mask:it.netmask,score})
  }
 }
 all.sort((a,b)=>b.score-a.score);
 const chosen=process.env.LAN_IP?all.find(i=>i.ip===process.env.LAN_IP):all[0];
 if(!chosen)throw Error('没有找到可用的局域网 IPv4 地址。请连接 Wi-Fi 或有线网络后重试。');
 if(all.length>1)console.log('可用网卡\n'+all.map(i=>'  '+i.name+'  '+i.ip).join('\n'));
 return chosen
}

// Minimal bounded WebSocket endpoint for JSON game messages from browsers.
function connectSocket(socket,head,local,rooms){
 let room=null,guestId=0,closed=false,buf=Buffer.alloc(0),fragment=null;
 socket.setNoDelay(true);
 socket.setTimeout(10000);
 const client={send,stop};
 function detach(){
  if(closed)return;
  closed=true;
  if(!room)return;
  if(guestId){
   room.players.delete(guestId);
   room.host.send({op:'left',id:guestId})
  }else{
   rooms.delete(room.code);
   for(const other of [...room.players.values()])other.stop()
  }
 }
 function stop(){
  if(closed)return;
  detach();
  if(!socket.destroyed){socket.end(Buffer.from([136,0]));socket.setTimeout(1200,()=>socket.destroy())}
 }
 socket.on('error',()=>{detach();socket.destroy()});
 socket.on('timeout',stop);
 socket.on('close',detach);
 socket.on('end',stop);
 function frame(op,payload){
  if(closed||socket.destroyed)return;
  const n=payload.length;
  if(n>32768||socket.writableLength>512*1024){stop();return}
  const header=n<126?Buffer.from([128|op,n]):Buffer.from([128|op,126,n>>>8,n&255]);
  socket.write(Buffer.concat([header,payload]))
 }
 function send(obj){if(!closed)frame(1,Buffer.from(JSON.stringify(obj)))}
 function reject(why){send({op:'error',why});stop()}
 function message(bytes){
  let m;
  try{m=JSON.parse(bytes.toString('utf8'))}catch{return stop()}
  if(!m||typeof m!=='object')return stop();
  if(!room){
   if(typeof m.code!=='string'||!/^[A-HJ-NP-Z2-9]{12}$/.test(m.code))return reject('unknown');
   socket.setTimeout(50000);
   if(m.op==='create'){
    if(!local||rooms.has(m.code)||rooms.size>=12)return reject('unknown');
    room={code:m.code,host:client,players:new Map(),next:1};
    rooms.set(room.code,room);socket.setTimeout(0);send({op:'ready'});return
   }
   const target=rooms.get(m.code);
   if(m.op!=='join'||!target)return reject('unknown');
   if(target.players.size>=5)return reject('full');
   room=target;guestId=room.next++;room.players.set(guestId,client);
   const event={op:'peer',id:guestId};
   target.host.send(event);send(event);return
  }
  if(!guestId&&m.op==='kick'){room.players.get(m.id)?.stop();return}
  if(m.op!=='data'||typeof m.data?.t!=='string')return;
  // A guest can only send to its own host under its server-assigned ID.
  const id=guestId||m.id;
  const destination=guestId?room.host:room.players.get(id);
  destination?.send({op:'data',id,data:m.data})
 }
 function read(chunk){
  if(closed)return;
  if(buf.length+chunk.length>256*1024)return stop();
  buf=buf.length?Buffer.concat([buf,chunk]):chunk;
  while(!closed&&buf.length>=2){
   const fin=buf[0]&128,op=buf[0]&15;
   if(buf[0]&112||!(buf[1]&128))return stop();
   let size=buf[1]&127,at=2;
   if(size===127)return stop();
   if(size===126){
    if(buf.length<4)return;
    size=buf.readUInt16BE(2);at+=2
   }
   if(size>32768||op>=8&&(!fin||size>125))return stop();
   if(buf.length<at+4+size)return;
   const key=buf.subarray(at,at+4);at+=4;
   const data=buf.subarray(at,at+size);
   buf=buf.subarray(at+size);
   for(let i=0;i<size;i++)data[i]^=key[i&3];
   if(op===8)return stop();
   if(op===9){frame(10,data);continue}
   if(op===10)continue;
   if(op===1&&!fragment){if(fin)message(data);else fragment=Buffer.from(data)}
   else if(op===0&&fragment){
    if(fragment.length+size>32768)return stop();
    fragment=Buffer.concat([fragment,data]);
    if(fin){const whole=fragment;fragment=null;message(whole)}
   }else return stop()
  }
 }
 socket.on('data',read);
 if(head.length)read(head)
}

async function launch({ip,mask},startPort=8787){
 const rooms=new Map(),maskNum=ipv4(mask);
 for(let port=startPort;port<startPort+12;port++){
  const base='http://'+ip+':'+port+'/',home='http://'+LO+':'+port+'/';
  const servers=[];
  try{
   for(const addr of [LO,ip]){
    const local=addr===LO,host=addr+':'+port;
    const html=GAME.replace('<body>','<body data-lan-base="'+base+'" data-lan-host="'+(local?'1':'0')+'">');
    function allowed(req){
     const src=req.socket.remoteAddress;
     return req.headers.host===host&&req.method==='GET'&&
      (local?src===LO:src&&((ipv4(src)&maskNum)===(ipv4(ip)&maskNum)))
    }
    const server=http.createServer((req,res)=>{
     const url=req.url.split('?')[0];
     if(!allowed(req)||!['/','/index.html'].includes(url)){res.writeHead(404);res.end();return}
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
     res.end(html)
    });
    server.maxConnections=48;
    server.on('upgrade',(req,socket,head)=>{
     const h=req.headers,key=h['sec-websocket-key'];
     if(!allowed(req)||req.url!=='/play'||h.origin!=='http://'+host||
      h.upgrade?.toLowerCase()!=='websocket'||h['sec-websocket-version']!=='13'||
      !/^[A-Za-z0-9+/]{22}==$/.test(key||'')){socket.destroy();return}
     const accept=createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
     socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
     connectSocket(socket,head,local,rooms)
    });
    await new Promise((resolve,reject)=>{
     server.once('error',reject);
     server.listen(port,addr,()=>{server.off('error',reject);resolve()})
    });
    servers.push(server)
   }
   return {base,home,servers,rooms}
  }catch(e){
   for(const s of servers)s.close();
   if(e.code!=='EADDRINUSE')throw e
  }
 }
 throw Error('开房端口已占用，请关闭之前的开房窗口后重试。')
}
if(require.main===module){
 (async()=>{
  const iface=pickNetwork(),{home,base}=await launch(iface);
  console.log('\n工位大拆迁 · 局域网联机\n');
  console.log('房主打开 '+home+'  并点击「创建局域网房间」。');
  console.log('选用网卡 '+iface.name+'  '+base);
  console.log('请复制游戏房间内的完整链接发给好友。');
  console.log('请保留此窗口和房主页面，按 Ctrl+C 或关闭窗口可停止服务。\n');
  if(process.argv.includes('--open')&&process.platform==='win32'){
   execFile('explorer.exe',[home],()=>{})
  }
 })().catch(err=>{console.error('开房失败\n'+err.message);process.exitCode=1})
}else module.exports={launch,pickNetwork};
