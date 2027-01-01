const test=require('node:test')
const assert=require('node:assert/strict')
const {change,clubs,suggestions,standings}=require('./competition')

function setup(){
  const teams=clubs.map((name,i)=>({id:String(i),name})).reverse()
  const db={teams,tournament:{fixtures:[],events:[]}}
  const ids=suggestions(teams)
  change(db,{action:'generate',ids})
  function play(i,action,data={},time){
    const {id,revision}=db.tournament.fixtures[i]
    change(db,{id,revision,action,...data},time)
  }
  return {db,play,ids}
}

test('one meeting per pair, three rounds, stable squad references',()=>{
  const {db,ids}=setup()
  const {entries,fixtures}=db.tournament
  assert.equal(fixtures.length,15)
  assert.deepEqual(entries.map(e=>e.id),clubs.map((_,i)=>String(i)))
  assert.throws(()=>change(db,{action:'generate',ids}))
  for(const e of entries){
    const games=fixtures.filter(f=>[f.home,f.away].includes(e.name))
    assert.equal(games.length,3)
    assert.equal(new Set(games.map(f=>f.stage)).size,3)
    assert.ok(games.every(f=>f.pool===e.pool))
    assert.equal(new Set(games.flatMap(f=>[f.home,f.away])).size,4)
  }
})

test('clock excludes stoppages and rejects stale writes',()=>{
  const {db,play}=setup()
  play(0,'clock',{mode:'start'},1000)
  play(0,'clock',{mode:'pause'},5200)
  play(0,'clock',{mode:'start'},11000)
  const goal={side:'away',type:'Goal',player:'Player'}
  play(0,'event',goal,13200)
  assert.throws(()=>play(0,'event',{...goal,revision:3},13200))
  play(0,'event',{...goal,type:'Assist',player:'Another'},13500)
  play(0,'clock',{mode:'reset'},14000)
  assert.deepEqual(db.tournament.events.map(e=>e.seconds),[6,6])
  assert.equal(db.tournament.fixtures[0].awayScore,1)
  play(0,'undo')
  play(0,'undo')
  assert.equal(db.tournament.fixtures[0].awayScore,0)
})

test('crossovers, penalties, final and protection of downstream results',()=>{
  const {db,play}=setup()
  const finish=(i,homeScore,awayScore,tie)=>play(i,'score',{finish:true,homeScore,awayScore,tie})
  assert.throws(()=>finish(12,1,0))
  for(let i=0;i<12;i++)finish(i,i===0?2:0,i===1?1:0)
  for(const pool of ['A','B']){
    const ids=standings(db.tournament,pool).filter(r=>r.pending).map(r=>r.id)
    change(db,{action:'decideTie',pool,rank:2,ids,version:db.tournament.tieVersion||0})
  }
  const [a1,a2]=standings(db.tournament,'A')
  const [b1,b2]=standings(db.tournament,'B')
  assert.deepEqual([a1.name,a1.pts,b1.name],['Arsenal',5,'Barcelona'])
  const pair=i=>[db.tournament.fixtures[i].home,db.tournament.fixtures[i].away]
  assert.deepEqual(pair(12),[a1.name,b2.name])
  assert.deepEqual(pair(13),[a2.name,b1.name])
  assert.throws(()=>finish(12,1,1))
  finish(12,1,1,'away')
  finish(13,2,0)
  assert.deepEqual(pair(14),[b2.name,a2.name])
  finish(14,0,1)
  assert.equal(db.tournament.fixtures[14].winner,a2.name)
  assert.throws(()=>finish(0,0,5))
  assert.throws(()=>finish(12,2,1))
  assert.equal(db.tournament.fixtures[0].homeScore,2)
  assert.equal(standings(db.tournament,'A')[0].p,3)
})

