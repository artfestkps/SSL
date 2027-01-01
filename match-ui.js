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
    <div class="game-meta"><span>${f.kickoff?'<b>'+esc(f.kickoff)+'</b> · ':''}${esc(f.stage)} · ${esc(f.status)}</span>
    ${f.stage&&f.status!=='scheduled'?`<strong data-clock="${f.started||0}" data-elapsed="${f.elapsed}"></strong>`:''}</div>
    <div class="scoreboard"><b>${esc(f.home||pending[0])}</b><strong>${score}</strong><b>${esc(f.away||pending[1])}</b></div>
    ${f.winner?`<p>Winner · ${esc(f.winner)}</p>`:''}
    ${f.date||f.venue?`<small>${esc([f.kickoff?f.date?.slice(0,10):f.date?.replace('T',' '),f.venue].filter(Boolean).join(' · '))}</small>`:''}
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
function tieControls(rows,short){
  const pool=rows[0].pool
  const complete=rows.every(r=>r.p===3)
  const starts=[...new Set(rows.map(r=>r.tieStart).filter(Boolean))]
  return starts.map(rank=>{
    const group=rows.filter(r=>r.tieStart===rank)
    const pending=group[0].pending
    if(!complete||short&&rank>2)return ''
    const status=pending?'Awaiting admin decision':'Order set by admin'
    const note=`<p><b>Places ${rank}–${rank+group.length-1}</b> · ${status}</p>`
    if(short||state.role!=='admin')return note
    const fields=group.map((r,i)=>`<label>Place ${rank+i}
      <select><option value="">Choose team</option>${group.map(team=>
        `<option value="${esc(team.id)}" ${!pending&&team===r?'selected':''}>${esc(team.name)}</option>`
      ).join('')}</select></label>`).join('')
    return `<details ${pending?'open':''}><summary>${note}</summary>
      <div class="pool-form">${fields}</div>
      ${button('Save tie decision',`act('decideTie',{pool:'${pool}',rank:${rank},version:${state.tournament.tieVersion||0},ids:Array.from(this.closest('details').querySelectorAll('select'),el=>el.value)})`)}
      </details>`
  }).join('')
}
function poolTables(t,short){
  return t.tables.map(rows=>{
    const top=rows.filter(r=>r.p&&r.rank<=2)
    const title=short?(top.some(r=>r.pending)?'LEADERS · TIED':'TOP TWO'):'STANDINGS'
    const summary=top.map(r=>`<div class="line"><b>${r.rank}${r.pending?'=':'.'} ${esc(r.name)}</b><span class="pill">${r.pts} pts</span></div>`).join('')
    return card(`<div class="eyebrow">${title}</div><h2>Pool ${rows[0].pool}</h2>
      ${short?(summary||'<p>Awaiting results</p>'):table(rows)}
      ${tieControls(rows,short)}`,'half')
  }).join('')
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
  const chooser=`<label>Match<select id="matchPick" onchange="selectedMatch=this.value;render()">${t.fixtures.map((m,i)=>`<option value="${m.id}" ${m===f?'selected':''}>#${i+1} · ${esc(m.kickoff)} · ${esc(m.home&&m.away?m.home+' vs '+m.away:m.stage)} · ${m.status}</option>`).join('')}</select></label>`
  let controls=''
  if(admin){
    controls=`<details><summary>Kickoff & venue</summary><p>Leave the date and time blank for automatic 15-minute slots from 6:00 PM. A manual kickoff stays with this match.</p><div class="field">${input('kickoff','Kickoff','datetime-local',f.date)}${input('venue','Venue','text',f.venue)}${button('Save schedule',"matchAction('schedule',{date:v('kickoff'),venue:v('venue')})")}</div></details>`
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
  const final=t.fixtures.at(-1)
  const fs=orderedFixtures(t)
  if(!t.entries)return setupPools(t,admin)+(fs.length?card('<h2>League records</h2>'+fs.map(match).join('')):'')
  if(tab==='Match Statistics')return matchPanel({...t,fixtures:fs},admin)
  if(tab==='Stats')return poolTables(t,false)+leaders(t,false)
  if(tab==='Fixtures & Results'){
    return (admin?card(button('Reorder fixtures','openFixtureOrder()')+'<p>Open a fixture to set its kickoff and venue, control the clock or record a result.</p>'):'')+
      fs.map((f,i)=>card(match(f)+button('Match '+(i+1)+' · Details',`selectedMatch='${f.id}';chooseTab('Match Statistics')`,'light'),'half')).join('')+
      (t.previous?card('<details><summary>League archive</summary>'+t.previous.fixtures.map(f=>match(f)+eventList(t.previous.events.filter(e=>e.fixture===f.id))).join('')+'</details>'):'')
  }
  const mine=t.entries.find(e=>e.id===state.teamId)
  const own=mine?fs.filter(f=>[f.home,f.away].includes(mine.name)):fs
  const upcoming=own.filter(f=>f.status==='scheduled'&&f.home&&f.away)
  const next=upcoming[0]
  const latest=own.filter(f=>f.status==='finished').sort((a,b)=>b.finishedAt-a.finishedAt).slice(0,3)
  return (final.winner?card('<h2>Champions · '+esc(final.winner)+'</h2>'):'')+
    fs.filter(f=>f.status==='live').map(f=>card(match(f),'on-air')).join('')+
    poolTables(t,true)+leaders(t,true)+
    card('<h2>'+(mine?'Your next match':'Next match')+'</h2>'+(next?match(next):'No upcoming match confirmed.'),'half')+
    card('<h2>Recent results</h2>'+(latest.map(match).join('')||'Awaiting results.'),'half')
}

function orderedFixtures(t){
  if(!t.order)return t.fixtures
  const matches=new Map(t.fixtures.map(f=>[f.id,f]))
  return t.order.map(id=>matches.get(id))
}

function openFixtureOrder(){
  const t=state.tournament
  const dialog=document.createElement('dialog')
  dialog.id='fixture-order'
  dialog.setAttribute('aria-labelledby','order-title')
  dialog.innerHTML=`<style>
    #fixture-order{width:min(560px,96vw);max-width:96vw;padding:16px;border:0;border-radius:18px;color:var(--ink)}
    #fixture-order[open]{display:flex;flex-direction:column;max-height:92dvh}
    #fixture-order::backdrop{background:#071f17aa}
    #fixture-order h2{margin:0}
    #fixture-order ol{overflow-y:auto;overscroll-behavior:contain;padding:0;margin:6px 0 12px;counter-reset:position;user-select:none}
    #fixture-order li{display:flex;align-items:center;border-bottom:1px solid #dae5db;background:white;min-height:66px;counter-increment:position}
    #fixture-order li.dragging{position:relative;z-index:1;background:#e9f7c0;box-shadow:0 4px 14px #163d2226}
    #fixture-order li b{flex:1;font-size:13px;overflow-wrap:anywhere}
    #fixture-order small{display:block;color:#45644e;font-weight:500;margin-bottom:3px}
    #fixture-order small:before{content:counter(position) " · ";font-weight:800}
    #fixture-order li button{border:0;background:transparent;color:#153d2b;min-width:40px;height:48px;font-size:21px}
    #fixture-order li button:disabled{opacity:.22}
    #fixture-order .grip{touch-action:none;cursor:grab;font-size:25px}
    #fixture-order footer{display:flex;justify-content:space-between}
  </style>
  <h2 id="order-title">Reorder fixtures</h2>
  <p>Drag the ≡ handle or use the arrows. Automatic times follow the new order. Manual times and results stay with each match.</p>
  <ol>${orderedFixtures(t).map(f=>{
    const title=f.home&&f.away?f.home+' vs '+f.away:f.stage
    return `<li data-id="${esc(f.id)}">
      <button class="grip" aria-label="Drag ${esc(title)}" tabindex="-1">≡</button>
      <b><small><span class="slot">${f.date?esc(f.kickoff):""}</span> · ${esc(f.stage)} · ${f.status}</small>${esc(title)}</b>
      <button data-step="-1" aria-label="Move ${esc(title)} up">↑</button>
      <button data-step="1" aria-label="Move ${esc(title)} down">↓</button></li>`
  }).join('')}</ol>
  <footer><button class="btn light">Cancel</button><button class="btn">Save order</button></footer>`
  document.body.append(dialog)
  const list=dialog.querySelector('ol')
  const rows=()=>Array.from(list.children)
  const limits=()=>rows().forEach((row,i)=>{
    const f=t.fixtures.find(m=>m.id===row.dataset.id)
    const label=row.querySelector('.slot')
    if(!f.date)label.textContent=(6+Math.floor(i/4))+':'+String(i%4*15).padStart(2,'0')+' PM'
    row.querySelector('[data-step="-1"]').disabled=!row.previousElementSibling
    row.querySelector('[data-step="1"]').disabled=!row.nextElementSibling
  })
  limits()
  list.onclick=e=>{
    const step=Number(e.target.dataset.step)
    if(!step||drag)return
    const row=e.target.closest('li')
    if(step<0)row.previousElementSibling.before(row)
    else row.nextElementSibling.after(row)
    limits()
    row.scrollIntoView({block:'nearest'})
    if(e.target.disabled)row.querySelector('[data-step]:enabled').focus()
    else e.target.focus()
  }

  let drag=null,frame
  function move(){
    const {row,y,offset}=drag
    const box=list.getBoundingClientRect()
    const edge=Math.min(45,box.height/4)
    if(y<box.top+edge)list.scrollTop-=7
    else if(y>box.bottom-edge)list.scrollTop+=7
    const target=rows().find(other=>{
      if(other===row)return false
      const r=other.getBoundingClientRect()
      return y<r.top+r.height/2
    })||null
    if(row.nextElementSibling!==target)list.insertBefore(row,target)
    row.style.transform=''
    row.style.transform='translateY('+(y-offset-row.getBoundingClientRect().top)+'px)'
  }
  function animate(){
    move()
    frame=requestAnimationFrame(animate)
  }
  list.onpointerdown=e=>{
    if(drag||e.button!==0||!e.target.closest('.grip'))return
    e.preventDefault()
    const row=e.target.closest('li')
    list.setPointerCapture(e.pointerId)
    drag={row,id:e.pointerId,y:e.clientY,offset:e.clientY-row.getBoundingClientRect().top,next:row.nextElementSibling}
    row.classList.add('dragging')
    animate()
  }
  list.onpointermove=e=>{if(drag?.id===e.pointerId)drag.y=e.clientY}
  list.onpointerup=list.onpointercancel=list.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return
    cancelAnimationFrame(frame)
    const {row,next}=drag
    if(e.type==='pointerup'){drag.y=e.clientY;move()}
    else list.insertBefore(row,next)
    row.style.transform=''
    row.classList.remove('dragging')
    drag=null
    limits()
  }
  dialog.onclose=()=>{cancelAnimationFrame(frame);dialog.remove()}
  dialog.querySelector('footer button').onclick=()=>dialog.close()
  dialog.querySelector('footer button:last-child').onclick=()=>{
    const order=rows().map(row=>row.dataset.id)
    dialog.close()
    act('reorder',{order,version:t.orderVersion||0})
  }
  dialog.showModal()
}
