const {randomUUID}=require('node:crypto')
const clubs=['Arsenal','Bayern Munich','PSG','Manchester United','Liverpool','Barcelona','Manchester City','Real Madrid']
const aliases=[/arsenal/,/bayern/,/psg|parissaintgermain/,/man(chester)?(utd|united)/,/liverpool/,/bar(celona|ca)/,/man(chester)?city/,/realmadrid/]

function suggestions(teams){
  return aliases.map(pattern=>{
    const found=teams.filter(t=>pattern.test(t.name.toLowerCase().replace(/[^a-z]/g,'')))
    return found.length===1?found[0].id:''
  })
}

function standings(t,pool){
  const rows=t.entries.filter(e=>e.pool===pool).map(e=>({...e,p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0}))
  for(const f of t.fixtures){
    if(f.pool!==pool || f.status!=='finished')continue
    for(const side of ['home','away']){
      const r=rows.find(e=>e.name===f[side])
      const a=f[side+'Score'],b=side==='home'?f.awayScore:f.homeScore
      r.p++;r.gf+=a;r.ga+=b
      if(a>b){r.w++;r.pts+=3}
      else if(a===b){r.d++;r.pts++}
      else r.l++
    }
  }
  const compare=(a,b)=>b.pts-a.pts||(b.gf-b.ga)-(a.gf-a.ga)
  rows.sort(compare)
  for(let start=0;start<rows.length;){
    let end=start+1
    while(end<rows.length&&compare(rows[start],rows[end])===0)end++
    const group=rows.slice(start,end)
    const order=t.decisions?.[pool]?.[start+1]
    const decided=order?.length===group.length&&group.every(r=>order.includes(r.id))
    if(decided)group.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))
    group.forEach((r,i)=>{
      r.pending=group.length>1&&!decided
      r.rank=start+1+(r.pending?0:i)
      if(group.length>1)r.tieStart=start+1
      rows[start+i]=r
    })
    start=end
  }
  return rows
}

function decideTie(t,x){
  const pool=x.pool
  if(!t.entries||!['A','B'].includes(pool)||!t.fixtures.filter(f=>f.pool===pool).every(f=>f.status==='finished'))
    throw Error('Finish all matches in this pool first')
  if(x.version!==(t.tieVersion||0))throw Error('Standings changed. Refresh and check the table.')
  const group=standings(t,pool).filter(r=>r.tieStart===x.rank)
  if(group.length<2||!Array.isArray(x.ids)||x.ids.length!==group.length||
     !group.every(r=>x.ids.includes(r.id)))throw Error('Choose each tied team exactly once')
  t.decisions={...t.decisions,[pool]:{...t.decisions?.[pool],[x.rank]:x.ids.slice()}}
  t.tieVersion=x.version+1
  advance(t)
}

function generate(t,teams,ids){
  if(t.entries)throw Error('Fixtures already generated')
  if(!Array.isArray(ids)||ids.length!==8||new Set(ids).size!==8||ids.some(id=>!teams.some(team=>team.id===id)))
    throw Error('Select eight distinct teams')
  if(t.fixtures.some(f=>f.status==='live'))throw Error('Finish existing live matches first')
  if(t.fixtures.length||t.events.length)t.previous={fixtures:t.fixtures,events:t.events}
  t.entries=clubs.map((name,i)=>({name,id:ids[i],pool:i<4?'A':'B'}))
  t.events=[]
  t.fixtures=[]
  function add(stage,home='',away='',pool=''){
    t.fixtures.push({id:randomUUID(),stage,pool,home,away,status:'scheduled',homeScore:0,awayScore:0,date:'',venue:'',elapsed:0,revision:0})
  }
  const rounds=[[[0,1],[2,3]],[[0,2],[3,1]],[[3,0],[1,2]]]
  rounds.forEach((pairs,i)=>{
    for(const [a,b] of pairs){
      add('Pool A · Round '+(i+1),clubs[a],clubs[b],'A')
      add('Pool B · Round '+(i+1),clubs[a+4],clubs[b+4],'B')
    }
  })
  add('Semi-final 1')
  add('Semi-final 2')
  add('Final')
}

function advance(t){
  const [first,second,final]=t.fixtures.slice(12)
  const complete=t.fixtures.slice(0,12).every(f=>f.status==='finished')
  const a=standings(t,'A'),b=standings(t,'B')
  function assign(f,home='',away=''){
    if(f.home===home&&f.away===away)return
    if(f.status!=='scheduled')throw Error('This changes a knockout match already played or underway')
    Object.assign(f,{home,away,revision:f.revision+1})
  }
  const qualifier=r=>complete&&!r.pending?r.name:''
  assign(first,qualifier(a[0]),qualifier(b[1]))
  assign(second,qualifier(a[1]),qualifier(b[0]))
  assign(final,first.winner,second.winner)
}

