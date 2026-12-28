// Accounts and aggregate viewing time. All authorisation is enforced server-side.
import { randomBytes, randomUUID, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt=promisify(scryptCallback);
const SESSION_MS=30*24*60*60*1000;
export function normalizePhone(value){
  const s=String(value||'').replace(/[۰-۹٠-٩]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)>=0?'۰۱۲۳۴۵۶۷۸۹'.indexOf(c):'٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\s()-]/g,'');
  const m=s.match(/^(?:\+98|0098|98|0)?(9\d{9})$/);return m?'+98'+m[1]:'';
}
export async function hashPassword(password){const salt=randomBytes(16);const key=await scrypt(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return 'scrypt$'+salt.toString('base64url')+'$'+key.toString('base64url');}
export async function checkPassword(password,stored){try{const [scheme,s,k]=String(stored).split('$');if(scheme!=='scrypt')return false;const expected=Buffer.from(k,'base64url');if(expected.length!==64)return false;const got=await scrypt(password,Buffer.from(s,'base64url'),64,{N:16384,r:8,p:1,maxmem:64*1024*1024});return timingSafeEqual(expected,got);}catch{return false;}}
const digest=t=>createHash('sha256').update(t).digest('hex');
const userView=u=>({id:u.id,phone:u.phone,role:u.role,movieSeconds:Number(u.movie_seconds||0),seriesSeconds:Number(u.series_seconds||0),createdAt:u.created_at});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const passwordValid=x=>typeof x==='string'&&x.length>=10&&Buffer.byteLength(x,'utf8')<=256;
export function createAccountService(pool,{adminPhone='',adminPassword='',clock=()=>Date.now()}={}){
  let initialized=null,dummyHash=null;
  async function ready(){if(!initialized)initialized=initialize().catch(e=>{initialized=null;throw e;});return initialized;}
  async function initialize(){
    await pool.query(`CREATE TABLE IF NOT EXISTS sinora_accounts (id TEXT PRIMARY KEY, phone TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', movie_seconds BIGINT NOT NULL DEFAULT 0, series_seconds BIGINT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS sinora_sessions (token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES sinora_accounts(id) ON DELETE CASCADE, expires_at TIMESTAMPTZ NOT NULL, watch_kind TEXT, watch_at TIMESTAMPTZ)`);
    await pool.query('CREATE INDEX IF NOT EXISTS sinora_sessions_account_idx ON sinora_sessions(account_id)');
    await pool.query('CREATE INDEX IF NOT EXISTS sinora_sessions_expiry_idx ON sinora_sessions(expires_at)');
    const admins=await pool.query("SELECT id FROM sinora_accounts WHERE role='admin' LIMIT 1");
    if(!admins.rows.length){
      const phone=normalizePhone(adminPhone);if(!phone||!passwordValid(adminPassword))throw new Error('ADMIN_BOOTSTRAP_REQUIRED');
      const existing=await pool.query('SELECT id FROM sinora_accounts WHERE phone=$1',[phone]);
      if(existing.rows.length)throw new Error('ADMIN_PHONE_ALREADY_USED');
      const hash=await hashPassword(adminPassword);await pool.query("INSERT INTO sinora_accounts (id,phone,password_hash,role,created_at) VALUES ($1,$2,$3,'admin',$4) ON CONFLICT (phone) DO NOTHING",[randomUUID(),phone,hash,new Date(clock())]);
    }
    dummyHash=await hashPassword(randomBytes(32).toString('base64url'));
  }
  async function sessionFor(user){await pool.query('DELETE FROM sinora_sessions WHERE expires_at<$1',[new Date(clock())]);const token=randomBytes(32).toString('base64url');await pool.query('INSERT INTO sinora_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,$3)',[digest(token),user.id,new Date(clock()+SESSION_MS)]);return token;}
  async function register(phoneRaw,password){await ready();const phone=normalizePhone(phoneRaw);if(!phone)throw fail(400,'شماره موبایل ایران معتبر نیست.');if(!passwordValid(password))throw fail(400,'رمز باید حداقل ۱۰ نویسه داشته باشد.');const hash=await hashPassword(password);let result;try{result=await pool.query("INSERT INTO sinora_accounts (id,phone,password_hash,role,created_at) VALUES ($1,$2,$3,'user',$4) RETURNING id,phone,role,movie_seconds,series_seconds,created_at",[randomUUID(),phone,hash,new Date(clock())]);}catch(e){if(e.code==='23505')throw fail(409,'ساخت حساب با این شماره ممکن نیست؛ اگر حساب دارید وارد شوید.');throw e;}return {user:userView(result.rows[0]),token:await sessionFor(result.rows[0])};}
  async function login(phoneRaw,password){await ready();const phone=normalizePhone(phoneRaw);if(!phone||typeof password!=='string'||Buffer.byteLength(password)>256)throw fail(401,'شماره یا رمز عبور درست نیست.');const found=await pool.query('SELECT * FROM sinora_accounts WHERE phone=$1',[phone]);const valid=await checkPassword(password,found.rows.length?found.rows[0].password_hash:dummyHash);if(!found.rows.length||!valid)throw fail(401,'شماره یا رمز عبور درست نیست.');return {user:userView(found.rows[0]),token:await sessionFor(found.rows[0])};}
  async function getSession(token){await ready();if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))return null;const result=await pool.query('SELECT a.id,a.phone,a.role,a.movie_seconds,a.series_seconds,a.created_at,s.token_hash,s.expires_at FROM sinora_sessions s JOIN sinora_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>$2',[digest(token),new Date(clock())]);return result.rows[0]||null;}
  async function logout(token){await ready();if(token)await pool.query('DELETE FROM sinora_sessions WHERE token_hash=$1',[digest(token)]);}
  async function remove(session,password){const result=await pool.query('SELECT password_hash,role FROM sinora_accounts WHERE id=$1',[session.id]);if(!result.rows.length||!await checkPassword(String(password||''),result.rows[0].password_hash))throw fail(401,'رمز عبور درست نیست.');if(result.rows[0].role==='admin')throw fail(403,'حساب مدیر از این بخش حذف نمی‌شود.');await pool.query('DELETE FROM sinora_accounts WHERE id=$1',[session.id]);}
  async function report(page=0){await ready();page=Number.isInteger(page)&&page>=0&&page<=100000?page:0;const limit=100;const result=await pool.query('SELECT id,phone,role,movie_seconds,series_seconds,created_at FROM sinora_accounts ORDER BY created_at DESC LIMIT $1 OFFSET $2',[limit,page*limit]);const count=await pool.query('SELECT COUNT(*) AS total FROM sinora_accounts');return {total:Number(count.rows[0].total),users:result.rows.map(userView),limit,page};}
  async function watch(session,kind,playing){
    if(!['movie','series'].includes(kind)||typeof playing!=='boolean')throw fail(400,'درخواست تماشا معتبر نیست.');
    const client=await pool.connect();try{await client.query('BEGIN');const r=await client.query('SELECT watch_kind,watch_at FROM sinora_sessions WHERE token_hash=$1 FOR UPDATE',[session.token_hash]);if(!r.rows.length){await client.query('ROLLBACK');return;}
      const old=r.rows[0],now=clock(),at=old.watch_at?new Date(old.watch_at).getTime():0,elapsed=at?Math.max(0,Math.floor((now-at)/1000)):0,seconds=old.watch_kind===kind&&elapsed<=35?Math.min(elapsed,15):0;
      if(seconds)await client.query(kind==='movie'?'UPDATE sinora_accounts SET movie_seconds=movie_seconds+$1 WHERE id=$2':'UPDATE sinora_accounts SET series_seconds=series_seconds+$1 WHERE id=$2',[seconds,session.id]);
      await client.query('UPDATE sinora_sessions SET watch_kind=$1,watch_at=$2 WHERE token_hash=$3',[playing?kind:null,playing?new Date(now):null,session.token_hash]);await client.query('COMMIT');
    }catch(e){try{await client.query('ROLLBACK');}catch{}throw e;}finally{client.release();}
  }
  return {ready,register,login,getSession,logout,remove,report,watch,userView};
}
