// Run manually with DATABASE_URL, SINORA_DB_CA and the two SINORA_ADMIN_* variables.
// Only an existing admin can be reset; this never promotes an ordinary user.
import { poolFromEnv } from './account-http.mjs';
import { normalizePhone, hashPassword } from './accounts.mjs';
const phone=normalizePhone(process.env.SINORA_ADMIN_PHONE||'');
const password=process.env.SINORA_ADMIN_PASSWORD||'';
if(!phone||password.length<10||Buffer.byteLength(password,'utf8')>256){console.error('Set a valid admin phone and a password of at least 10 characters in protected environment variables.');process.exit(1);}
let pool,client;
try{
  pool=poolFromEnv();if(!pool)throw Error('DATABASE_URL missing');client=await pool.connect();await client.query('BEGIN');
  const result=await client.query("UPDATE sinora_accounts SET password_hash=$1 WHERE phone=$2 AND role='admin' RETURNING id",[await hashPassword(password),phone]);
  if(!result.rowCount){await client.query('ROLLBACK');console.error('No existing admin matched. No user was promoted.');process.exitCode=1;}
  else{await client.query('DELETE FROM sinora_sessions WHERE account_id=$1',[result.rows[0].id]);await client.query('COMMIT');console.log('Existing admin password updated and previous sessions revoked.');}
}catch{if(client)try{await client.query('ROLLBACK');}catch{}console.error('Password reset failed. Check database access and TLS certificate; no secrets were printed.');process.exitCode=1;}
finally{if(client)client.release();if(pool)await pool.end();}
