import { digest } from './accounts.mjs';
import { entries, record, article, newsList, layout, globalContent, defaults, locale, newSlug } from './content.mjs';
import { requireThat as check, root, site } from './common.mjs';

const byPath=new Map();
for(const r of entries) {
  if(!byPath.has(r.path))byPath.set(r.path,[]);
  byPath.get(r.path).push(r);
}
export function pathInfo(path) {
  const lang=locale(path), section=path.slice(root(lang).length);
  const list=/^news(?:\/(?:company|exhibition))?$/.test(section) && (lang!=='ru'||section==='news');
  const post=/^news\/post-[a-f0-9]{32}$/.test(section);
  const special=post||(list&&lang==='ru');
  const items=post?[record('news-'+lang+'-'+section.slice(5))]:(byPath.get(path)||[]);
  const asset=special?root(lang)+(lang==='ru'?'industries/':'news'):path;
  return {lang,path,items,asset,post,list,special};
}
export async function template(env,path) {
  const {asset}=pathInfo(path);
  const res=await env.ASSETS.fetch(new Request(site+asset));
  check(res.status===200 && res.headers.get('content-type')?.includes('text/html'),'官网页面读取失败，请稍后重试。',503);
  return res.text();
}
export function schema(r,html) {
  const {fields}=layout(r,html);
  const fingerprint=digest(JSON.stringify(r.fresh?'post-v1':fields));
  return {fields,fingerprint};
}
export function state(db,info,preview=null) {
  const {items,list,lang}=info;
  const get=id=>preview?.id===id?preview:db.get('live:'+id);
  const published=items.filter(r=>r.group!=='contact').map(r=>get(r.id)).filter(Boolean);
  const contacts=get('contact')?.data;
  const ruOn=!!db.get('ru-news') || !!(preview && newSlug.test(preview.id) && record(preview.id).lang==='ru');
  const news={};
  if(list)for(const [k,v] of db.list({prefix:'headline:news-'+lang+'-'})) news[k.slice(9)]=v;
  return {published,contacts,ruOn,news};
}
export function render(html,info,s,strict=false) {
  const {published,contacts,ruOn,news}=s,{list,lang,path,post}=info;
  if(post && !published.length || (list && lang==='ru' && !ruOn)) return null;
  if(list && (Object.keys(news).length || ruOn)) html=newsList(html,lang,path,news,ruOn);
  for(const row of published) {
    const r=record(row.id);
    const {fields,fingerprint}=schema(r,html);
    if(fingerprint!==row.schema) {
      check(!strict,'官网原始内容已更新，需重新编辑此版本。',409);
      continue;
    }
    if(r.group==='news') html=article(html,r,{...defaults(fields),...row.data});
    else html=layout(r,html,row.data).html;
  }
  return globalContent(html,lang,contacts,ruOn);
}
export function previewMode(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'')
    .replace(/src="\/media\//g,'src="/admin/media/')
    .replace(/<a\b[^>]*>/g,tag=>tag.replace(/\s(?:target|href)="[^"]*"/g,''))
    .replace(/<link [^>]*href="https:\/\/fonts\.[^>]+>/g,'')
    .replace(/(<span data-count="(\d+)"[^>]*>)0/g,'$1$2')
    .replace(/loading="lazy"/g,'loading="eager"')
    .replace(/\sdata-reveal\b/g,'')
    .replace(/<html\b[^>]*>/,t=>t.replace('class="js"',''));
}
