import { requireThat as check, escape as esc, root, langs, text, object, site } from './common.mjs';
import catalog from './catalog.json' with {type:'json'};

export {catalog};
export const entries = Object.values(catalog);
export const mediaPath = /^\/media\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/;
export const locale = path => path.match(/^\/(en|ru)(?:\/|$)/)?.[1] || 'zh';
export const newSlug = /^news-(zh|en|ru)-(post-[a-f0-9]{32})$/;
export function record(id) {
  if (typeof id==='string' && Object.hasOwn(catalog,id)) return catalog[id];
  const match=typeof id==='string' && id.match(newSlug);
  check(match,'找不到该内容。',404);
  return {id,lang:match[1],path:root(match[1])+'news/'+match[2],group:'news',title:'新增新闻',fresh:true};
}
export function makeArticle(lang) {
  check(langs.includes(lang));
  return record('news-'+lang+'-post-'+crypto.randomUUID().replaceAll('-',''));
}
const fromHtml = v => v.replace(/&(amp|quot|apos|#x27|#39|lt|gt|nbsp);/g,(_,k)=>({
  amp:'&',quot:'"',apos:"'",'#x27':"'",'#39':"'",lt:'<',gt:'>',nbsp:' '
})[k]);
const plain = s => fromHtml(s.replace(/<[^>]+>/g,'').trim());
const simple=(key,label,value='',type='text',max=300,block='')=>({key,label,value,type,max,block});
const shared=[
  simple('hotline','服务热线','+86-4008-404080','phone',32,'电话和邮箱'),
  simple('mobile','业务手机','+86-18922127202','phone',32),
  simple('mail','业务邮箱','jackdai1225@163.com','email',150),
  simple('qq','QQ 邮箱','2428582102@qq.com','email',150),
  simple('district','所在地区','广州市黄埔区','text',80,'办公地址'),
  simple('street','中文地址','联浦街 8 号联东知识城数字谷 U4 栋 9 楼'),
  simple('city','英文城市','Guangzhou'),
  simple('en','英文地址','9F, Building U4, Digital Valley, Liandong Knowledge City, 8 Lianpu Street, Huangpu District, Guangzhou'),
  simple('ru','俄文地址','Гуанчжоу, р-н Хуанпу, ул. Ляньпу 8, Digital Valley, корп. U4, 9 этаж'),
  simple('wechat','业务微信','/assets/contact/sales-wechat-qr.jpg','image',160,'联系二维码'),
  simple('whatsapp','WhatsApp','/assets/contact/sales-whatsapp-qr.png','image'),
  simple('official','微信公众号','/assets/contact/official-account-qr.jpg','image')
];
export function defaults(fields) { return Object.fromEntries(fields.map(f=>[f.key,f.value])); }
export function validate(fields,input,allowed) {
  object(input);
  check(Object.keys(input).length===fields.length,'页面字段已有更新，请重新打开。',409);
  const values={};
  for(const f of fields) {
    const v=text(input[f.key],Math.max(f.max,f.value.length),!f.optional);
    if(v===f.value && v!==''){values[f.key]=v;continue;}
    const valid={
      image:()=>!v && f.optional || mediaPath.test(v) && allowed(v),
      phone:()=>/^\+?[0-9][0-9 -]{5,27}[0-9]$/.test(v),
      email:()=>/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v),
      category:()=>['company','exhibition'].includes(v),
      number:()=>/^(0|[1-9]\d{0,6})$/.test(v),
      date:()=>/^20\d\d-\d\d(-\d\d)?$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v),
      text:()=>!v.includes('\n'),
      area:()=>true
    };
    check(valid[f.type](), '请检查「'+f.label+'」的内容或图片权限。');
    values[f.key]=v;
  }
  return values;
}
function newsFields(r) {
  const values=r.values||{};
  return [
    simple('title','新闻标题',values.title,'text',180,'新闻信息'),
    simple('date','显示日期',values.date || new Date(Date.now()+28800000).toISOString().slice(0,10),'date',10),
    simple('category','新闻分类',values.category||'company','category'),
    simple('summary','列表摘要',values.summary,'area',600),
    {...simple('cover','封面图片',values.cover,'image'),optional:true},
    simple('body','正文（回车分段）',values.body,'area',24000,'文章内容')
  ];
}

