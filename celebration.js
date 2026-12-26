// A fresh sale produces one announcement per open tab. Audio needs a user gesture.
let saleReady=false,lastSaleId=null,saleAudioEnabled=false,saleAudioContext=null,saleOverlayTimeout;
function announceAuctionChange(previous,next){
  if(!previous||!next||!saleAudioEnabled||!('speechSynthesis' in window))return;
  const old=previous.current,current=next.current;
  if(!current)return;
  let message='';
  if(current.status==='ready'&&(!old||old.player!==current.player||old.status!=='ready')){
    const player=next.players.find(p=>p.id===current.player);
    if(player)message='Next player is '+player.name;
  }else if(current.team&&(!old||old.player!==current.player||old.team!==current.team||old.price!==current.price)){
    const team=next.teams.find(t=>t.id===current.team);
    if(team)message='Now the current bid is with '+team.name;
  }
  if(message){try{let utterance=new SpeechSynthesisUtterance(message);utterance.lang='en-IN';window.speechSynthesis.speak(utterance)}catch{}}
}
function toggleSaleAudio(){
  saleAudioEnabled=!saleAudioEnabled;
  if(saleAudioEnabled){
    try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){saleAudioContext??=new Audio();saleAudioContext.resume().catch(()=>{})}}catch{}
    try{if('speechSynthesis' in window){let intro=new SpeechSynthesisUtterance('Sound enabled');intro.lang='en-IN';window.speechSynthesis.speak(intro)}}catch{}
  }
  const button=document.getElementById('sale-audio-toggle');
  if(button){button.textContent=saleAudioEnabled?'Sound on':'Enable sound';button.setAttribute('aria-pressed',String(saleAudioEnabled))}
}
function announceSale(sale){
  if(!saleReady){saleReady=true;lastSaleId=sale?.id||null;return}
  if(!sale){lastSaleId=null;return}
  if(sale.id===lastSaleId)return;
  lastSaleId=sale.id;
  const previous=document.getElementById('sale-overlay');if(previous)previous.remove();clearTimeout(saleOverlayTimeout);
  const overlay=document.createElement('div');overlay.id='sale-overlay';overlay.className='sale-overlay';overlay.setAttribute('role','status');overlay.setAttribute('aria-live','polite');
  const panel=document.createElement('div');panel.className='sale-panel';
  const title=document.createElement('div');title.className='sale-kicker';title.textContent=sale.free?'FREE DRAW':'SOLD!';
  const player=document.createElement('strong');player.className='sale-player';player.textContent=sale.player;
  const line=document.createElement('p');line.textContent=sale.team+' got '+sale.player+(sale.free?' for free':' for ₹'+sale.price);
  const close=document.createElement('button');close.className='sale-close';close.type='button';close.textContent='Close';close.onclick=()=>overlay.remove();
  panel.append(title,player,line,close);overlay.append(panel);
  for(let i=0;i<28;i++){let piece=document.createElement('i');piece.className='confetti';piece.style.left=((i*37)%100)+'%';piece.style.setProperty('--delay',(i%7)*0.09+'s');piece.style.setProperty('--hue',(i*47)%360);overlay.append(piece)}
  document.body.append(overlay);saleOverlayTimeout=setTimeout(()=>overlay.remove(),9000);
  if(!saleAudioEnabled)return;
  try{if(saleAudioContext){const osc=saleAudioContext.createOscillator(),gain=saleAudioContext.createGain(),now=saleAudioContext.currentTime;osc.type='sine';osc.frequency.setValueAtTime(740,now);gain.gain.setValueAtTime(0.0001,now);gain.gain.exponentialRampToValueAtTime(0.12,now+0.03);gain.gain.exponentialRampToValueAtTime(0.0001,now+0.35);osc.connect(gain);gain.connect(saleAudioContext.destination);osc.start(now);osc.stop(now+0.36)}}catch{}
  try{if('speechSynthesis' in window){let text=sale.team+' got '+sale.player+(sale.free?' for free':' for '+sale.price+' rupees');let utterance=new SpeechSynthesisUtterance(text);utterance.lang='en-IN';window.speechSynthesis.speak(utterance)}}catch{}
}
