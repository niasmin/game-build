import {offline} from './offline.js'

// Prefer a duplex connection. If the web host refuses upgrades, use JSON polling.
export function connect(onMessage,onClose){
  if(window.assets) return offline(onMessage)
  let closed=false,started=false,polling=false,socket,key,timer
  const queued=[]
  function fail(code){
    if(closed)return
    closed=true
    clearTimeout(timer)
    onClose(code)
  }
  async function post(url,body){
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(9000),keepalive:!!body.close})
    if(!res.ok)throw Error('Transport '+res.status)
    return await res.json()
  }
  async function poll(){
    if(closed)return
    const t=performance.now()
    let incoming
    try{incoming=await post('/poll',{key,messages:queued.splice(0)})}catch{return fail()}
    if(closed)return
    for(const msg of incoming)onMessage(msg)
    timer=setTimeout(poll,Math.max(0,55-(performance.now()-t)))
  }
  async function fallback(){
    if(closed||polling||started)return
    polling=true
    clearTimeout(timer)
    socket?.close()
    try{key=(await post('/connect',{})).key}catch{return fail()}
    poll()
  }
  try{
    socket=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws')
    timer=setTimeout(fallback,3200)
    socket.onmessage=e=>{
      if(closed||polling)return
      clearTimeout(timer)
      started=true
      onMessage(JSON.parse(e.data))
    }
    socket.onclose=e=>{if(!polling)started?fail(e.code):fallback()}
  }catch{fallback()}
  return {
    send(obj){
      if(closed)return
      if(polling){if(queued.length<96)queued.push(obj)}
      else if(socket.readyState===1)socket.send(JSON.stringify(obj))
    },
    close(){
      closed=true
      clearTimeout(timer)
      socket?.close()
      if(key)post('/poll',{key,messages:[],close:true}).catch(()=>{})
    }
  }
}
