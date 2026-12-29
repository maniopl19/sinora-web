import http from 'node:http';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalogPath, fetchCatalog } from './catalog.mjs';
import { poolFromEnv, createAccountRouter } from './account-http.mjs';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'public');
const port=Number(process.env.PORT||3000);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.svg':'image/svg+xml'};
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; img-src 'self' data: https: http:; media-src https: http: blob:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'"};
const json=(res,code,body)=>{res.writeHead(code,{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
// Public responses expose labels for browsing, but not the media addresses.
export function publicCatalog(value){
  if(Array.isArray(value))return value.map(publicCatalog);
  if(!value||typeof value!=='object')return value;
  const result={};
  for(const [key,v] of Object.entries(value)){
    if(key==='sources'){
      result.sources=Array.isArray(v)?v.filter(x=>x&&typeof x==='object').map(x=>{const out={};for(const field of ['quality','type','label'])if(typeof x[field]==='string'&&x[field].length<=120&&!/https?:\/\//i.test(x[field]))out[field]=x[field];return out;}):[];
    }else if(typeof v==='string'&&/https?:\/\//i.test(v)&&!['image','cover'].includes(key)){
      result[key]=v.replace(/https?:\/\/[^\s<>"']+/gi,'[پیوند حذف شد]');
    }else result[key]=publicCatalog(v);
  }
  return result;
}
export function createSinoraServer({accounts=createAccountRouter(poolFromEnv()),catalogFetch=fetchCatalog}={}){
  const cache=new Map(),mediaIndex=new Map();
  function indexMovies(items){for(const m of items){if(!m||typeof m!=='object'||!/^\d+$/.test(String(m.id||''))||['serie','series'].includes(String(m.type||''))||!Array.isArray(m.sources))continue;const k=String(m.id);mediaIndex.delete(k);mediaIndex.set(k,{media:m,until:Date.now()+30*60*1000});if(mediaIndex.size>3000)mediaIndex.delete(mediaIndex.keys().next().value);}}
  async function getCatalog(pathname,params){
    const cacheKey=pathname+'?'+params.toString(),hit=cache.get(cacheKey);
    if(hit&&hit.until>Date.now()){indexMovies(hit.items);return hit.items;}
    const key=process.env.SINORA_API_KEY||undefined,roots=process.env.SINORA_CATALOG_ROOT?[process.env.SINORA_CATALOG_ROOT]:undefined;
    const items=await catalogFetch(pathname,params,{...(roots?{roots}:{}),...(key?{key}:{})});
    if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(cacheKey,{items,until:Date.now()+60000});indexMovies(items);return items;
  }
  return http.createServer(async(req,res)=>{
    try{
      const u=new URL(req.url,'http://localhost');
      if(u.pathname.startsWith('/api/account/'))return await accounts.handler(req,res,u.pathname);
      if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Method not allowed'});
      if(u.pathname.startsWith('/api/')){
        if(u.pathname==='/api/health')return json(res,200,{ok:true});
        if(u.pathname==='/api/diagnostics/source-connectivity'){
          let session;try{session=await accounts.sessionFromRequest(req);}catch{return json(res,503,{error:'اتصال به حساب برقرار نشد. دوباره تلاش کنید.'});}
          if(!session)return json(res,401,{error:'برای اجرای آزمایش ابتدا وارد حساب شوید.'});
          const started=Date.now();
          try{
            // HEAD only against the configured, fixed source host. No media is downloaded and no arbitrary URL is accepted.
            const response=await fetch('http://drive3.google.dlserver8080.info/',{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(8000)});
            return json(res,200,{ok:true,reachable:true,status:response.status,durationMs:Date.now()-started,contentType:response.headers.get('content-type'),server:response.headers.get('server')});
          }catch(error){
            const timedOut=error?.name==='TimeoutError'||error?.cause?.code==='ETIMEDOUT';
            return json(res,200,{ok:true,reachable:false,durationMs:Date.now()-started,error:timedOut?'timeout':'connection_failed'});
          }
        }
        if(u.pathname==='/api/playback/movie'||u.pathname==='/api/playback/seasons'){
          let session;try{session=await accounts.sessionFromRequest(req);}catch{return json(res,503,{error:'اتصال به حساب برقرار نشد. دوباره تلاش کنید.'});}
          if(!session)return json(res,401,{error:'برای تماشا ابتدا وارد حساب شوید.'});
          const id=u.searchParams.get('id')||'';if(!/^\d{1,8}$/.test(id)||Number(id)<1)return json(res,400,{error:'شناسه معتبر نیست.'});
          try{
            if(u.pathname.endsWith('/seasons'))return json(res,200,{items:await getCatalog('/api/seasons',new URLSearchParams({id}))});
            let found=mediaIndex.get(id);if(found&&found.until<Date.now()){mediaIndex.delete(id);found=null;}
            if(!found){const q=(u.searchParams.get('q')||'').trim();if(!q||q.length>120)return json(res,404,{error:'اثر در فهرست فعلی یافت نشد؛ دوباره آن را جست‌وجو کنید.'});const results=await getCatalog('/api/search',new URLSearchParams({q}));found=results.some(x=>String(x.id)===id&&!['serie','series'].includes(String(x.type||'')))?mediaIndex.get(id):null;}
            if(!found)return json(res,404,{error:'اثر در کاتالوگ پیدا نشد؛ دوباره آن را جست‌وجو کنید.'});
            return json(res,200,{items:Array.isArray(found.media.sources)?found.media.sources:[]});
          }catch{return json(res,502,{error:'دریافت منابع پخش ناموفق بود. کمی بعد تلاش کنید.'});}
        }
        try{if(!catalogPath(u.pathname,u.searchParams,'x'))return json(res,404,{error:'Not found'});}catch{return json(res,400,{error:'درخواست معتبر نیست.'});}
        try{return json(res,200,{items:publicCatalog(await getCatalog(u.pathname,u.searchParams))});}catch{return json(res,502,{error:'اتصال به سرویس کاتالوگ برقرار نشد. کمی بعد دوباره تلاش کنید.'});}
      }
      let requested;try{requested=decodeURIComponent(u.pathname);}catch{return json(res,400,{error:'Invalid path'});}
      const filename=path.resolve(root,'.'+(requested==='/'?'/index.html':requested));if(!filename.startsWith(root+path.sep))return json(res,403,{error:'Forbidden'});
      try{const stat=await fs.stat(filename);if(!stat.isFile())return json(res,404,{error:'Not found'});res.writeHead(200,{...headers,'Content-Type':mime[path.extname(filename)]||'application/octet-stream','Cache-Control':'no-cache'});if(req.method==='HEAD')return res.end();return res.end(await fs.readFile(filename));}catch{return json(res,404,{error:'Not found'});}
    }catch{return json(res,500,{error:'خطای داخلی سرور'});}
  });
}
export const server=createSinoraServer();
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))server.listen(port,'0.0.0.0',()=>console.log(`Sinora listening on port ${port}`));
