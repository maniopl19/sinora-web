import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createSinoraServer} from '../server.mjs';

const secret='https://media.example/private-no-extension';
const movie={id:77,type:'movie',title:'A film',image:'https://images.example/poster.jpg',sources:[{quality:'720',type:'mp4',url:secret}],other:{download:secret}};
const season={id:8,episodes:[{title:'episode',sources:[{quality:'720',type:'mp4',url:secret}]}]};
test('catalog remains public but playback links require a valid session on every request',async()=>{
  let broken=false, calls=0;
  const accounts={handler:(_req,res)=>{res.writeHead(404);res.end();},sessionFromRequest:async req=>{if(broken)throw Error('database');return req.headers.cookie==='sinora_session=valid'?{id:1}:null;}};
  const catalogFetch=async path=>{calls++;return path==='/api/seasons'?[season]:[movie];};
  const server=createSinoraServer({accounts,catalogFetch});server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
  try{
    for(const path of ['/api/movies','/api/search?q=film','/api/seasons?id=8']){const r=await fetch(base+path);assert.equal(r.status,200);const text=await r.text();assert.ok(!text.includes(secret));assert.equal(r.headers.get('cache-control'),'no-store');}
    assert.equal((await fetch(base+'/api/playback/movie?id=77')).status,401);
    assert.equal((await fetch(base+'/api/playback/seasons?id=8',{headers:{cookie:'sinora_session=invalid'}})).status,401);
    for(const path of ['/api/playback/movie?id=77','/api/playback/seasons?id=8']){const r=await fetch(base+path,{headers:{cookie:'sinora_session=valid'}});assert.equal(r.status,200);assert.ok((await r.text()).includes(secret));}
    const publicAgain=await (await fetch(base+'/api/movies')).text();assert.ok(!publicAgain.includes(secret));
    broken=true;assert.equal((await fetch(base+'/api/playback/movie?id=77',{headers:{cookie:'sinora_session=valid'}})).status,503);
    assert.equal((await fetch(base+'/api/movies')).status,200);assert.ok(calls>0);
  }finally{server.close();}
});
