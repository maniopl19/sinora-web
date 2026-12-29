/* A fixed upstream only: never use a user-supplied URL or proxy stream bytes. */
const PLAYLIST='https://iptv-org.github.io/iptv/languages/fas.m3u';
const MAX_BYTES=1_000_000;
let cache=null, pending=null;
function publicUrl(value) {
  try {
    const u=new URL(value);
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';
    const host=u.hostname.toLowerCase().replace(/^\[|\]$/g,'');
    if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host==='::1'||host.includes(':')||/^(127|10|0|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host)||/^\d+$/.test(host))return '';
    return u.href;
  } catch { return ''; }
}
export function parsePlaylist(text){
  if(typeof text!=='string'||text.length>MAX_BYTES||!/^\ufeff?#EXTM3U/.test(text))throw new Error('Invalid playlist');
  const items=[],seen=new Set();let meta=null;
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim();
    if(line.startsWith('#EXTINF:')){
      const name=(line.slice(line.indexOf(',')+1).trim()).replace(/[\u0000-\u001f\u007f]/g,'').slice(0,110);
      const id=(line.match(/tvg-id="([^"]*)"/)||[])[1]||'';
      const group=(line.match(/group-title="([^"]*)"/)||[])[1]||'';
      meta={name,id:id.slice(0,120),group:group.slice(0,80)};
    } else if(line&&!line.startsWith('#')){
      const url=publicUrl(line);
      if(meta&&meta.name&&url&&!seen.has(url)){seen.add(url);items.push({...meta,url});}
      meta=null;
      if(items.length>=1000)break;
    }
  }
  return items;
}
export async function fetchPersianChannels(){
  if(cache&&cache.until>Date.now())return cache.items;
  if(pending)return pending;
  pending=(async()=>{
    try{
      const r=await fetch(PLAYLIST,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'audio/x-mpegurl,text/plain'}});
      if(!r.ok||Number(r.headers.get('content-length')||0)>MAX_BYTES)throw Error('Upstream error');
      const reader=r.body.getReader();let chunks=[],size=0;
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES){await reader.cancel();throw Error('Playlist too large');}chunks.push(value);}
      const items=parsePlaylist(Buffer.concat(chunks).toString('utf8'));
      if(!items.length)throw Error('Empty playlist');
      cache={items,until:Date.now()+30*60*1000};return items;
    }catch(e){if(cache)return cache.items;throw e}finally{pending=null}
  })();return pending;
}