// Fields are derived only from a trusted static template. A submitted value never
// becomes a selector, tag name, attribute name or executable HTML.
export function layout(r,html,values={}) {
  if(r.group==='contact') return {fields:shared,html};
  if(r.group==='news') return {fields:newsFields(r),html};
  const fields=[];
  let section='',count=0;
  function field(label,value,type='text',max=300) {
    const key='f'+fields.length;
    fields.push(simple(key,label,value,type,Math.max(max,value.length),section));
    section='';
    return values[key]??value;
  }
  function editable(s,label,type='area') {
    const original=fromHtml(s.trim());
    if(!original) return s;
    const v=field(label,original,type,type==='area'?5000:350);
    return v===original?s:esc(v);
  }
  function image(s,label) {
    const img=s.match(/<img\b[^>]*\bsrc="(\/assets\/[^"]+)"[^>]*>/);
    if(!img) return s;
    const path=field(label,fromHtml(img[1]),'image');
    if(path===fromHtml(img[1])) return s;
    return s.replace(/\b(href|src)="\/assets\/[^"]+"/g,(_,k)=>k+'="'+esc(path)+'"')
      .replace(/\s(?:srcset|sizes)="[^"]*"/g,'');
  }
  const page=html.replace(/<main\b[^>]*>[\s\S]*?<\/main>/,main=>{
    if(r.group==='home') {
      main=main.replace(/<figure [^>]*data-banner-slide[^>]*>[\s\S]*?<\/figure>/g,s=>{
        section='轮播图 '+(++count);
        return image(s,'现场照片').replace(/<strong>([^<]+)<\/strong>/,(_,t)=>'<strong>'+editable(t,'图片标题','text')+'</strong>')
          .replace(/\balt="([^"]*)"/,(_,t)=>'alt="'+editable(t,'图片说明','text')+'"');
      });
      section='首页数据';
      let stat=0;
      main=main.replace(/data-count="(\d+)"/g,(_,v)=>'data-count="'+esc(field(['行业经验','知识产权','合作客户'][stat++],v,'number',7))+'"');
      section='行业应用';
      return main.replace(/<a class="industry-overview"[^>]*>[\s\S]*?<\/a>/,s=>image(s,'行业应用总览图'));
    }
    if(r.group==='intro') {
      section='企业价值观';
      return main.replace(/<div class="ab-copy">[\s\S]*?<\/div>/,block=>block
        .replace(/(<h2 [^>]*>)([\s\S]*?)(<\/h2>)/,(_,a,body,b)=>a+body.replace(/>([^<>]*\S[^<>]*)<|^[^<>]*\S[^<>]*(?=<)/g,(s,inner)=>{
          const t=inner??s;
          return (inner?'>':'')+editable(t,'标题片段 '+(++count),'text')+(inner?'<':'');
        })+b)
        .replace(/(<p[^>]*>)([^<]+)(<\/p>)/g,(_,a,t,b)=>a+editable(t,'公司介绍')+b));
    }
    if(r.group==='cert') return main.replace(/<figure class="cert">[\s\S]*?<\/figure>/g,s=>{
      section='证书 '+(++count);
      const original=s.match(/class="cert-t">([^<]*)</)?.[1];
      let caption=original;
      const result=image(s,'证书图片').replace(/(class="cert-(kind|t|no)">)([^<]+)</g,(_,a,key,t)=>{
        const val=editable(t,({kind:'资质类别',t:'证书名称',no:'证书编号'})[key],key==='t'?'area':'text');
        if(key==='t') caption=val;
        return a+val+'<';
      });
      return original && original!==caption?result.replace(/\b(alt|aria-label)="[^"]*"/g,(_,k)=>k+'="'+caption+'"'):result;
    });
    section='页面内容';
    const labels={h1:'主标题',h2:'小标题',h3:'子标题',p:'正文',li:'条目',th:'参数名称',td:'参数',figcaption:'图片说明'};
    return main.replace(/<(h[123]|p|li|th|td|figcaption)\b([^>]*)>([^<>]+)<\/\1>|<a [^>]*href="\/assets\/[^"]+"[^>]*>\s*<img\b[^>]+>\s*<\/a>|<img\b[^>]+>/g,
      (s,tag,attrs,t)=>{
        if(!tag) return image(s,'图片 '+(++count));
        if(tag==='h2') section=plain(t).slice(0,45);
        return '<'+tag+attrs+'>'+editable(t,labels[tag],tag==='p'||t.length>120?'area':'text')+'</'+tag+'>';
      });
  });
  check(fields.length>0,'该模板暂时不能编辑。',409);
  return {fields,html:page};
}

