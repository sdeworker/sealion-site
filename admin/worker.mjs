import { guardHeaders, site, json, failure } from './common.mjs';
import { pathInfo, render } from './pages.mjs';
import { mediaPath } from './content.mjs';
import page from './ui/index.html';
import css from './ui/editor.css';
import js from './ui/editor.browser.js';
export { SiteEditor } from './editor.mjs';

const editor=env=>env.EDITOR.get(env.EDITOR.idFromName('sealion-site-v1'));
const ui={
  '/admin':[page,'text/html'],
  '/admin/':[page,'text/html'],
  '/admin/editor.css':[css,'text/css'],
  '/admin/editor.js':[js,'text/javascript']
};
const safeMethod=req=>req.method==='GET'||req.method==='HEAD';
function admin(req,env,url) {
  const path=url.pathname;
  if(url.origin!==site) {
    if(safeMethod(req) && url.hostname==='sealion-tech.com')return Response.redirect(site+'/admin',302);
    return json({error:'请通过官网的安全地址登录。'},403);
  }
  if(safeMethod(req)){
    if(Object.hasOwn(ui,path)){
      const [source,type]=ui[path];
      return new Response(req.method==='HEAD'?null:source,{headers:{...guardHeaders,'content-type':type+'; charset=utf-8'}});
    }
    if(/^\/admin\/preview\/[0-9a-f-]{36}$/.test(path)||mediaPath.test(path.slice(6)))
      return editor(env).fetch(req);
    return json({error:'找不到该页面。'},404);
  }
  if(!/^\/admin\/api\/[a-zA-Z]+$/.test(path)||req.method!=='POST')return json({error:'无效的请求。'},405);
  if(req.headers.get('origin')!==site || req.headers.get('x-sealion')!=='1')
    return json({error:'请回到官网后台操作。'},403);
  return editor(env).fetch(req);
}
async function publicPage(req,env,url){
  const path=url.pathname;
  if(!safeMethod(req)||!/^\/[a-z0-9/-]*$/.test(path))return env.ASSETS.fetch(req);
  const info=pathInfo(path);
  try{
    const result=await editor(env).fetch('https://editor.internal/published?path='+encodeURIComponent(path));
    if(!result.ok) return env.ASSETS.fetch(req);
    const s=await result.json();
    if(!s.published.length && !s.contacts && !s.ruOn && !Object.keys(s.news).length)return env.ASSETS.fetch(req);
    if(info.post && !s.published.length || info.list && info.lang==='ru' && !s.ruOn)return env.ASSETS.fetch(req);
    const base=await env.ASSETS.fetch(new Request(url.origin+info.asset));
    if(base.status!==200 || !base.headers.get('content-type')?.includes('text/html')) return env.ASSETS.fetch(req);
    const html=render(await base.text(),info,s);
    if(!html)return env.ASSETS.fetch(req);
    const headers=new Headers(base.headers);
    for(const key of ['content-encoding','content-length','etag','cf-cache-status','last-modified','content-range','accept-ranges'])headers.delete(key);
    headers.set('cache-control','no-store');
    return new Response(req.method==='HEAD'?null:html,{headers});
  }catch{
    // The static site must remain available even when editorial storage is unavailable.
    return env.ASSETS.fetch(req);
  }
}
export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    try{
      if(url.pathname==='/admin'||url.pathname.startsWith('/admin/'))return await admin(req,env,url);
      if(mediaPath.test(url.pathname) && safeMethod(req))return await editor(env).fetch(req);
      return await publicPage(req,env,url);
    }catch(e){return failure(e);}
  }
};