function change(db,x,now=Date.now()){
  const t={...db.tournament,fixtures:structuredClone(db.tournament.fixtures),events:[...db.tournament.events]}
  if(x.action==='generate'){
    generate(t,db.teams,x.ids)
    db.tournament=t
    return
  }
  if(x.action==='decideTie'){
    decideTie(t,x)
    db.tournament=t
    return
  }
  if(x.action==='reorder'){
    // Keep bracket slots stable. Only the presentation order changes.
    const ids=new Set(t.fixtures.map(f=>f.id))
    if(!t.entries||!Array.isArray(x.order)||x.order.length!==ids.size||
       new Set(x.order).size!==ids.size||x.order.some(id=>!ids.has(id)))
      throw Error('Order must contain every fixture exactly once')
    if(x.version!==(t.orderVersion||0))throw Error('Fixture order changed. Refresh and try again.')
    t.order=x.order.slice()
    t.orderVersion=x.version+1
    db.tournament=t
    return
  }
  const f=t.fixtures.find(m=>m.id===x.id)
  if(!t.entries||!f)throw Error('Select a generated fixture')
  if(f.revision!==x.revision)throw Error('Match changed. Refresh and check the score.')
  const elapsed=f.elapsed+(f.started?Math.max(0,now-f.started):0)
  if(x.action==='schedule'){
    f.date=String(x.date||'').slice(0,16)
    f.venue=String(x.venue||'').trim().slice(0,120)
  }else{
    if(!f.home||!f.away)throw Error('Waiting for qualifiers')
    if(x.action==='clock'){
      if(f.status==='finished')throw Error('Match finished')
      f.status='live'
      if(x.mode==='start'&&!f.started)f.started=now
      else if(x.mode==='pause'&&f.started){f.elapsed=elapsed;f.started=null}
      else if(x.mode==='reset'){f.elapsed=0;f.started=null}
      else throw Error('Invalid clock change')
    }else if(x.action==='event'){
      if(f.status!=='live')throw Error('Start the match first')
      const player=String(x.player||'').trim()
      if(!player||!['home','away'].includes(x.side)||!['Goal','Assist','Yellow card','Red card'].includes(x.type))
        throw Error('Choose a team, player and event')
      t.events.push({id:randomUUID(),fixture:f.id,team:f[x.side],player,type:x.type,seconds:Math.floor(elapsed/1000)})
      if(x.type==='Goal')f[x.side+'Score']++
    }else if(x.action==='undo'){
      const i=t.events.findLastIndex(e=>e.fixture===f.id)
      if(f.status!=='live'||i<0)throw Error('No live event to undo')
      const [e]=t.events.splice(i,1)
      const key=e.team===f.home?'homeScore':'awayScore'
      if(e.type==='Goal'&&f[key])f[key]--
    }else if(x.action==='score'){
      if(![x.homeScore,x.awayScore].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Enter both scores')
      if(f.pool&&f.status==='finished'&&(!x.finish||f.homeScore!==x.homeScore||f.awayScore!==x.awayScore)){
        t.decisions={...t.decisions,[f.pool]:{}}
        t.tieVersion=(t.tieVersion||0)+1
      }
      Object.assign(f,{homeScore:x.homeScore,awayScore:x.awayScore,status:x.finish?'finished':'live',winner:''})
      if(x.finish){
        f.elapsed=elapsed;f.started=null;f.finishedAt=now
        if(!f.pool){
          const side=f.homeScore===f.awayScore?x.tie:f.homeScore>f.awayScore?'home':'away'
          if(!['home','away'].includes(side))throw Error('Select the shootout winner')
          f.winner=f[side]
        }
      }
      advance(t)
    }else throw Error('Unknown match action')
  }
  f.revision++
  db.tournament=t
}
// Times are local to the ground. Never invent a calendar date or convert time zones.
function scheduledFixtures(t){
  if(!t.entries)return t.fixtures
  const order=t.order||t.fixtures.map(f=>f.id)
  return t.fixtures.map(f=>{
    const slot=order.indexOf(f.id)
    const minutes=18*60+slot*15
    const time=f.date?.slice(11,16)||Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0')
    const hour=Number(time.slice(0,2))
    const kickoff=(hour%12||12)+time.slice(2)+(hour>=12?' PM':' AM')
    return {...f,kickoff}
  })
}

function assignPlayer(db,x){
  if(db.current?.status==='running')throw Error('Finish the current auction first')
  const team=db.teams.find(t=>t.id===x.teamId)
  if(!team)throw Error('Select a team')
  if(team.squad.length>=db.min&&x.confirmSize!==team.squad.length)
    throw Error('Confirm the current squad size before adding an extra player')
  const normal=name=>name.trim().replace(/\s+/g,' ').toLowerCase()
  let player
  if(x.playerId){
    player=db.players.find(p=>p.id===x.playerId)
    if(!player||player.team||['sold','free'].includes(player.status))
      throw Error('Select an unassigned player')
  }else{
    const name=String(x.name||'').trim().replace(/\s+/g,' ')
    if(!name)throw Error('Enter the new player name')
    if(db.players.some(p=>normal(p.name)===normal(name))||
       db.teams.some(t=>t.squad.some(n=>normal(n)===normal(name))))
      throw Error('Name already registered. Select the existing player or include distinguishing initials.')
    player={id:randomUUID(),name,photo:''}
  }
  if(team.squad.some(n=>normal(n)===normal(player.name)))throw Error('Name already in this squad')
  if(!x.playerId)db.players.push(player)
  Object.assign(player,{status:'free',team:team.name,price:0})
  team.squad.push(player.name)
  if(db.current?.player===player.id)db.current=null
  db.history.unshift(player.name+' assigned to '+team.name+' by admin at no cost')
}
module.exports={clubs,suggestions,standings,change,scheduledFixtures,assignPlayer}