const orig=defaults(shared);
function contact(html,lang,changes) {
  const v={...orig,...changes};
  const replacements=new Map();
  for(const k of ['hotline','mobile','mail','qq','wechat','whatsapp','official']) {
    replacements.set(orig[k],v[k]);
    if(['hotline','mobile'].includes(k)) replacements.set('tel:'+orig[k].replace(/[- ]/g,''),'tel:'+v[k].replace(/[- ]/g,''));
  }
  if(lang==='zh'){
    replacements.set(orig.district,v.district);
    replacements.set(orig.street,v.street);
  }else if(lang==='en' && (changes.en || changes.city)){
    replacements.set(orig.en,v.en);
    replacements.set('Liandong Knowledge City, Huangpu District',v.en);
    replacements.set('<p class="cc-big">Guangzhou</p>',v.city);
  }else if(lang==='ru') replacements.set(orig.ru,v.ru);
  const rx = new RegExp(Array.from(replacements.keys(),s=>s.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('|'),'g');
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|[^]+?(?=<script\b|$)/g,part=>{
    if(part.startsWith('<script')) {
      if(!part.includes('application/ld+json'))return part;
      return part.replace(rx,t=>JSON.stringify(replacements.get(t)).slice(1,-1).replace(/</g,'\\u003c'));
    }
    return part.replace(rx,t=>t.startsWith('<p')?'<p class="cc-big">'+esc(v.city)+'</p>':esc(replacements.get(t)));
  });
}
const words={
  zh:['新闻动态','公司新闻','展会新闻','查看详情','返回新闻动态','海狮科技'],
  en:['News','Company news','Exhibitions','Read more','Back to news','Sealion Tech'],
  ru:['Новости','Новости компании','Выставки','Подробнее','Все новости','Sealion Tech']
};
function category(lang,v){return words[lang][v.category==='company'?1:2];}
export function newsCard(r,v){
  const lang=r.lang,url=r.path,heading=esc(v.title);
  const img=v.cover?'<div class="nw-img"><a href="'+url+'"><img src="'+esc(v.cover)+'" alt="'+heading+'" loading="lazy" width="400" height="280"></a></div>':'';
  return '<article class="nw'+(img?' nw--img':'')+'"><time class="nw-date" datetime="'+v.date+'"><span class="nw-d">'+v.date.slice(8)+'</span><span class="nw-ym">'+v.date.slice(0,7)+'</span></time>'+img+
    '<div class="nw-body"><span class="nw-cat">'+category(lang,v)+'</span><h3><a href="'+url+'">'+heading+'</a></h3><p>'+esc(v.summary)+'</p><a class="nw-more" href="'+url+'">'+words[lang][3]+' &rarr;</a></div></article>';
}
function newsLinks(html,lang,isList=false){
  const links=langs.map(l=>'<a href="'+root(l)+'news" hreflang="'+(l==='zh'?'zh-CN':l)+'"'+(l===lang?' aria-current="true"':'')+'>'+({zh:'中文',en:'English',ru:'Русский'})[l]+'</a>').join('');
  return html.replace(/(<div class="nav-drop nav-lang">[\s\S]*?<div class="nav-drop-menu">)[\s\S]*?<\/div>/,(_,a)=>a+links+'</div>')
    .replace(/<link rel="alternate" hreflang="[^"]+"[^>]*>/g,'')
    .replace('</head>',()=> (isList?langs.map(l=>'<link rel="alternate" hreflang="'+(l==='zh'?'zh-CN':l)+'" href="'+site+root(l)+'news">').join(''):'')+'</head>');
}
function metadata(html,lang,path,title,summary,cover) {
  const label=esc(title+' — '+words[lang][5]);
  return html.replace(/<title>[\s\S]*?<\/title>/,()=>'<title>'+label+'</title>')
    .replace(/<link rel="canonical"[^>]*>/,()=>'<link rel="canonical" href="'+site+path+'">')
    .replace(/<meta (name|property)="(description|og:description|og:title|og:url|og:image|twitter:description|twitter:title|twitter:image)" content="[^"]*">/g,(s,k,prop)=>{
      const c=prop.endsWith('title')?label:prop.endsWith('url')?site+path:prop.endsWith('image')?site+(cover||'/assets/logo.png'):esc(summary);
      return '<meta '+k+'="'+prop+'" content="'+c+'">';
    }).replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g,'');
}
export function article(html,r,v) {
  const lang=r.lang, url=root(lang)+'news', title=esc(v.title);
  const back='<a class="nv-back" href="'+url+'">&larr; '+words[lang][4]+'</a>';
  const img=v.cover?'<div class="nv-cover"><img src="'+esc(v.cover)+'" alt="'+title+'"></div>':'';
  const body=v.body.split(/\r?\n/).filter(Boolean).map(p=>'<p>'+esc(p)+'</p>').join('\n');
  const view='<article class="section nv"><div class="wrap nv-wrap">'+back+'<span class="nv-cat">'+category(lang,v)+'</span><h1>'+title+
    '</h1><div class="nv-meta"><time datetime="'+v.date+'">'+v.date+'</time></div>'+img+'<div class="nv-body">'+body+'</div>'+back+'</div></article>';
  if(r.fresh) html=newsLinks(html,lang).replace(/(<main\b[^>]*>)[\s\S]*?<\/main>/,(_,a)=>a+view+'</main>');
  else html=html.replace(/<article class="section nv">[\s\S]*?<\/article>/,()=>view)
    .replace(/(<nav class="crumb wrap">.*<span>).*?(<\/span>)/,(_,a,b)=>a+title+b);
  return metadata(html,lang,r.path,v.title,v.summary,v.cover);
}
export function newsList(html,lang,path,updates,ruOn){
  const category=path.split('/').at(-1);
  const all=new Map(entries.filter(r=>r.group==='news' && r.lang===lang).map(r=>[r.id,{r,v:r.values}]));
  for(const [id,values] of Object.entries(updates)) {
    const r=record(id);
    if(r.lang===lang) all.set(id,{r,v:{...r.values,...values}});
  }
  const cards=[...all.values()].filter(({v})=>category==='news'||v.category===category)
    .sort((a,b)=>b.v.date.localeCompare(a.v.date)).map(({r,v})=>newsCard(r,v)).join('\n');
  if(lang==='ru') {
    html=html.replace(/(<main\b[^>]*>)[\s\S]*?<\/main>/,(_,a)=>a+'<section class="section"><div class="wrap"><div class="sh"><h1>Новости</h1></div><div class="nw-list">'+cards+'</div></div></section></main>');
    html=metadata(html,lang,path,'Новости','Новости компании и выставки Sealion Tech');
  } else if(Object.keys(updates).length){
    html=html.replace(/(<div class="nw-list">)\s*<article\b[\s\S]*<\/article>/,(_,a)=>a+cards)
      .replace(/<span class="nw-n">\d+<\/span>/,()=>'<span class="nw-n">'+(cards.match(/<article /g)||[]).length+'</span>');
  }
  return ruOn && category==='news'?newsLinks(html,lang,true):html;
}
export function globalContent(html,lang,contacts,ruOn){
  if(ruOn && lang==='ru')html=html.replace('<a href="/ru/contact.html">Контакты</a>','<a href="/ru/news">Новости</a>\n      <a href="/ru/contact.html">Контакты</a>');
  return contacts?contact(html,lang,contacts):html;
}
