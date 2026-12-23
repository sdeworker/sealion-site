import { DurableObject } from 'cloudflare:workers';
import { accountAction, authenticated, authRoutes, cleanup, requireAdmin } from './accounts.mjs';
import { site, guardHeaders, json, requireThat as check, readData, text, failure, readBytes } from './common.mjs';
import { entries, record, makeArticle, validate, defaults, mediaPath } from './content.mjs';
import { schema, pathInfo, template, state, render, previewMode } from './pages.mjs';

const uid=()=>crypto.randomUUID();
const now=()=>Date.now();
const publicData=row=>({version:row.version,at:row.at,author:row.author,status:row.status,title:row.data?.title});
const description=(r,row)=>r.group==='news' && row?.data.title || r.title;
const version=(db,id)=>db.get('revision:'+id)||'base';
const live=(db,id)=>db.get('live:'+id);
const draft=(db,id)=>db.get('draft:'+id);
function assertWritable(user,d) {
  check(!d || user.role==='admin' || user.name===d.author,'这份草稿正由其他同事维护，请联系管理员。',403);
}
function overview(db) {
  const rows=new Map(entries.map(r=>[r.id,r]));
  const out=[];
  const progress=new Map();
  for(const [k,m] of db.list({prefix:'meta:'})){
    const id=k.slice(5);
    if(!rows.has(id)) rows.set(id,record(id));
    progress.set(id,m);
  }
  for(const r of rows.values()) {
    const meta=progress.get(r.id);
    if(r.fresh && !meta)continue;
    out.push({id:r.id,lang:r.lang,group:r.group,title:meta?.title||r.title,path:r.path,
      status:meta?.status||'live',cover:meta?.cover??r.cover,at:meta?.at,author:meta?.author});
  }
  return out;
}
function metadata(db,r,revision) {
  const row=draft(db,r.id)||live(db,r.id);
  db.put('revision:'+r.id,revision);
  const key='meta:'+r.id;
  if(!row) {
    if(r.fresh && Array.from(db.list({prefix:'history:'+r.id+':',limit:1})).length)
      return db.put(key,{status:'removed',title:'已下架 · '+(db.get(key)?.title||'新闻'),at:now()});
    return db.delete(key);
  }
  db.put(key,{...publicData(row),title:description(r,row),cover:row.data.cover??row.data.f0?.match(/^\/media\/.*\.webp$/)?.[0]??r.cover});
}
function saveLive(db,r,row,user) {
  const id=r.id;
  const prev=live(db,id);
  const ver=uid();
  db.put('history:'+id+':'+now()+'-'+ver,{
    version:ver,at:now(),author:user.name,previous:prev||null,action:row?'发布':'恢复原版'
  });
  const k='live:'+id;
  if(row) {
    const published={...row,version:ver,author:user.name,status:'live',at:now()};
    db.put(k,published);
    for(const path of Object.values(row.data).filter(x=>mediaPath.test(x))){
      const attr=db.get('image:'+path);
      check(attr,'图片已失效，请重新上传。',409);
      db.put('image:'+path,{...attr,released:true});
    }
    if(r.group==='news'){
      const {body,...summary}=row.data;
      db.put('headline:'+id,summary);
    }
  }else{
    db.delete(k);
    db.delete('headline:'+id);
  }
  if(r.group==='news' && r.lang==='ru')db.put('ru-news',Array.from(db.list({prefix:'headline:news-ru-',limit:1})).length>0);
  db.delete('draft:'+id);
  metadata(db,r,ver);
  return ver;
}
function fullRow(r,data,fields,fingerprint,user) {
  const changes=r.fresh?data:Object.fromEntries(fields.filter(f=>f.value!==data[f.key]).map(f=>[f.key,data[f.key]]));
  return {id:r.id,schema:fingerprint,data:changes,version:uid(),author:user.name,at:now()};
}
function webp(bytes) {
  const fail=()=>check(false,'请重新选择一张 JPG、PNG 或 WebP 静态图片。',415);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<30 || view.getUint32(0)!==0x52494646 || view.getUint32(4,true)+8!==bytes.length || view.getUint32(8)!==0x57454250)fail();
  let width=0,height=0;
  for(let i=12;i<bytes.length;){
    if(i+8>bytes.length)fail();
    const tag=view.getUint32(i), len=view.getUint32(i+4,true), p=i+8;
    if(!len || p+len>bytes.length || width)fail();
    if(tag===0x56503820 && len>10 && bytes[p+3]===157 && bytes[p+4]===1 && bytes[p+5]===42){
      width=view.getUint16(p+6,true)&16383;height=view.getUint16(p+8,true)&16383;
    } else if(tag===0x5650384c && len>5 && bytes[p]===47) {
      const bits=view.getUint32(p+1,true);
      width=(bits&16383)+1;height=((bits>>14)&16383)+1;
    } else if(tag!==0x56503858 && tag!==0x414c5048 && tag!==0x49434350)fail();
    i=p+len+(len%2);
    if(i>bytes.length)fail();
  }
  if(width<32 || height<32 || width>4096 || height>4096)fail();
}
export class SiteEditor extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.db=ctx.storage.kv;
    this.atomic=fn=>ctx.storage.transactionSync(fn);
    this.log=(user,action,label)=>this.db.put('log:'+now()+'-'+uid(),{
      at:now(),name:user.name,action,label
    });
  }
  async alarm() {
    const db=this.db;
    cleanup(db);
    for(const [key,t] of db.list({prefix:'preview:'}))if(t.expires<now())db.delete(key);
    for(const [key,img] of db.list({prefix:'image:'})){
      if(!img.released && img.at<now()-86400000*7 && !db.get('pinned:'+key.slice(6))){
        db.delete('file:'+key.slice(6));db.delete(key);
      }
    }
    await this.ctx.storage.setAlarm(now()+3600000);
  }
  file(request,path,isPublic){
    const db=this.db;
    check(mediaPath.test(path),'未找到图片。',404);
    const attr=db.get('image:'+path);
    if(!isPublic)authenticated(db,request);
    check(attr && (attr.released||!isPublic),'未找到图片。',404);
    return new Response(request.method==='HEAD'?null:db.get('file:'+path),{headers:{
      ...guardHeaders,'content-type':'image/webp','cache-control':isPublic?'public, max-age=31536000, immutable':'private, no-store'
    }});
  }
  async fetch(request) {
    try {return await this.handle(request);}
    catch(err){return failure(err);}
  }
  async handle(request){
    const db=this.db,url=new URL(request.url),path=url.pathname;
    if(url.origin==='https://editor.internal' && path==='/published')
      return json(state(db,pathInfo(url.searchParams.get('path'))));
    check(url.origin===site || url.origin==='https://sealion-tech.com','请使用官网后台。',403);
    if(path.startsWith('/media/')) return this.file(request,path,true);
    if(path.startsWith('/admin/media/'))return this.file(request,path.slice(6),false);
    if(path.startsWith('/admin/preview/')){
      const user=authenticated(db,request);
      const p=db.get('preview:'+path.split('/').pop());
      check(p?.author===user.name && p.expires>now(),'预览已过期，请重新生成。',404);
      const r=record(p.id),info=pathInfo(r.path);
      const html=await template(this.env,r.path);
      authenticated(db,request);
      const output=render(html,info,state(db,info,p),true);
      return new Response(previewMode(output),{headers:{...guardHeaders,'content-type':'text/html; charset=utf-8',
        'x-frame-options':'SAMEORIGIN','content-security-policy':"default-src 'none'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-same-origin"}});
    }
    if(!(await this.ctx.storage.getAlarm()))await this.ctx.storage.setAlarm(now()+3600000);
    const action=path.split('/').pop();
    if(action==='upload'){
      authenticated(db,request);
      check(request.headers.get('content-type')==='image/webp','请选择静态图片。',415);
      const bytes=await readBytes(request,2097152);
      const user=authenticated(db,request);
      webp(bytes);
      const image='/media/'+uid()+'.webp',k='quota:'+user.name;
      const quota=db.get(k);
      const n=(quota && quota.at>now()-86400000)?quota:{at:now(),bytes:0};
      n.bytes+=bytes.byteLength;
      check(n.bytes<=64*1024*1024,'今天的图片上传量已达上限。',429);
      this.atomic(()=>{
        db.put('file:'+image,bytes);
        db.put('image:'+image,{author:user.name,at:now()});
        db.put(k,n);
        this.log(user,'上传图片',Math.ceil(bytes.length/1024)+' KB');
      });
      return json({path:image});
    }
    const data=await readData(request);
    if(authRoutes.has(action))return accountAction(this,request,action,data,this.env);
    const user=authenticated(db,request);
    if(action==='catalog')return json({items:overview(db)});
    if(action==='log') {
      requireAdmin(user);
      return json({items:Array.from(db.list({prefix:'log:',reverse:true,limit:150}),([,v])=>v)});
    }
    const r=action==='create'?makeArticle(data.lang):record(data.id);
    const {id}=r;
    const html=r.group==='news'||r.group==='contact'?'':await template(this.env,r.path);
    authenticated(db,request);
    const {fields,fingerprint}=schema(r,html);
    const d=draft(db,id),l=live(db,id),row=d||l;
    const current=version(db,id);
    if(action==='open'||action==='create'){
      const history=user.role==='admin'?Array.from(db.list({prefix:'history:'+id+':',reverse:true,limit:20}),([,h])=>({
        at:h.at,author:h.author,key:h.version,previous:h.previous?.at||null
      })):[];
      return json({id,lang:r.lang,title:description(r,row),group:r.group,fields,version:current,schema:fingerprint,
        values:{...defaults(fields),...row?.data},live:{...defaults(fields),...l?.data},
        status:d?.status||(r.fresh&&!l?(db.get('meta:'+id)?'removed':'new'):'live'),author:row?.author,note:d?.note,
        writable:!d || user.role==='admin' || user.name===d.author,
        stale:!!row && row.schema!==fingerprint,path:r.path,history,canWithdraw:!!l && r.fresh});
    }
    check(current===data.version && data.schema===fingerprint,'内容已经更新，请重新打开核对。',409);
    if(action==='discard') {
      check(d,'没有可撤销的草稿。',409);
      assertWritable(user,d);
      this.atomic(()=>{
        db.delete('draft:'+id);
        metadata(db,r,uid());
        this.log(user,'放弃草稿',description(r,d));
      });
      return json({ok:true});
    }
    if(action==='preview'||action==='save'||action==='submit'){
      if(action!=='preview') assertWritable(user,d);
      check(!row || row.schema===fingerprint,'原始网页已换版，请先联系技术负责人核对。',409);
      const values=validate(fields,data.values,path=>{
        const img=db.get('image:'+path);
        return img && (img.released || img.author===user.name || user.role==='admin' || Object.values(d?.data||{}).includes(path));
      });
      const next=fullRow(r,values,fields,fingerprint,user);
      if(action==='preview') {
        const key=uid();
        db.put('preview:'+key,{...next,expires:now()+600000});
        return json({url:'/admin/preview/'+key});
      }
      next.status=action==='save'?'draft':'review';
      this.atomic(()=>{
        for(const path of Object.values(next.data).filter(v=>mediaPath.test(v)))db.put('pinned:'+path,true);
        db.put('draft:'+id,next);
        metadata(db,r,next.version);
        this.log(user,action==='save'?'保存草稿':'提交审核',description(r,next));
      });
      return json({ok:true,version:next.version});
    }
    requireAdmin(user);
    if(action==='return'||action==='publish'){
      check(d && d.status==='review' && d.schema===fingerprint,'请先提交审核并核对最新版本。',409);
      this.atomic(()=>{
        if(action==='return'){
          const next={...d,note:text(data.note,300),version:uid(),status:'draft'};
          db.put('draft:'+id,next);metadata(db,r,next.version);
        }else saveLive(db,r,d,user);
        this.log(user,action==='return'?'退回修改':'审核发布',description(r,d));
      });
      return json({ok:true});
    }
    if(action==='restore'||action==='withdraw'){
      check(!d,'请先处理未完成的草稿。',409);
      let previous=null;
      if(action==='restore'){
        const rec=Array.from(db.list({prefix:'history:'+id+':',reverse:true,limit:20}),([,h])=>h).find(h=>h.version===data.key);
        check(rec && (!rec.previous || rec.previous.schema===fingerprint),'该版本不可用。',409);
        previous=rec.previous;
      }else check(r.fresh && l,'只能下架后台新增的文章。',409);
      this.atomic(()=>{
        saveLive(db,r,previous,user);
        this.log(user,action==='restore'?'恢复版本':'下架新闻',description(r,l));
      });
      return json({ok:true});
    }
    check(false,'操作不存在。',404);
  }
}
