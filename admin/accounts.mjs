import { randomBytes, createHash, createHmac, timingSafeEqual, scryptSync, randomInt } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { requireThat as check, text, json } from './common.mjs';
import bootstrap from './bootstrap.json' with {type:'json'};

const cookieName = '__Host-sealion';
const maxAge = 8 * 60 * 60;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const token = (n=32) => randomBytes(n).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
function equal(a,b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x,y);
}
function password(secret,salt) {
  return scryptSync(secret, salt, 32, {N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex');
}
export function validatePassword(p) {
  check(typeof p === 'string' && p.length >= 14 && p.length <= 128 && p.trim().length >= 14,
    '请使用 14 到 128 位独立密码，建议由密码管理器生成。');
}
// RFC 6238, six digits, 30-second time steps, 160-bit random key.
export function totp(key, step) {
  const bits = Array.from(key, ch=>alphabet.indexOf(ch).toString(2).padStart(5,'0')).join('');
  const bytes = Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1',bytes).update(counter).digest();
  return String((mac.readUInt32BE(mac[19]&15) & 0x7fffffff) % 1000000).padStart(6,'0');
}
function verifyOTP(user, code) {
  const current = Math.floor(Date.now()/30000);
  for (const step of [current, current-1, current+1]) {
    if (step > (user.lastStep || 0) && equal(totp(user.factor,step),code)) {
      user.lastStep = step;
      return true;
    }
  }
  return false;
}
export function accountName(s) {
  const name = text(s,40).toLowerCase();
  check(/^[a-z][a-z0-9_-]{2,39}$/.test(name),'账号以字母开头，使用 3 到 40 个字母、数字、横线或下划线。');
  return name;
}
function email(s) {
  const value = text(s,150).toLowerCase();
  check(/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value),'请输入有效的工作邮箱。');
  return value;
}
export function requireAdmin(user) {
  check(user.role==='admin','此功能仅限管理员。',403);
}
function safe(user) {
  return {name:user.name, role:user.role, email:user.email, active:user.active, method:user.method, created:user.created};
}
function cookie(value,ttl) {
  return cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+ttl;
}
function sessionKey(req) {
  const m=(req.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-sealion=([a-zA-Z0-9_-]{43})(?:;|$)/);
  return m && 'session:'+digest(m[1]);
}
function issue(db,user,more={}) {
  const key=token();
  db.put('session:'+digest(key),{name:user.name,generation:user.generation,expires:Date.now()+maxAge*1000});
  return json({user:safe(user),...more},200,{'Set-Cookie':cookie(key,maxAge)});
}
export function authenticated(db,request) {
  const key=sessionKey(request), s=key && db.get(key);
  const user=s && db.get('user:'+s.name);
  check(s && s.expires>Date.now() && user?.active && s.generation===user.generation,
    '请重新登录。',401);
  return user;
}
function limit(db,key,count,minutes) {
  const k='limit:'+key;
  let d=db.get(k);
  if (!d || d.expires<=Date.now()) d={count:0,expires:Date.now()+minutes*60000};
  check(d.count<count,'尝试次数较多，请稍后再试。',429);
  d.count++;
  db.put(k,d);
}
export function cleanup(db) {
  for (const prefix of ['session:','limit:','enroll:','invite:','otp:']) {
    for (const [k,row] of db.list({prefix})) if(row.expires<=Date.now()) db.delete(k);
  }
}
function findInvite(db,env,hash) {
  if (!db.get('owner') && (env.CMS_SETUP_DIGEST || bootstrap.digest) &&
      equal(hash, env.CMS_SETUP_DIGEST || bootstrap.digest) &&
      Date.now()<Number(env.CMS_SETUP_EXPIRES || bootstrap.expires)) {
    return {name:'sealion_admin',role:'admin',email:env.CMS_OWNER_EMAIL?.toLowerCase() || null};
  }
  const inv=db.get('invite:'+hash);
  if(inv && inv.expires>Date.now() && !db.get('user:'+inv.name) && db.get('user:'+inv.maker)?.active) return inv;
  check(false,'激活码无效、已使用或已过期。',403);
}
async function sendOTP(db,env,who) {
  check(env.EMAIL && env.MAIL_FROM,'当前未配置邮箱验证码，请联系管理员。',503);
  limit(db,'email:'+who.name,4,10);
  const number=String(randomInt(100000,1000000));
  const ref=token();
  await env.EMAIL.send({to:who.email,from:env.MAIL_FROM,subject:'海狮科技官网后台登录验证',
    text:'本次动态码为 '+number+'，5 分钟内有效。请仅在海狮科技官网管理后台输入。'});
  db.put('otp:'+who.name,{digest:digest(ref+number),expires:Date.now()+300000});
  return ref;
}
function checkEmail(db,who,ref,code) {
  const key='otp:'+who.name, row=db.get(key);
  if(!row || row.expires<=Date.now() || typeof ref!=='string' || !equal(row.digest,digest(ref+code))) return false;
  db.delete(key);
  return true;
}
export const authRoutes = new Set(['status','enroll','activate','login','logout','members','invite','revoke','cancelInvite','password']);
export async function accountAction(ctx,request,action,data,env) {
  const {db,log,atomic}=ctx;
  if (action==='status') {
    let user;
    try {user=authenticated(db,request);} catch(err) {if(err.status!==401) throw err;}
    return json({user:user ? safe(user) : null, initialized:!!db.get('owner'),mail:!!(env.EMAIL && env.MAIL_FROM)});
  }
  if (action==='logout') {
    const k=sessionKey(request);
    if (k) db.delete(k);
    return json({ok:true},200,{'Set-Cookie':cookie('',0)});
  }
  const ip=digest(request.headers.get('cf-connecting-ip')||'unknown').slice(0,24);
  if (['enroll','activate','login'].includes(action)) {
    limit(db,'ip:'+ip,25,10);
    limit(db,'all',150,10);
  }
  if (action==='enroll') {
    const hash=digest(text(data.token,100));
    const inv=findInvite(db,env,hash);
    const addr=email(data.email);
    check(!inv.email || inv.email===addr,'请使用获邀邮箱。',403);
    const method=env.EMAIL && env.MAIL_FROM ? 'email':'totp';
    const factor=method==='totp'?Array.from(randomBytes(32),x=>alphabet[x&31]).join(''):'';
    const user={...inv,email:addr,method,factor};
    const challenge=method==='email'?await sendOTP(db,env,user):'';
    const pending=token();
    db.put('enroll:'+digest(pending),{hash,addr,method,factor,challenge,expires:Date.now()+600000});
    return json({pending,method,factor,name:inv.name});
  }
  if (action==='activate') {
    const key='enroll:'+digest(text(data.pending,100));
    const pending=db.get(key);
    check(pending && pending.expires>Date.now(),'激活请求已过期，请重新开始。',403);
    const inv=findInvite(db,env,pending.hash);
    limit(db,'activate:'+inv.name,8,10);
    validatePassword(data.password);
    const code=text(data.code,16);
    const user={name:inv.name,email:pending.addr,method:pending.method,role:inv.role,active:true,
      created:Date.now(),generation:token(),salt:token(16),factor:pending.factor};
    check(pending.method==='email'?checkEmail(db,user,pending.challenge,code):verifyOTP(user,code),
          '动态码无效或已过期。',403);
    user.password=password(data.password,user.salt);
    const recovery=token(18);
    user.recovery=digest(recovery);
    atomic(()=>{
      db.put('user:'+user.name,user);
      if (!db.get('owner')) db.put('owner',user.name);
      db.delete(key);
      db.delete('invite:'+pending.hash);
      log(user,'激活账号',user.name);
    });
    return issue(db,user,{recovery});
  }
  if (action==='login') {
    const name=accountName(data.name);
    const user=db.get('user:'+name);
    const error='账号、密码或动态码有误，已使用的动态码不能重复使用。';
    if (user) limit(db,'user:'+name,12,10);
    const valid=typeof data.password==='string' && data.password.length<=128 &&
      equal(password(data.password,user?.salt || 'unavailable-profile'),user?.password || '0'.repeat(64));
    if (!user?.active || !valid) {
      if(user) log(user,'登录验证未通过',name);
      check(false,error,401);
    }
    const code=typeof data.code==='string' ? data.code.trim() : '';
    const recovered=user.recovery && equal(digest(code),user.recovery);
    if(!recovered && user.method==='email' && !data.ref)
      return json({ref:await sendOTP(db,env,user),method:'email'});
    if (!recovered && !code) return json({method:'totp'});
    check(recovered || (user.method==='email'?checkEmail(db,user,data.ref,code):verifyOTP(user,code)),error,401);
    if(recovered) {
      delete user.recovery;
      user.generation=token();
      if(user.method==='totp') {
        user.factor=Array.from(randomBytes(32),x=>alphabet[x&31]).join('');
        user.lastStep=0;
      }
    }
    const recovery=recovered?token(18):null;
    if(recovery) user.recovery=digest(recovery);
    db.put('user:'+name,user);
    db.delete('limit:user:'+name);
    log(user,recovered?'使用一次性恢复码登录':'登录',name);
    return issue(db,user,recovered?{recovery,factor:user.factor}:{});
  }
  const user=authenticated(db,request);
  if(action==='password'){
    limit(db,'password:'+user.name,6,10);
    validatePassword(data.password);
    check(typeof data.old==='string' && data.old.length<=128 && equal(password(data.old,user.salt),user.password),'原密码有误。',403);
    user.generation=token();
    user.salt=token(16);
    user.password=password(data.password,user.salt);
    db.put('user:'+user.name,user);
    log(user,'修改密码',user.name);
    return issue(db,user);
  }
  requireAdmin(user);
  if (action==='members') return json({
    members:Array.from(db.list({prefix:'user:'}),([,v])=>safe(v)),
    invites:Array.from(db.list({prefix:'invite:'}),([,v])=>v).filter(v=>v.expires>Date.now())
  });
  if (action==='invite') {
    const name=accountName(data.name),addr=email(data.email);
    check(!db.get('user:'+name),'此账号名已使用。');
    check(['editor','admin'].includes(data.role),'无效的角色。');
    const pending=Array.from(db.list({prefix:'invite:'}));
    check(pending.length<50 && !pending.some(([,i])=>i.name===name && i.expires>Date.now()),'该账号已有待激活邀请，请先撤销旧邀请。');
    const code=token();
    db.put('invite:'+digest(code),{name,email:addr,role:data.role,expires:Date.now()+86400000,maker:user.name});
    log(user,data.role==='admin'?'邀请管理员':'邀请编辑员',name);
    return json({token:code});
  }
  if(action==='cancelInvite') {
    const name=accountName(data.name);
    for (const [key,item] of db.list({prefix:'invite:'})) if (item.name===name) db.delete(key);
    log(user,'撤销邀请',name);
    return json({ok:true});
  }
  if(action==='revoke') {
    const name=accountName(data.name),target=db.get('user:'+name);
    check(target && name!==user.name && name!==db.get('owner'),'不能停用本人或公司主账号。');
    target.active=false;target.generation=token();
    db.put('user:'+name,target);
    for(const [key,item] of db.list({prefix:'invite:'})) if(item.maker===name) db.delete(key);
    log(user,'停用账号',name);
    return json({ok:true});
  }
  check(false,'没有此操作。',404);
}
