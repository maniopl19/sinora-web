import pg from 'pg';
import { createAccountService, normalizePhone } from './accounts.mjs';

// Preserve certificate verification while accepting both real newlines and
// escaped newlines from environment-variable editors.
export function normalizeCACert(value){
  const text=String(value||'').replace(/\\r\\n|\\n|\\r/g,'\n').trim();
  const blocks=[];const re=/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g;let match;
  while((match=re.exec(text))){const body=match[1].replace(/\s+/g,'');if(!body||!/^[A-Za-z0-9+/=]+$/.test(body))return text;const rows=body.match(/.{1,64}/g)||[];blocks.push('-----BEGIN CERTIFICATE-----\n'+rows.join('\n')+'\n-----END CERTIFICATE-----');}
  return blocks.length?blocks.join('\n')+'\n':text;
}
export function poolFromEnv(){
  if(!process.env.DATABASE_URL)return null;
  const u=new URL(process.env.DATABASE_URL);u.searchParams.delete('sslmode');u.searchParams.delete('sslrootcert');
  const ca=normalizeCACert(process.env.SINORA_DB_CA);
  // Fail closed: never disable TLS certificate verification.
  return new pg.Pool({connectionString:u.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca}:{})},max:8,connectionTimeoutMillis:7000,idleTimeoutMillis:30000});
}
function cookies(req){const out={};for(const x of String(req.headers.cookie||'').split(';')){const at=x.indexOf('=');if(at>0)out[x.slice(0,at).trim()]=x.slice(at+1).trim();}return out;}
function readJson(req){return new Promise((resolve,reject)=>{let body='',bytes=0,tooBig=false;req.on('data',chunk=>{bytes+=chunk.length;if(bytes>8192){tooBig=true;body='';}else if(!tooBig)body+=chunk;});req.on('end',()=>{if(tooBig)return reject(Object.assign(new Error('درخواست بیش از حد بزرگ است.'),{status:413}));try{const v=JSON.parse(body||'{}');if(!v||typeof v!=='object'||Array.isArray(v))throw Error();resolve(v);}catch{reject(Object.assign(new Error('درخواست معتبر نیست.'),{status:400}));}});req.on('error',reject);});}
const fail=(status,message)=>Object.assign(new Error(message),{status});
// Map errors to a small allowlist of diagnostic labels; never log raw errors or secrets.
export function accountDiagnostic(error){
  const message=String(error?.message||'');
  if(message==='ADMIN_BOOTSTRAP_REQUIRED')return 'ADMIN_BOOTSTRAP_REQUIRED';
  if(message==='ADMIN_PHONE_ALREADY_USED')return 'ADMIN_PHONE_ALREADY_USED';
  const code=String(error?.code||error?.cause?.code||'');
  if(['DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID','ERR_OSSL_PEM_NO_START_LINE'].includes(code))return 'DATABASE_CERTIFICATE';
  if(['28P01','28000'].includes(code))return 'DATABASE_AUTHENTICATION';
  if(['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','EHOSTUNREACH','ENETUNREACH'].includes(code)||message==='Connection terminated due to connection timeout')return 'DATABASE_CONNECTIVITY';
  if(code==='42501')return 'DATABASE_PERMISSIONS';
  if(code==='3D000')return 'DATABASE_NOT_FOUND';
  return 'ACCOUNT_SETUP_UNCLASSIFIED';
}
export function createAccountRouter(pool,{adminPhone=process.env.SINORA_ADMIN_PHONE||'',adminPassword=process.env.SINORA_ADMIN_PASSWORD||'',secureCookies=!(process.env.SINORA_DEV_INSECURE_COOKIES==='1'&&!process.env.ALTARE&&process.env.NODE_ENV!=='production'),publicOrigins=process.env.SINORA_PUBLIC_ORIGINS||process.env.ALTARE_URL||''}={}){
  const service=pool?createAccountService(pool,{adminPhone,adminPassword}):null,limits=new Map();let hashing=0,lastDiagnostic='',lastDiagnosticAt=0;
  function logDiagnostic(code){const now=Date.now();if(code!==lastDiagnostic||now-lastDiagnosticAt>30000){lastDiagnostic=code;lastDiagnosticAt=now;console.error('[SINORA-ACCOUNT]',code);}}
  async function limited(task){if(hashing>=8)throw fail(429,'درخواست‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.');hashing++;try{return await task();}finally{hashing--;}}
  const cookie=(value,maxAge)=>`sinora_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookies?'; Secure':''}`;
  function reply(res,status,obj,extra={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});res.end(JSON.stringify(obj));}
  // Reverse proxies may replace Host with an internal hostname. Trust only the
  // public origin configured by the operator/platform, never client-supplied forwarded headers.
  const trustedOrigins=String(publicOrigins).split(',').map(x=>{try{const u=new URL(x.trim());return (u.protocol==='https:'||(!secureCookies&&u.protocol==='http:'))?u.origin:'';}catch{return '';}}).filter(Boolean);
  function sameOrigin(req){try{const h=req.headers.origin||req.headers.referer;if(!h)return false;const origin=new URL(h);if(!(origin.protocol==='https:'||(!secureCookies&&origin.protocol==='http:')))return false;if(String(publicOrigins).trim())return trustedOrigins.includes(origin.origin);return origin.host.toLowerCase()===String(req.headers.host||'').toLowerCase();}catch{return false;}}
  function throttle(key,max,ms){const now=Date.now();if(limits.size>10000)for(const [k,v] of limits)if(v.until<now)limits.delete(k);if(limits.size>15000)throw fail(429,'درخواست‌ها زیاد است؛ کمی بعد تلاش کنید.');let item=limits.get(key);if(!item||item.until<now){item={n:0,until:now+ms};limits.set(key,item);}if(++item.n>max)throw fail(429,'تلاش‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.');}
  async function handler(req,res,path){
    try{
      if(!service){logDiagnostic('DATABASE_URL_MISSING');throw fail(503,'حساب‌ها هنوز در سرور فعال نشده‌اند.');}
      if(!['GET','POST'].includes(req.method))throw fail(405,'روش درخواست پشتیبانی نمی‌شود.');
      if(req.method==='POST'&&!sameOrigin(req)){logDiagnostic('REQUEST_ORIGIN_MISMATCH');throw fail(403,'درخواست مجاز نیست.');}
      if(req.method==='POST'&&!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')){logDiagnostic('REQUEST_CONTENT_TYPE');throw fail(403,'درخواست مجاز نیست.');}
      const body=req.method==='POST'?await readJson(req):{},token=cookies(req).sinora_session||'';
      const ip=req.socket.remoteAddress||'unknown';
      if(path==='/api/account/register'&&req.method==='POST'){
        throttle('ip:'+ip,400,600000);throttle('phone:'+normalizePhone(body.phone),6,600000);
        if(body.acceptPrivacy!==true)throw fail(400,'برای ساخت حساب باید اطلاعیه حریم خصوصی را بپذیرید.');
        const result=await limited(()=>service.register(body.phone,body.password));return reply(res,201,{user:result.user},{'Set-Cookie':cookie(result.token,2592000)});
      }
      if(path==='/api/account/login'&&req.method==='POST'){
        throttle('ip:'+ip,400,600000);throttle('phone:'+normalizePhone(body.phone),6,600000);
        const result=await limited(()=>service.login(body.phone,body.password));return reply(res,200,{user:result.user},{'Set-Cookie':cookie(result.token,2592000)});
      }
      if(path==='/api/account/logout'&&req.method==='POST'){await service.logout(token);return reply(res,200,{ok:true},{'Set-Cookie':cookie('',0)});}
      const session=await service.getSession(token);
      if(path==='/api/account/me'&&req.method==='GET')return reply(res,200,{user:session?service.userView(session):null});
      if(!session)throw fail(401,'ابتدا وارد حساب شوید.');
      if(path==='/api/account/watch'&&req.method==='POST'){throttle('watch:'+session.id,120,60000);await service.watch(session,body.kind,body.playing);return reply(res,200,{ok:true});}
      if(path==='/api/account/delete'&&req.method==='POST'){throttle('delete:'+session.id,6,600000);await limited(()=>service.remove(session,body.password));return reply(res,200,{ok:true},{'Set-Cookie':cookie('',0)});}
      if(path==='/api/account/admin/users'&&req.method==='GET'){if(session.role!=='admin')throw fail(403,'دسترسی ندارید.');const raw=new URL(req.url,'http://internal').searchParams.get('page')||'0';if(!/^\d{1,6}$/.test(raw)||Number(raw)>100000)throw fail(400,'صفحه معتبر نیست.');return reply(res,200,await service.report(Number(raw)));}
      throw fail(404,'مسیر پیدا نشد.');
    }catch(e){const status=e.status||503;if(!e.status)logDiagnostic(accountDiagnostic(e));return reply(res,status,{error:e.status?e.message:'اتصال به بخش حساب برقرار نشد. تنظیمات پایگاه داده را بررسی کنید.'});}
  }
  async function sessionFromRequest(req){const token=cookies(req).sinora_session||'';if(!token||!service)return null;return service.getSession(token);}
  return {handler,service,sessionFromRequest};
}
