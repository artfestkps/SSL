let selectedMatch=''
const eventTypes=['Goal','Assist','Yellow card','Red card']
function duration(seconds){
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function updateClocks(){
  for(const el of document.querySelectorAll('[data-clock]')){
    const start=Number(el.dataset.clock)
    el.textContent=duration(Math.floor((Number(el.dataset.elapsed)+(start?Math.max(0,Date.now()+clockOffset-start):0))/1000))
  }
}
function match(f){
  const pending={'Semi-final 1':['A1','B2'],'Semi-final 2':['A2','B1'],Final:['Winner SF1','Winner SF2']}[f.stage]||[]
  const score=f.status==='scheduled'?'vs':f.homeScore+' – '+f.awayScore
  return `<div class="game">
    <div class="game-meta"><span>${esc(f.stage)} · ${esc(f.status)}</span>
    ${f.stage&&f.status!=='scheduled'?`<strong data-clock="${f.started||0}" data-elapsed="${f.elapsed}"></strong>`:''}</div>
    <div class="scoreboard"><b>${esc(f.home||pending[0])}</b><strong>${score}</strong><b>${esc(f.away||pending[1])}</b></div>
    ${f.winner?`<p>Winner · ${esc(f.winner)}</p>`:''}
    ${f.date||f.venue?`<small>${esc([f.date?.replace('T',' '),f.venue].filter(Boolean).join(' · '))}</small>`:''}
  </div>`
}
function setupPools(t,admin){
  if(!admin)return card('<h2>Pool draw</h2><p>Waiting for the organiser to confirm the fixtures.</p>')
  return card(`<h2>Confirm the pool draw</h2><p>Match each club to its existing squad. Club names from the poster will appear on fixtures. This keeps team links and player records.</p>
    ${t.fixtures.length?'<p>Existing league matches and events will move to the archive and no longer count toward standings.</p>':''}
    <div class="pool-form">${t.clubs.map((club,i)=>`<label>Pool ${i<4?'A':'B'} · ${club}
    <select id="club${i}"><option value="">Choose squad</option>${state.teams.map(team=>`<option value="${esc(team.id)}" ${team.id===t.suggestions[i]?'selected':''}>${esc(team.name)} · ${esc(team.squad[0])}</option>`).join('')}</select></label>`).join('')}</div>
    ${button('Generate 15 fixtures',"if(confirm('Lock these pool assignments and generate the tournament?'))act('generate',{ids:state.tournament.clubs.map((_,i)=>v('club'+i))})")}`)
}
function leaders(t,short){
  return eventTypes.slice(0,short?2:4).map(type=>{
    const counts=new Map()
    for(const e of t.events.filter(e=>e.type===type)){
      const name=[e.player,e.team].filter(Boolean).join(' · ')
      counts.set(name,(counts.get(name)||0)+1)
    }
    const sorted=[...counts].sort((a,b)=>b[1]-a[1])
    const title=short?(type==='Goal'?'Top scorer':'Assist leader'):type+'s'
    return card(`<div class="eyebrow">LEADERBOARD</div><h2>${title}</h2>${sorted.filter(([,n])=>!short||n===sorted[0][1]).map(([name,n])=>`<div class="line"><b>${esc(name)}</b><span class="pill">${n}</span></div>`).join('')||'<p>No records yet.</p>'}`,'half')
  }).join('')
}
function poolTables(t,short){
  return t.tables.map((rows,i)=>card(`<div class="eyebrow">${short?'TOP TWO':'STANDINGS'}</div><h2>Pool ${i?'B':'A'}</h2>${
    short?rows.filter(r=>r.p).slice(0,2).map(r=>`<div class="line"><b>${esc(r.name)}</b><span class="pill">${r.pts} pts</span></div>`).join('')||'<p>Awaiting results</p>':table(rows)}`,'half')).join('')
}
function matchAction(action,extra={}){
  const f=state.tournament.fixtures.find(m=>m.id===selectedMatch)
  return act(action,{id:f.id,revision:f.revision,...extra})
}
function eventList(events){
  return events.slice().reverse().map(e=>`<div class="line"><div><b>${esc(e.player)}</b> · ${esc(e.type)}<br>${esc(e.team)}</div><strong>${e.seconds==null?esc(e.minute)+'′':duration(e.seconds)}</strong></div>`).join('')||'<p>No events yet.</p>'
}
function matchPanel(t,admin){
  const f=t.fixtures.find(m=>m.id===selectedMatch)||t.fixtures.find(m=>m.status==='live')||t.fixtures.find(m=>m.status==='scheduled')||t.fixtures.at(-1)
  selectedMatch=f.id
  const events=t.events.filter(e=>e.fixture===f.id)
  const chooser=`<label>Match<select id="matchPick" onchange="selectedMatch=this.value;render()">${t.fixtures.map((m,i)=>`<option value="${m.id}" ${m===f?'selected':''}>#${i+1} · ${esc(m.home&&m.away?m.home+' vs '+m.away:m.stage)} · ${m.status}</option>`).join('')}</select></label>`
  let controls=''
  if(admin){
    controls=`<details><summary>Kickoff & venue</summary><div class="field">${input('kickoff','Kickoff','datetime-local',f.date)}${input('venue','Venue','text',f.venue)}${button('Save schedule',"matchAction('schedule',{date:v('kickoff'),venue:v('venue')})")}</div></details>`
    if(f.home&&f.away){
      if(f.status!=='finished')controls+=`<div class="field">
        ${f.started?button('Stop clock',"matchAction('clock',{mode:'pause'})"):button(f.elapsed?'Resume clock':'Start clock',"matchAction('clock',{mode:'start'})")}
        ${button('Reset to 00:00',"if(confirm('Reset the clock? Recorded events will keep their times.'))matchAction('clock',{mode:'reset'})",'light')}</div>`
      if(f.status==='live'){
        controls+=`<h3>Record event</h3><p>Goals add one to the score. Events use the current clock time.</p>
          <div class="field"><select id="side" onchange="$('#eventPlayer').value='';$('#eventPlayer').setAttribute('list',this.value+'Players')">${['home','away'].map(side=>`<option value="${side}">${esc(f[side])}</option>`).join('')}</select>
          ${['home','away'].map(side=>{
            const entry=t.entries.find(e=>e.name===f[side])
            const squad=state.teams.find(team=>team.id===entry.id)?.squad||[]
            return `<datalist id="${side}Players">${opt(squad,p=>p,p=>p)}</datalist>`
          }).join('')}
          <input id="eventPlayer" list="homePlayers" placeholder="Player name">
          ${select('eventType',opt(eventTypes,x=>x,x=>x))}
          ${button('Add event',"matchAction('event',{side:v('side'),player:v('eventPlayer'),type:v('eventType')})")}
          ${events.length?button('Undo last event',"matchAction('undo')",'light'):''}</div>`
      }
      const scores="{homeScore:$('#hs').valueAsNumber,awayScore:$('#as').valueAsNumber,tie:v('tie')"
      controls+=`<h3>Score & result</h3><div class="pool-form"><label>${esc(f.home)}${input('hs','Goals','number',f.homeScore)}</label><label>${esc(f.away)}${input('as','Goals','number',f.awayScore)}</label></div>
        ${f.pool?'':select('tie','<option value="">If drawn, choose shootout winner</option>'+['home','away'].map(side=>`<option value="${side}" ${f.winner===f[side]&&f.homeScore===f.awayScore?'selected':''}>${esc(f[side])}</option>`).join(''))}
        <div class="field">${button(f.status==='finished'?'Reopen live':'Save live score',"matchAction('score',"+scores+",finish:false})",'light')}
        ${button(f.status==='finished'?'Correct result':'Finish match',"matchAction('score',"+scores+",finish:true})")}</div>`
    }
  }
  return card(chooser+match(f)+controls,'half')+card('<h2>Match events</h2>'+eventList(events),'half')
}
function competitionView(t,admin){
  const fs=t.fixtures
  if(!t.entries)return setupPools(t,admin)+(fs.length?card('<h2>League records</h2>'+fs.map(match).join('')):'')
  if(tab==='Match Statistics')return matchPanel(t,admin)
  if(tab==='Stats')return poolTables(t,false)+leaders(t,false)
  if(tab==='Fixtures & Results'){
    return (admin?card('<p>Open a fixture to set its kickoff and venue, control the clock or record a result.</p>'):'')+
      fs.map((f,i)=>card(match(f)+button('Match '+(i+1)+' · Details',`selectedMatch='${f.id}';chooseTab('Match Statistics')`,'light'),'half')).join('')+
      (t.previous?card('<details><summary>League archive</summary>'+t.previous.fixtures.map(f=>match(f)+eventList(t.previous.events.filter(e=>e.fixture===f.id))).join('')+'</details>'):'')
  }
  const mine=t.entries.find(e=>e.id===state.teamId)
  const own=mine?fs.filter(f=>[f.home,f.away].includes(mine.name)):fs
  const next=own.filter(f=>f.status==='scheduled'&&f.home&&f.away).sort((a,b)=>(a.date||'z').localeCompare(b.date||'z'))[0]
  const latest=own.filter(f=>f.status==='finished').sort((a,b)=>b.finishedAt-a.finishedAt).slice(0,3)
  return (fs.at(-1).winner?card('<h2>Champions · '+esc(fs.at(-1).winner)+'</h2>'):'')+
    fs.filter(f=>f.status==='live').map(f=>card(match(f),'on-air')).join('')+
    poolTables(t,true)+leaders(t,true)+
    card('<h2>'+(mine?'Your next match':'Next match')+'</h2>'+(next?match(next):'No upcoming match confirmed.'),'half')+
    card('<h2>Recent results</h2>'+(latest.map(match).join('')||'Awaiting results.'),'half')
}
