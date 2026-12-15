// Relay signaling only. Camera and microphone tracks stay on peer connections.
const {WebSocketServer}=require('ws');
module.exports=function(server,account,rooms){
  const wss=new WebSocketServer({server,path:'/live',maxPayload:65536});
  wss.on('connection',(socket,req)=>{
    const name=account(req);
    if(process.env.NODE_ENV==="production"&&!req.socket.encrypted&&!(process.env.RENDER==="true"&&req.headers["x-forwarded-proto"]==="https"))return socket.close(4403);
    const hosts=[req.headers.host];
    if(process.env.ARENA_PREVIEW&&req.headers['x-forwarded-host'])hosts.push(req.headers['x-forwarded-host'].split(',')[0].trim());
    if(!name)return socket.close(4401,'Login required');
    if(!hosts.some(h=>['https://'+h,'http://'+h].includes(req.headers.origin)))return socket.close(4403,'Origin mismatch');
    let host,room;
    const send=(s,p)=>{if(s?.readyState===1)s.send(JSON.stringify(p))};
    socket.on('message',raw=>{
      try{
        if(account(req)!==name)return socket.close();
        const {action,target,data}=JSON.parse(raw);
        if(!room){
          if(action==='start'&&!rooms.has(name)){
            host=true;room={owner:socket,viewers:new Map()};rooms.set(name,room);send(socket,{action:'ready'});
          }else if(action==='watch'&&rooms.has(target)){
            room=rooms.get(target);if(room.viewers.size>=8||room.viewers.has(name))return socket.close();
            room.viewers.set(name,socket);send(room.owner,{action:'join',from:name});
          }else socket.close();
        }else if(action==='signal')send(host?room.viewers.get(target):room.owner,{action,from:name,data});
      }catch{socket.close()}
    });
    socket.on('close',()=>{
      if(host){rooms.delete(name);for(const v of room.viewers.values())v.close()}
      else if(room?.viewers.get(name)===socket){room.viewers.delete(name);send(room.owner,{action:'leave',from:name})}
    });
  });
};
