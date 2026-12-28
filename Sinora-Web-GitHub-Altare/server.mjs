import http from 'node:http';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalogPath, fetchCatalog } from './catalog.mjs';
import { poolFromEnv, createAccountRouter } from './account-http.mjs';
const accountRouter=createAccountRouter(poolFromEnv());
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const port = Number(process.env.PORT || 3000);
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.ttf':'font/ttf', '.svg':'image/svg+xml' };
const headers = { 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https: http:; media-src https: http: blob:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'" };
const json = (res, code, body) => { res.writeHead(code, { ...headers, 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }); res.end(JSON.stringify(body)); };
const cache = new Map();
export const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (u.pathname.startsWith('/api/account/')) return await accountRouter.handler(req,res,u.pathname);
    if (!['GET', 'HEAD'].includes(req.method)) return json(res,405,{error:'Method not allowed'});
    if (u.pathname.startsWith('/api/')) {
      if (u.pathname === '/api/health') return json(res,200,{ok:true});
      const key = process.env.SINORA_API_KEY || undefined;
      try { if (!catalogPath(u.pathname,u.searchParams,key || 'x')) return json(res,404,{error:'Not found'}); }
      catch { return json(res,400,{error:'درخواست معتبر نیست.'}); }
      const cacheKey = u.pathname + u.search;
      const hit = cache.get(cacheKey);
      if (hit && hit.until > Date.now()) return json(res,200,{items:hit.items});
      const roots = process.env.SINORA_CATALOG_ROOT ? [process.env.SINORA_CATALOG_ROOT] : undefined;
      try {
        const items = await fetchCatalog(u.pathname,u.searchParams,{...(roots ? {roots}:{}),...(key ? {key}:{})});
        if (cache.size >= 100) cache.delete(cache.keys().next().value);
        cache.set(cacheKey,{items,until:Date.now()+60_000});
        return json(res,200,{items});
      } catch { return json(res,502,{error:'اتصال به سرویس کاتالوگ برقرار نشد. کمی بعد دوباره تلاش کنید.'}); }
    }
    let requested;
    try { requested = decodeURIComponent(u.pathname); } catch { return json(res,400,{error:'Invalid path'}); }
    const filename = path.resolve(root, '.' + (requested === '/' ? '/index.html' : requested));
    if (!filename.startsWith(root + path.sep)) return json(res,403,{error:'Forbidden'});
    try {
      const stat = await fs.stat(filename);
      if (!stat.isFile()) return json(res,404,{error:'Not found'});
      res.writeHead(200,{...headers,'Content-Type':mime[path.extname(filename)] || 'application/octet-stream','Cache-Control':'no-cache'});
      if (req.method === 'HEAD') return res.end();
      const data=await fs.readFile(filename); return res.end(data);
    } catch { return json(res,404,{error:'Not found'}); }
  } catch { return json(res,500,{error:'خطای داخلی سرور'}); }
});
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(port,'0.0.0.0',()=>console.log(`Sinora listening on port ${port}`));
}
