// Two independent LiveKit rooms; credentials are issued by the server.
let liveRoom=null,liveStream=null,liveMode='',liveSlot=null,liveRemote=[];
let liveKitLoading;
function ensureLiveKit(){if(window.LivekitClient)return Promise.resolve();if(!liveKitLoading)liveKitLoading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/livekit-client.js';script.onload=resolve;script.onerror=()=>{liveKitLoading=null;reject(Error('Unable to load live video'))};document.head.append(script)});return liveKitLoading}
async function liveRequest(url,data){let response=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});let result=await response.json();if(!response.ok)throw Error(result.error||'Live video is unavailable');return result}
function liveMessage(message){let p=document.getElementById('live-message');if(p)p.textContent=message}
function liveMount(){
  const box=document.getElementById('live-slots');if(!box)return;
  const video=document.getElementById('live-video');
  if(video&&liveStream){video.srcObject=liveStream;video.muted=liveMode==='broadcast'||liveMode==='preview';video.play().catch(()=>{})}
  const remote=document.getElementById('live-remote');if(remote){remote.replaceChildren(...liveRemote);for(const el of liveRemote)el.play().catch(()=>{})}
  if(liveMode)liveMessage(liveMode==='broadcast'?'You are live in match '+liveSlot+'. Keep this page open.':liveMode==='preview'?'Camera preview is ready. Select a match and go live.':'Watching live match '+liveSlot+'.');
  refreshLiveSlots();
}
async function refreshLiveSlots(){
  const box=document.getElementById('live-slots');if(!box)return;
  try{let s=await liveRequest('/live/status');if(!document.getElementById('live-slots'))return;
    if(!s.configured){box.innerHTML='<p>Live video is not configured yet. The administrator needs to connect a live video service.</p>';return}
    box.innerHTML=s.slots.map(x=>'<div class="line"><div><b>Match '+x.slot+'</b><p class="muted">'+(x.live?esc(x.label)+' · LIVE':'Not live right now')+'</p></div>'+(x.live?'<button class="btn light" onclick="watchLive('+x.slot+')">Watch</button>':'')+'</div>').join('');
  }catch(e){box.textContent='Live status is temporarily unavailable.'}
}
async function previewCamera(){
  try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera needs HTTPS and a supported browser.');await stopLive();liveStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:true});liveMode='preview';liveMount()}catch(e){liveMessage('Camera could not open. Check camera and microphone permissions. '+e.message)}
}
async function startLive(){
  if(liveMode!=='preview'||!liveStream){liveMessage('Open your camera first.');return}
  const slot=Number(document.getElementById('live-slot').value),label=document.getElementById('live-label').value.trim();
  if(!label){liveMessage('Enter the match name first.');return}
  let room;
  try{liveMessage('Connecting broadcast…');await ensureLiveKit();let info=await liveRequest('/live/token',{slot,publish:true,key,label});room=new LivekitClient.Room({adaptiveStream:true,dynacast:true});await room.connect(info.url,info.token);for(const track of liveStream.getTracks())await room.localParticipant.publishTrack(track);liveRoom=room;liveMode='broadcast';liveSlot=slot;room.on(LivekitClient.RoomEvent.Disconnected,()=>{if(liveRoom===room){liveRoom=null;liveMode='preview';liveMount();liveMessage('Broadcast disconnected. Check your connection and try again.')}});liveMount()}
  catch(e){if(room)await room.disconnect();liveMessage('Could not start broadcasting: '+e.message)}
}
async function watchLive(slot){
  try{await stopLive();liveMessage('Connecting to match '+slot+'…');await ensureLiveKit();let info=await liveRequest('/live/token',{slot,publish:false});let room=new LivekitClient.Room({adaptiveStream:true,dynacast:true});liveRoom=room;liveMode='watch';liveSlot=slot;room.on(LivekitClient.RoomEvent.TrackSubscribed,(track)=>{let element=track.attach();element.autoplay=true;element.playsInline=true;element.controls=true;if(track.kind==='video')element.style.cssText='width:100%;max-height:420px;background:#000;border-radius:12px';liveRemote.push(element);liveMount()});room.on(LivekitClient.RoomEvent.TrackUnsubscribed,(track)=>{let removed=track.detach();liveRemote=liveRemote.filter(el=>!removed.includes(el));removed.forEach(el=>el.remove())});room.on(LivekitClient.RoomEvent.Disconnected,()=>{if(liveRoom===room){liveRoom=null;liveMode='';liveRemote=[];liveMount();liveMessage('The live connection ended.')}});await room.connect(info.url,info.token);liveMount()}
  catch(e){await stopLive();liveMessage('Could not watch the match: '+e.message)}
}
async function stopLive(){let room=liveRoom;liveRoom=null;if(room)await room.disconnect();if(liveStream)liveStream.getTracks().forEach(t=>t.stop());liveStream=null;liveRemote.forEach(el=>el.remove());liveRemote=[];liveMode='';liveSlot=null;liveMount()}
setInterval(()=>{if(document.getElementById('live-slots'))refreshLiveSlots()},10000);