test('custom order preserves live data and bracket slots, rejects stale and invalid lists',()=>{
  const {db,play}=setup()
  play(0,'schedule',{date:'2027-01-01T12:00',venue:'AGF'})
  play(0,'clock',{mode:'start'},1000)
  play(0,'event',{side:'home',type:'Goal',player:'Player'},4000)
  const before=structuredClone(db.tournament)
  const order=before.fixtures.map(f=>f.id).reverse()
  const reorder=(ids,version=0)=>change(db,{action:'reorder',order:ids,version})
  assert.throws(()=>reorder(order.slice(1)))
  assert.throws(()=>reorder([order[1],...order.slice(1)]))
  assert.throws(()=>reorder(['unknown',...order.slice(1)]))
  reorder(order)
  assert.throws(()=>reorder(order))
  assert.deepEqual(db.tournament.fixtures,before.fixtures)
  assert.deepEqual(db.tournament.events,before.events)
  for(let i=0;i<12;i++)play(i,'score',{finish:true,homeScore:0,awayScore:0})
  for(const pool of ['A','B']){
    const ids=standings(db.tournament,pool).map(r=>r.id).reverse()
    change(db,{action:'decideTie',pool,rank:1,ids,version:db.tournament.tieVersion||0})
  }
  for(let i=12;i<14;i++)play(i,'score',{finish:true,homeScore:1,awayScore:0})
  const [sf1,sf2,final]=db.tournament.fixtures.slice(12)
  assert.equal(final.id,order[0])
  assert.ok(final.home&&final.away)
  assert.deepEqual([final.home,final.away],[sf1.winner,sf2.winner])
  assert.deepEqual(db.tournament.order,order)
})

test('goals scored cannot break a tie, only valid admin choices advance',()=>{
  const {db,play}=setup()
  const decide=(ids,version=0)=>change(db,{action:'decideTie',pool:'A',rank:2,ids,version})
  assert.throws(()=>decide(['2','3']))
  for(let i=0;i<12;i++){
    const draw=i===4?4:0
    play(i,'score',{finish:true,homeScore:i<2?2:draw,awayScore:draw})
  }
  const rows=standings(db.tournament,'A')
  assert.deepEqual(rows.map(r=>r.rank),[1,2,2,4])
  assert.notEqual(rows[1].gf,rows[2].gf)
  assert.equal(db.tournament.fixtures[13].home,'')
  assert.throws(()=>play(13,'clock',{mode:'start'}))
  assert.throws(()=>decide(['2','2']))
  assert.throws(()=>decide(['0','2']))
  decide(['3','2'])
  assert.equal(db.tournament.fixtures[13].home,'Manchester United')
  assert.throws(()=>decide(['2','3']))
  decide(['2','3'],1)
  assert.equal(db.tournament.fixtures[13].home,'PSG')
  play(4,'score',{finish:true,homeScore:3,awayScore:3})
  assert.equal(db.tournament.fixtures[13].home,'')
})

test('15-minute local kickoffs follow the saved order and respect manual times',()=>{
  const {db,play}=setup()
  const times=()=>require('./competition').scheduledFixtures(db.tournament).map(f=>f.kickoff)
  assert.deepEqual(times(),['6:00 PM','6:15 PM','6:30 PM','6:45 PM','7:00 PM','7:15 PM',
    '7:30 PM','7:45 PM','8:00 PM','8:15 PM','8:30 PM','8:45 PM','9:00 PM','9:15 PM','9:30 PM'])
  play(1,'schedule',{date:'2027-01-01T09:05'})
  change(db,{action:'reorder',version:0,order:db.tournament.fixtures.map(f=>f.id).reverse()})
  assert.deepEqual(times().slice(0,3),['9:30 PM','9:05 AM','9:00 PM'])
  play(1,'schedule',{date:''})
  assert.equal(times()[1],'9:15 PM')
})

test('direct assignments respect squad confirmation, existing ownership and auction state',()=>{
  const {assignPlayer}=require('./competition')
  const team={id:'a',name:'Arsenal',squad:['Captain'],budget:25}
  const existing={id:'x',name:'Lee',status:'unsold'}
  const db={teams:[team],min:2,history:[],players:[existing]}
  assignPlayer(db,{teamId:'a',name:'Sam'})
  assert.throws(()=>assignPlayer(db,{teamId:'a',name:'New'}))
  assert.equal(db.players.length,2)
  const request={teamId:'a',playerId:'x',confirmSize:2}
  db.current={player:'x',status:'running'}
  assert.throws(()=>assignPlayer(db,request))
  db.current.status='ready'
  assignPlayer(db,request)
  assert.equal(db.current,null)
  assert.equal(team.budget,25)
  assert.equal(existing.price,0)
  assert.deepEqual(team.squad,['Captain','Sam','Lee'])
  assert.throws(()=>assignPlayer(db,{...request,confirmSize:3}))
  assert.throws(()=>assignPlayer(db,{teamId:'a',name:' sam ',confirmSize:3}))
})
