const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {AccessToken,RoomServiceClient}=require('livekit-server-sdk');
const {Pool}=require('pg');
const file=path.join(__dirname,'data.json'),id=()=>crypto.randomBytes(24).toString('hex');
const isNew=!fs.existsSync(file);
let db=!isNew?JSON.parse(fs.readFileSync(file)):{admin:process.env.ADMIN_KEY||id(),min:6,teams:[],players:[],current:null,history:[]};
if(isNew){fs.writeFileSync(file,JSON.stringify(db,null,2));require('child_process').execFileSync(process.execPath,[path.join(__dirname,'setup.js')]);db=JSON.parse(fs.readFileSync(file))}
const newRules=()=>({base:2,budget:100,max:35,increments:[0.5,1,2,5,10],seconds:180});
db.rules??=newRules();
const legacyRules=()=>db.rules.base===100&&db.rules.budget===1000&&db.rules.seconds===30;
if(legacyRules()&&!db.history.length&&db.current?.status!=='running'&&db.teams.every(t=>t.squad.length===1&&t.budget===1000)){db.rules=newRules();db.teams.forEach(t=>t.budget=100)}
db.tournament??={fixtures:[],events:[],gallery:[],live:''};
db.edition??='SSL 11';
const clients=new Set(), save=()=>fs.writeFileSync(file,JSON.stringify(db,null,2));
const pool=process.env.DATABASE_URL?new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:true},max:3}):null;
let queue=Promise.resolve(),dirty=false;
function notify(kind='full'){
  let message=kind==='auction'?{kind:'auction',serverNow:Date.now(),current:db.current,
    teams:db.teams.map(t=>({id:t.id,name:t.name,budget:t.budget,squad:t.squad})),
    players:db.players.map(p=>({id:p.id,name:p.name,status:p.status,team:p.team})),
    history:db.history,lastSale:db.lastSale||null}:{kind:'refresh'};
  const frame='data: '+JSON.stringify(message)+'\n\n';
  for(const c of clients)c.write(frame);
}
function withDatabase(fn){
  if(!pool)return fn();
  const run=queue.then(async()=>{const client=await pool.connect();try{
    await client.query('BEGIN');
    const result=await client.query('SELECT payload FROM ssl_portal_state WHERE id=1 FOR UPDATE');
    if(!result.rows.length)throw Error('Database is not initialized');
    db=result.rows[0].payload;dirty=false;
    const value=await fn();
    const changed=dirty;
    if(changed)await client.query('UPDATE ssl_portal_state SET payload=$1::jsonb WHERE id=1',[JSON.stringify(db)]);
    await client.query('COMMIT');
    if(changed)notify(changed);
    return value;
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}});
  queue=run.catch(()=>{});return run;
}
const liveConfig=()=>process.env.LIVEKIT_URL&&process.env.LIVEKIT_API_KEY&&process.env.LIVEKIT_API_SECRET;
const roomName=slot=>'ssl-live-'+slot;
const liveClient=()=>new RoomServiceClient(process.env.LIVEKIT_URL.replace(/^wss:/,'https:').replace(/^ws:/,'http:'),process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET);
const json=(res,code,value)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
function update(kind='full'){if(pool)dirty=dirty==='full'||kind==='full'?'full':'auction';else{save();notify(kind)}}
function closeAuction(){let a=db.current;if(!a||a.status!=='running')return;let now=Date.now();if(now<a.ends&&(a.team||!a.firstBidEnds||now<a.firstBidEnds))return;let p=db.players.find(p=>p.id===a.player);if(a.team){let t=db.teams.find(t=>t.id===a.team);t.budget-=a.price;t.squad.push(p.name);p.status='sold';p.team=t.name;db.history.unshift(`${p.name} sold to ${t.name} for ₹${a.price}`);db.lastSale={id:id(),player:p.name,team:t.name,price:a.price,free:false}}else{p.status='unsold';db.history.unshift(`${p.name} was unsold`)}a.status='closed';update('auction')}
setInterval(()=>{if(db.current?.status!=='running')return;if(pool)withDatabase(()=>closeAuction()).catch(()=>{});else closeAuction()},1000);
function view(){return {serverNow:Date.now(),storage:pool?'database':'local',edition:db.edition,min:db.min,rules:db.rules,teams:db.teams.map(({secret,...t})=>t),players:db.players,current:db.current,history:db.history,tournament:db.tournament,lastSale:db.lastSale||null}}
async function handler(req,res){let u=new URL(req.url,'http://localhost');
if(pool&&u.pathname==='/api'&&!req.stateLocked){try{let output=await withDatabase(async()=>{let result={status:200,headers:{},body:''},capture={writeHead:(status,headers)=>{result.status=status;result.headers=headers||{}},end:body=>{result.body=body||''}};req.stateLocked=true;await handler(req,capture);return result});res.writeHead(output.status,output.headers);res.end(output.body)}catch(e){json(res,503,{error:'Database unavailable. No changes were saved; please retry.'})}return}
if(u.pathname==='/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(': connected\n\n');clients.add(res);const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),20000);req.on('close',()=>{clearInterval(heartbeat);clients.delete(res)});return}
if(u.pathname==='/livekit-client.js'||u.pathname==='/live.js'||u.pathname==='/celebration.js'){res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8'});let asset=u.pathname==='/livekit-client.js'?path.join(__dirname,'node_modules','livekit-client','dist','livekit-client.umd.js'):path.join(__dirname,u.pathname.slice(1));fs.createReadStream(asset).pipe(res);return}
if(u.pathname==='/live/status'&&req.method==='GET'){if(!liveConfig()){json(res,200,{configured:false,slots:[]});return}try{let client=liveClient(),rooms=await client.listRooms([roomName(1),roomName(2)]),slots=[];for(const slot of [1,2]){if(!rooms.some(r=>r.name===roomName(slot))){slots.push({slot,live:false});continue}let people=await client.listParticipants(roomName(slot)),publisher=people.find(p=>p.identity.startsWith('publisher-'));let label='Live match';if(publisher){try{label=JSON.parse(publisher.metadata||'{}').label||label}catch{}}slots.push({slot,live:!!publisher,label})}json(res,200,{configured:true,slots})}catch(e){json(res,503,{error:'Live video service unavailable. Please try again.'})}return}
if(u.pathname==='/live/token'&&req.method==='POST'){try{let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>5000)throw Error('Request too large');chunks.push(c)}let x=JSON.parse(Buffer.concat(chunks)),slot=Number(x.slot),publish=x.publish===true;if(!liveConfig())throw Error('Live video is not configured yet');if(![1,2].includes(slot))throw Error('Choose a valid live match');if(publish&&x.key!==db.admin)throw Error('Admin access required');let label=String(x.label||'Live match').trim().slice(0,100)||'Live match';if(publish){let client=liveClient(),rooms=await client.listRooms([roomName(slot)]);if(rooms.length){let people=await client.listParticipants(roomName(slot));if(people.some(p=>p.identity.startsWith('publisher-')))throw Error('This match is already broadcasting. Choose the other live slot.')}}let at=new AccessToken(process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET,{identity:(publish?'publisher-':'viewer-')+id(),name:publish?'Match broadcaster':'Spectator',metadata:publish?JSON.stringify({label}):'',ttl:'10m'});at.addGrant({roomJoin:true,room:roomName(slot),canPublish:publish,canSubscribe:!publish,canPublishData:false});json(res,200,{url:process.env.LIVEKIT_URL,token:await at.toJwt()})}catch(e){json(res,400,{error:e.message||'Unable to join live video'})}return}
if(u.pathname==='/api'&&req.method==='GET'){closeAuction();let key=u.searchParams.get('key'),team=db.teams.find(t=>t.secret===key);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({...view(),role:key===db.admin?'admin':team?'manager':'spectator',teamId:team?.id,links:key===db.admin?db.teams.map(t=>({name:t.name,secret:t.secret})):[]}));return}
if(u.pathname==='/api'&&req.method==='POST'){try{let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>1e6)throw Error('Request too large');chunks.push(c)}let x=JSON.parse(Buffer.concat(chunks)),admin=x.key===db.admin,team=db.teams.find(t=>t.secret===x.key);closeAuction();let a=db.current;const need=()=>{if(!admin)throw Error('Admin access required')},required=v=>{if(!String(v||'').trim())throw Error('Please complete the required fields');return String(v).trim()},num=(v,min=0)=>{v=Number(v);if(!Number.isInteger(v)||v<min)throw Error('Please enter a valid number');return v},image=v=>{v=String(v||'');if(v&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v))throw Error('Please select a valid image');if(v.length>700000)throw Error('Image is too large');return v};
switch(x.action){
case 'team':need();db.teams.push({id:id(),secret:id(),name:required(x.name),budget:db.rules.budget,squad:[required(x.manager)]});break;
case 'player':need();db.players.push({id:id(),name:required(x.name),photo:image(x.photo),status:'available'});break;
case 'removePlayer':need();{let p=db.players.find(p=>p.id===x.id);if(!p)throw Error('Player not found');if(['sold','free'].includes(p.status)||p.team)throw Error('A sold or assigned player cannot be removed');db.players=db.players.filter(p=>p.id!==x.id);if(db.current?.player===x.id)db.current=null}break;
case 'rename':need();{let t=db.teams.find(t=>t.id===x.id);if(!t)throw Error('Team not found');let old=t.name;t.name=required(x.name);db.players.forEach(p=>{if(p.team===old)p.team=t.name});db.tournament.fixtures.forEach(f=>{if(f.home===old)f.home=t.name;if(f.away===old)f.away=t.name})}break;
case 'photo':need();{let p=db.players.find(p=>p.id===x.id);if(!p)throw Error('Player not found');p.photo=image(x.photo)}break;
case 'captainPhoto':need();{let t=db.teams.find(t=>t.id===x.id);if(!t)throw Error('Team not found');t.captainPhoto=image(x.photo)}break;
case 'rules':need();if(a?.status==='running'||db.history.length)throw Error('Rules can only be changed before auction activity. Restart the auction first.');{let money=v=>{let n=Number(v);if(!Number.isFinite(n)||n<=0||!Number.isSafeInteger(n*2))throw Error('Amounts must be positive multiples of ₹0.50');return n};let budget=money(x.budget),base=money(x.base),max=money(x.max),minimum=num(x.minimum,1),seconds=num(x.seconds,1),increments=String(x.increments).split(',').map(v=>money(v.trim()));if(max<base||max>budget)throw Error('Maximum player price must be between the base price and budget');if(budget<base*(minimum-1))throw Error('Budget must cover the minimum squad at base price');db.min=minimum;db.rules={budget,base,max,seconds,increments};db.teams.forEach(t=>t.budget=budget)}break;
case 'show':need();if(a?.status==='running')throw Error('Finish the current auction first');if(!db.players.some(p=>p.id===x.id&&!['sold','free'].includes(p.status)))throw Error('Player unavailable');db.current={player:x.id,status:'ready',price:0,team:null,passes:[]};break;
case 'start':need();if(!a||a.status!=='ready'||!db.players.some(p=>p.id===a.player&&!['sold','free'].includes(p.status)))throw Error('Select an available player first');if(!db.rules.max)throw Error('Update the auction rules in Settings before starting. If old test bids exist, restart the auction first.');a.status='running';a.ends=Date.now()+db.rules.seconds*1000;a.firstBidEnds=Date.now()+60000;break;
case 'pass':if(!team||!a||a.status!=='running')throw Error('Bidding is closed');if(a.team===team.id)throw Error('The leading team cannot pass while its bid is active');a.passes??=[];if(a.passes.includes(team.id))throw Error('You have already passed on this player');a.passes.push(team.id);break;
case 'bid':if(!team||!a||a.status!=='running')throw Error('Bidding is closed');if((a.passes||[]).includes(team.id))throw Error('You passed on this player and cannot bid');if(a.team===team.id)throw Error('Your team already leads');{let amount;if(x.maximum===true){amount=db.rules.max;if(!amount)throw Error('Set a maximum player price in Settings');if(amount<=a.price)throw Error('Maximum price is already reached')}else if(!a.team){if(+x.increment!==0)throw Error('First bid must be the base price');amount=db.rules.base}else{if(!db.rules.increments.includes(+x.increment))throw Error('Choose a valid increment');amount=a.price+(+x.increment)}if(db.rules.max&&amount>db.rules.max)throw Error('The maximum player price is ₹'+db.rules.max);let reserve=Math.max(0,db.min-team.squad.length-1)*db.rules.base;if(amount>team.budget-reserve)throw Error('Insufficient budget after reserving the base price for remaining required players');a.price=amount;a.team=team.id;if(db.rules.max&&amount===db.rules.max){a.ends=Date.now();closeAuction()}}break;
case 'spin':need();if(a?.status==='running')throw Error('Finish the current auction first');{let p=db.players.find(p=>p.id===x.id&&!['sold','free'].includes(p.status));if(!p||!db.teams.length)throw Error('Select an available player and add teams');let t=db.teams[crypto.randomInt(db.teams.length)];t.squad.push(p.name);p.status='free';p.team=t.name;db.history.unshift(`${p.name} assigned free to ${t.name} by spin`);db.lastSale={id:id(),player:p.name,team:t.name,price:0,free:true}}break;
case 'fixture':need();{let home=required(x.home),away=required(x.away);if(home===away)throw Error('Choose two different teams');db.tournament.fixtures.push({id:id(),home,away,date:required(x.date),venue:String(x.venue||''),status:'scheduled',homeScore:0,awayScore:0})}break;
case 'score':need();{let f=db.tournament.fixtures.find(f=>f.id===x.id);if(!f)throw Error('Match not found');if(!['scheduled','live','finished'].includes(x.status))throw Error('Invalid status');f.homeScore=num(x.homeScore);f.awayScore=num(x.awayScore);f.status=x.status}break;
case 'event':need();if(!db.tournament.fixtures.some(f=>f.id===x.fixture))throw Error('Select a match');if(!['Goal','Assist','Yellow card','Red card'].includes(x.type))throw Error('Invalid event');db.tournament.events.push({id:id(),fixture:x.fixture,player:required(x.player),type:x.type,minute:num(x.minute)});break;
case 'live':need();{let url=String(x.url||'').trim();if(url&&!/^https?:\/\//i.test(url))throw Error('Use a valid http or https broadcast link');db.tournament.live=url}break;
case 'gallery':need();db.tournament.gallery.push({id:id(),url:image(required(x.url)),caption:String(x.caption||'')});break;
case 'restartAuction':need();if(x.confirm!=='RESTART AUCTION')throw Error('Type RESTART AUCTION to confirm');if(a?.status==='running')throw Error('Cannot restart while an auction is running');if(legacyRules())db.rules=newRules();for(const t of db.teams){t.squad=t.squad.slice(0,1);t.budget=db.rules.budget}for(const p of db.players){p.status='available';delete p.team}db.current=null;db.history=[];db.lastSale=null;break;
case 'newEdition':need();if(x.confirm!=='NEW EDITION')throw Error('Type NEW EDITION to confirm');if(a?.status==='running')throw Error('Cannot start a new edition while an auction is running');{let edition=required(x.edition);if(edition.length>60)throw Error('Edition name must be 60 characters or fewer');db.edition=edition;db.teams=[];db.players=[];db.current=null;db.history=[];db.lastSale=null;db.tournament={fixtures:[],events:[],gallery:[],live:''}}break;
default:throw Error('Unknown action')}
update(['show','start','bid','pass'].includes(x.action)?'auction':'full');res.writeHead(200,{'Content-Type':'application/json'});res.end('{}')
}catch(e){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}))}return}
if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'index.html')));return}res.writeHead(404);res.end()}
const server=http.createServer(handler);
async function start(){if(pool){const client=await pool.connect();try{await client.query('BEGIN');await client.query('INSERT INTO ssl_portal_state (id,payload) VALUES (1,$1::jsonb) ON CONFLICT (id) DO NOTHING',[JSON.stringify(db)]);let row=await client.query('SELECT payload FROM ssl_portal_state WHERE id=1');db=row.rows[0].payload;await client.query('COMMIT')}catch(e){await client.query('ROLLBACK').catch(()=>{});throw e}finally{client.release()}console.log('Persistent database connected.')}else{save();console.log('Local storage only.')}server.listen(process.env.PORT||3000,()=>console.log('SSL portal listening.'))}
start().catch(e=>{console.error('Could not initialize SSL portal database:',e.message);process.exitCode=1;server.close();pool?.end()});
