// Serve cached, smaller display images while leaving the stored originals untouched.
const crypto=require('crypto'),sharp=require('sharp');
const mediaFields={
  player:{array:'players',field:'photo'},
  captain:{array:'teams',field:'captainPhoto'},
  logo:{array:'teams',field:'logo'},
  gallery:{array:'gallery',field:'url'}
};
const version=value=>crypto.createHash('md5').update(value).digest('hex');
function imageUrl(type,id,value){
  if(typeof value!=='string'||!value.startsWith('data:image/'))return value||'';
  return '/media/'+type+'/'+encodeURIComponent(id)+'?v='+version(value);
}
function projectLocal(data){
  return {...data,
    teams:(data.teams||[]).map(t=>({...t,logo:imageUrl('logo',t.id,t.logo),captainPhoto:imageUrl('captain',t.id,t.captainPhoto)})),
    players:(data.players||[]).map(p=>({...p,photo:imageUrl('player',p.id,p.photo)})),
    tournament:{...(data.tournament||{}),gallery:(data.tournament?.gallery||[]).map(g=>({...g,url:imageUrl('gallery',g.id,g.url)}))}
  };
}
function sqlUrl(alias,field,type){
  const value=`(${alias}->>'${field}')`;
  return `CASE WHEN ${value} LIKE 'data:image/%' THEN '/media/${type}/' || (${alias}->>'id') || '?v=' || md5(${value}) ELSE COALESCE(${value},'') END`;
}
// Only the small text and image URLs cross the database connection on page loads.
const projectionSql=`SELECT ((payload - 'teams' - 'players' - 'tournament') ||
  jsonb_build_object(
    'teams',COALESCE((SELECT jsonb_agg((t - 'logo' - 'captainPhoto') || jsonb_build_object('logo',${sqlUrl('t','logo','logo')},'captainPhoto',${sqlUrl('t','captainPhoto','captain')})) FROM jsonb_array_elements(COALESCE(payload->'teams','[]'::jsonb)) t),'[]'::jsonb),
    'players',COALESCE((SELECT jsonb_agg((p - 'photo') || jsonb_build_object('photo',${sqlUrl('p','photo','player')})) FROM jsonb_array_elements(COALESCE(payload->'players','[]'::jsonb)) p),'[]'::jsonb),
    'tournament',(COALESCE(payload->'tournament','{}'::jsonb) - 'gallery') || jsonb_build_object('gallery',COALESCE((SELECT jsonb_agg((g - 'url') || jsonb_build_object('url',${sqlUrl('g','url','gallery')})) FROM jsonb_array_elements(COALESCE(payload->'tournament'->'gallery','[]'::jsonb)) g),'[]'::jsonb))
  )) AS payload FROM ssl_portal_state WHERE id=1`;
const cache=new Map(),pending=new Map(),MAX_ENTRIES=128;let generation=0;
function clearMediaCache(){generation++;cache.clear();pending.clear()}
async function imageResponse(pool,local,type,id,requestedVersion){
  const kind=mediaFields[type];if(!kind||!id||id.length>128||!/^[a-f0-9]{32}$/.test(requestedVersion||''))return null;
  const cacheKey=type+':'+id+':'+requestedVersion;if(cache.has(cacheKey))return cache.get(cacheKey);
  if(pending.has(cacheKey))return pending.get(cacheKey);
  const started=generation;
  const work=(async()=>{
  let value;
  if(pool){
    // Array and field names are chosen from the fixed map above, never user input.
    const source=kind.array==='gallery'?"payload->'tournament'->'gallery'":`payload->'${kind.array}'`;
    const result=await pool.query(`SELECT item->>'${kind.field}' AS image FROM ssl_portal_state, LATERAL jsonb_array_elements(COALESCE(${source},'[]'::jsonb)) item WHERE id=1 AND item->>'id'=$1 LIMIT 1`,[id]);
    value=result.rows[0]?.image;
  }else{
    const list=kind.array==='gallery'?local.tournament?.gallery:local[kind.array];
    value=list?.find(item=>item.id===id)?.[kind.field];
  }
  if(typeof value!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/.test(value)||version(value)!==requestedVersion)return null;
  const width=type==='gallery'?900:type==='player'?360:240;
  const body=await sharp(Buffer.from(value.slice(value.indexOf(',')+1),'base64'),{limitInputPixels:20000000}).rotate().resize({width,height:width,fit:'inside',withoutEnlargement:true}).webp({quality:72}).toBuffer();
  if(started===generation){if(cache.size>=MAX_ENTRIES)cache.delete(cache.keys().next().value);cache.set(cacheKey,body)}return body;
  })();
  pending.set(cacheKey,work);
  try{return await work}finally{if(pending.get(cacheKey)===work)pending.delete(cacheKey)}
}
module.exports={projectLocal,projectionSql,imageResponse,clearMediaCache};
