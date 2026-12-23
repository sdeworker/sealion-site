'use strict';
const $=s=>document.querySelector(s);
const app=$('#app'), notice=$('#notice');
const languages={zh:'中文',en:'英文',ru:'俄文',all:'三语共用'};
const names={desk:'工作台',news:'新闻动态',home:'首页内容',product:'产品资料',industry:'行业应用',case:'案例展示',intro:'企业介绍',cert:'资质荣誉',contact:'联系方式',review:'内容审核',members:'账号管理',log:'操作记录',account:'我的账号',removed:'已下架新闻'};
const states={draft:'草稿',review:'待审核',live:'已发布',new:'未保存',removed:'已下架'};
const icons={
  desk:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  news:'M3 5h14v15H5a2 2 0 0 1-2-2z M17 9h4v9a2 2 0 0 1-2 2h-2 M7 9h6M7 13h6M7 16h3',
  home:'M3 10l9-7 9 7v10H3z M10 20v-7h4v7',
  product:'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M8 5l8 5',
  industry:'M3 21V9l6 3V9l6 3V4h5l1 17z M7 16h1m3 0h1m3 0h1',
  case:'M3 6h18v14H3z M8 6V3h8v3 M3 11l9 3 9-3 M12 12v3',
  intro:'M5 21V3h11v18 M16 10h4v11M2 21h20M9 7h2m-2 4h2m-2 4h2',
  cert:'M5 9a7 7 0 1 0 14 0 7 7 0 1 0-14 0 M8 15l-1 7 5-3 5 3-1-7M9 9l2 2 4-4',
  contact:'M6 3h4l1 5-3 2c1 3 3 5 6 6l2-3 5 1v4c0 3-3 4-7 2C9 18 5 14 3 8 2 5 3 3 6 3z',
  review:'M8 5H4v16h16V5h-4M8 3h8v4H8z M8 14l3 3 5-6',
  members:'M3 20v-2c0-5 12-5 12 0v2 M5 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M16 5a4 4 0 0 1 0 7 M18 15q4 0 4 5',
  account:'M4 21v-2c0-6 16-6 16 0v2 M7 8a5 5 0 1 0 10 0 5 5 0 1 0-10 0',
  log:'M3 11a9 9 0 1 1 2 7 M3 4v7h6 M12 7v6l4 2',
  link:'M14 4h6v6m0-6L10 14M10 5H4v15h15v-6',
  exit:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  add:'M12 4v16M4 12h16', next:'M9 5l7 7-7 7', back:'M15 5l-7 7 7 7',
  search:'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6',
  close:'M5 5l14 14M19 5 5 19',menu:'M3 6h18M3 12h18M3 18h18',
  eye:'M2 12Q12 -3 22 12Q12 27 2 12 M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  check:'M4 12l5 5L20 6', lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  upload:'M12 16V3M7 8l5-5 5 5M4 14v7h16v-7',
  copy:'M8 8h12v13H8zM4 16V3h12',
  arrow:'M4 12h16M14 6l6 6-6 6',
};
let user=null,items=[],group='desk',lang='zh',dirty=false,active=null,msgTimer,heading,main,nav;
const isAdmin=()=>user?.role==='admin';
const role=r=>r==='admin'?'管理员':'编辑员';
const fmt=t=>t?new Date(t).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'';
function el(tag,cls='',...children){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  for(const ch of children.flat(Infinity))if(ch!==null && ch!==undefined && ch!==false)node.append(ch);
  return node;
}
const div=(cls,...c)=>el('div',cls,...c), label=t=>el('span','muted',t), small=t=>el('small','',t);
function icon(key){
  const ns='http://www.w3.org/2000/svg',node=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  node.setAttribute('viewBox','0 0 24 24');node.setAttribute('aria-hidden','true');
  path.setAttribute('d',icons[key]||icons.news);node.append(path);return node;
}
function picture(src,alt='',cls=''){
  const n=el('img',cls);n.src=src.startsWith('/media/')?'/admin'+src:src;n.alt=alt;n.loading='lazy';return n;
}
function link(t,url){
  const n=el('a','link',t,icon('link'));n.href=url;n.target='_blank';n.rel='noopener noreferrer';return n;
}
function notify(t,fail=false){
  let target=document.querySelector('dialog[open] .message')||notice;
  clearTimeout(msgTimer);target.hidden=false;target.className='message'+(fail?' error':'');target.textContent=t;
  msgTimer=setTimeout(()=>{target.hidden=true;},fail?8000:3400);
}
async function run(fn,b){
  if(b?.disabled)return;
  if(b)b.disabled=true;
  try{await fn();}catch(e){notify(e.message||'操作未完成，请重试。',true);}
  finally{if(b)b.disabled=false;}
}
function button(t,fn,cls='btn',key){
  const n=el('button',cls,key?icon(key):null,t);
  n.type='button';n.onclick=()=>run(fn,n);return n;
}
function symbol(title,fn,key){
  const n=button('',fn,'symbol',key);n.title=title;n.setAttribute('aria-label',title);return n;
}
function input(name,type='text',placeholder='',auto='off'){
  const n=el('input');n.type=type;n.name=name;n.placeholder=placeholder;n.required=true;n.autocomplete=auto;
  if(type==='password'){n.maxLength=128;n.minLength=14;}
  return n;
}
function field(t,n,help=''){
  let body=n;
  if(n.type==='password')body=div('password',n,symbol('显示或隐藏密码',()=>{n.type=n.type==='password'?'text':'password';},'eye'));
  return el('label','field',el('span','',t),body,help?small(help):null);
}
function form(t,fn,...nodes){
  const b=el('button','btn primary wide',t,icon('arrow'));b.type='submit';
  const f=el('form','stack',nodes,b);
  f.onsubmit=e=>{e.preventDefault();run(()=>fn(Object.fromEntries(new FormData(f))),b);};return f;
}
function select(name,options,current){
  const n=el('select');n.name=name;
  for(const [v,t] of Object.entries(options)){const opt=el('option','',t);opt.value=v;n.append(opt);}
  n.value=current;return n;
}
function codeBox(t){
  return div('secret',el('code','',t),symbol('复制',async()=>{await navigator.clipboard.writeText(t);notify('已复制，请妥善保存。');},'copy'));
}
function modal(title,wide=false){
  const d=el('dialog',wide?'large':''),note=div('message'),body=div(wide?'viewer':'stack dialogbody');
  note.hidden=true;
  const close=()=>d.close();
  d.append(div('dialoghead',el('h2','',title),symbol('关闭',close,'close')),note,body);
  d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();
  return {body,close,d};
}
async function api(action,data={}){
  const isFile=action==='upload';
  let res;
  try{res=await fetch('/admin/api/'+action,{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':isFile?'image/webp':'application/json','X-Sealion':'1'},body:isFile?data:JSON.stringify(data)});
  }catch{throw Error('连接中断，请检查网络后重试。');}
  const p=await res.json().catch(()=>({}));
  if(res.status===401 && user){user=null;dirty=false;document.querySelectorAll('dialog').forEach(d=>d.close());signIn();}
  if(!res.ok)throw Error(p.error||'后台暂时无法连接，请稍后刷新。');
  return p;
}
const logo=()=>picture('/assets/logo.png','海狮科技','logo');
function signIn(enroll=false){
  user=null;document.title='官网内容管理 · 海狮科技';
  const card=div('accesscard'),photo=div('photo'),page=div('access',photo,div('right',card));
  app.replaceChildren(page);
  const photos=[['gravimetric','米重控制系统'],['ultrasonic','在线测厚系统'],['quality-storage','后端检测系统'],['multi-component','多组分配混料系统']];
  function show(i){
    const [src,title]=photos[i];
    const image=picture('/assets/home-banner/'+src+'-installation.webp',title);image.loading='eager';
    photo.replaceChildren(image,div('photofoot',div('',el('span','kicker','SEALION  /  安装现场'),el('h2','',title)),
      div('inline',symbol('上一张',()=>show((i+3)%4),'back'),el('span','num','0'+(i+1)+' / 04'),symbol('下一张',()=>show((i+1)%4),'next'))));
  }
  show(0);
  function content(title,desc,...children){
    card.replaceChildren(logo(),el('h1','',title),el('p','desc',desc),...children);
  }
  const toggle=(t,v)=>button(t,()=>signIn(v),'textbtn');
  const code=()=>input('code','text','6 位动态码','one-time-code');
  const newPwd=()=>[field('设置密码',input('password','password','至少 14 位','new-password')),field('确认密码',input('confirm','password','再次输入密码','new-password'))];
  if(enroll){
    content('激活管理账号','请使用公司负责人提供的专属激活码。',form('下一步',async data=>{
      const r=await api('enroll',data);
      content('设置登录验证','登录账号为 '+r.name+'，请在 10 分钟内完成。',form('完成激活',async d=>{
        if(d.password!==d.confirm)throw Error('两次输入的密码不一致。');
        const p=await api('activate',{pending:r.pending,password:d.password,code:d.code});await start(p);
      },r.factor?div('hint',el('p','','在手机验证器中添加账号，选择手动输入密钥，类型选“基于时间”。'),codeBox(r.factor)):small('验证码已发送至工作邮箱。'),
      field('动态码',code()),newPwd()),toggle('重新开始',true));
    },field('工作邮箱',input('email','email','请输入公司掌握的邮箱','email')),field('一次性激活码',input('token','text','粘贴专属激活码'))),
    toggle('已有账号，返回登录',false));
  }else{
    content('官网内容管理','登录海狮科技网站管理后台',form('登录',async data=>{
      const r=await api('login',data);
      if(r.user)return start(r);
      content('身份验证',r.method==='email'?'请输入工作邮箱收到的动态码。':'请输入手机验证器中显示的动态码。',form('进入工作台',async d=>{
        await start(await api('login',{...data,ref:r.ref,code:d.code}));
      },field('动态码或恢复码',code(),'每个动态码只能使用一次。')),toggle('返回登录',false));
    },field('账号',input('name','text','请输入管理账号','username')),field('密码',input('password','password','请输入密码','current-password'))),
    toggle('首次使用，激活账号',true),div('accessfoot',link('访问官网','/')));
  }
}

async function start(p){
  if(!p.user)return signIn(!p.initialized);
  user=p.user;dirty=false;lang='zh';group='desk';
  heading=el('h1');main=el('main');nav=el('nav');
  const sidebar=el('aside','',div('brand',logo(),symbol('收起菜单',()=>sidebar.classList.remove('open'),'close')),nav);
  const tools=div('tools',link('浏览官网','/'),button(user.name,()=>go('account'),'identity','account'),symbol('退出登录',async()=>{
    if(!leave())return;
    await api('logout');dirty=false;items=[];active=null;signIn();
  },'exit'));
  const header=el('header','',div('inline',symbol('打开菜单',()=>sidebar.classList.add('open'),'menu'),heading),tools);
  app.replaceChildren(div('layout',sidebar,div('workspace',header,main)));
  if(p.recovery) {
    const {d,body,close}=modal('请保存一次性恢复码');
    d.oncancel=e=>e.preventDefault();d.querySelector('.symbol').remove();
    if(p.factor)body.append(el('p','','原验证器已失效。请先在手机验证器中重新添加以下密钥。'),codeBox(p.factor));
    body.append(el('p','','更换手机或无法取得动态码时，可用密码和恢复码登录。此码只显示一次，请保存在公司密码管理器中。'),codeBox(p.recovery),button('已妥善保存',close,'btn primary'));
  }
  await go('desk',true);
}
function leave(){return !dirty||confirm('有尚未保存的修改。确定离开并放弃这些修改吗？');}
function menu(){
  const list=[['', ['desk']],['网站内容',['news','home','product','industry','case','intro','cert','contact']],['管理',['review',...(isAdmin()?['members','log']:[]),'account']]];
  nav.replaceChildren();
  for(const [title,keys] of list){
    if(title)nav.append(el('h3','',title));
    for(const k of keys){
      const btn=button(names[k],()=>go(k),'navbtn'+(group===k?' current':''),k);
      const n=items.filter(r=>r.status==='review').length;
      if(k==='review'&&n)btn.append(el('span','count',n));
      nav.append(btn);
    }
  }
}
function title(t){heading.textContent=t;document.title=t+' · 海狮科技';window.scrollTo(0,0);}
async function go(k,force=false){
  if(!force&&!leave())return;
  $('aside')?.classList.remove('open');
  const rows=(await api('catalog')).items;
  dirty=false;active=null;items=rows;group=k;menu();title(names[k]);
  if(k==='desk')return desk();
  if(k==='members')return accounts();
  if(k==='log')return logs();
  if(k==='account')return profile();
  list();
}
function badge(s){return el('span','badge '+s,states[s]);}
function blank(t){return div('blank',icon('check'),t);}
function row(r){
  const n=button('',async()=>{if(r.lang!=='all')lang=r.lang;await edit(r.id);},'row');
  n.replaceChildren(r.cover?picture(r.cover,'','thumbnail'):div('thumbnail',icon(r.group)),
    div('line',el('b','',r.title),small([names[r.group],languages[r.lang],r.author,r.at?fmt(r.at):''].filter(Boolean).join('  ·  '))),
    badge(r.status),icon('next'));
  return n;
}
function desk(){
  const queue=items.filter(r=>['draft','review'].includes(r.status)).sort((a,b)=>b.at-a.at);
  const n=queue.filter(r=>r.status==='review').length;
  const newsBtn=button('写新闻',()=>edit(null),'btn primary','add');
  const band=div('welcome',div('',el('h2','',user.name+'，你好'),el('p','',n?'还有 '+n+' 份内容待审核。':'所有提交的稿件均已处理。')),newsBtn);
  const quick=div('quick');
  for(const [k,name,hint] of [['home','更换首页图片','轮播图与行业应用'],['product','更新产品资料','规格、图片与介绍'],['cert','更新资质荣誉','证书与专利'],['contact','修改联系方式','电话、邮箱与二维码']]){
    const b=button('',()=>k==='contact'?edit('contact'):go(k),'shortcut');
    b.replaceChildren(icon(k),el('b','',name),small(hint),icon('next'));quick.append(b);
  }
  const recent=items.filter(r=>r.at&&r.status==='live').sort((a,b)=>b.at-a.at).slice(0,5);
  main.replaceChildren(band,quick,div('sheet',div('bar',el('h2','','待办内容'),small(queue.length+' 项')),queue.length?queue.map(row):blank('暂无草稿或待审核的内容')),
    recent.length?div('sheet',div('bar',el('h2','','最近发布')),recent.map(row)):div('how',el('h2','','日常维护流程'),
    el('p','','选择栏目和语言，编辑后预览。保存草稿可以稍后继续，提交审核后由管理员核对并发布。'),
    small('首页、产品、证书和新闻按语言分别维护。电话、邮箱和二维码修改一次，三种语言同步更新。')));
}
function langSwitch(fn){
  const n=div('tabs');
  for(const k of ['zh','en','ru'])n.append(button(languages[k],()=>{lang=k;fn();},k===lang?'selected':''));
  return n;
}
function list(){
  const all=['contact','review'].includes(group);
  const search=input('q','search','搜索标题或账号');search.required=false;
  const sheet=div('sheet'),top=div('bar filters',all?el('h2','',names[group]):langSwitch(list),div('search',icon('search'),search),group==='news'?button('写新闻',()=>edit(null),'btn primary','add'):null);
  function refresh(){
    const q=search.value.trim().toLowerCase();
    const rows=items.filter(r=>(all||r.lang===lang)&&(group==='review'?r.status==='review':r.group===group)
      &&(r.title+' '+(r.author||'')).toLowerCase().includes(q)).sort((a,b)=>(b.at||0)-(a.at||0));
    sheet.replaceChildren(...(rows.length?rows.map(row):[blank(q?'没有找到匹配内容':group==='review'?'暂无待审核的稿件':'此语言暂无内容')]));
  }
  search.oninput=refresh;refresh();
  main.replaceChildren(top,sheet);
  if(!all)main.append(el('p','tip',group==='news'?'各语言独立发布。切换上方语言后即可新增对应语言的新闻。':'修改只对所选语言生效，发布后请核对其他语言版本。'));
}
async function upload(file) {
  if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16*1024*1024)
    throw Error('请选择 16 MB 以内的 JPG、PNG 或 WebP 图片。');
  const src=await createImageBitmap(file);
  if(Math.min(src.width,src.height)<32){src.close();throw Error('图片尺寸过小，请使用清晰的原图。');}
  const scale=Math.min(1,4096/Math.max(src.width,src.height));
  const canvas=el('canvas');canvas.width=Math.round(src.width*scale);canvas.height=Math.round(src.height*scale);
  const ctx=canvas.getContext('2d');ctx.drawImage(src,0,0,canvas.width,canvas.height);src.close();
  for(const quality of [.94,.85,.75,.62]){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
    if(blob && blob.type==='image/webp' && blob.size<=2097152)return (await api('upload',blob)).path;
  }
  throw Error('图片压缩后仍超过 2 MB，请选择尺寸稍小的图片。');
}
function editField(f,r,fields){
  const value=r.values[f.key]??'',origin=r.live[f.key];
  let box,control;
  if(f.type==='image'){
    const preview=div('imagebox'),picker=el('input');picker.type='file';picker.accept='image/png,image/jpeg,image/webp';picker.hidden=true;
    const change=button(value?'替换图片':'选择图片',()=>picker.click(),'btn','upload');
    const refresh=()=>preview.replaceChildren(r.values[f.key]?picture(r.values[f.key],f.label):small('尚未选择图片'));
    refresh();
    picker.onchange=()=>run(async()=>{
      if(!picker.files[0])return;
      r.busy=true;change.textContent='上传中…';
      try{
        r.values[f.key]=await upload(picker.files[0]);dirty=true;refresh();
      }finally{r.busy=false;change.textContent='替换图片';picker.value='';}
    },change);
    box=div('field',el('span','',f.label),div('imagefield',preview,
      div('stack',picker,change,small('JPG、PNG、WebP，最大 16 MB'),f.optional?button('移除图片',()=>{r.values[f.key]='';dirty=true;refresh();},'textbtn'):null)));
  } else {
    if(f.type==='area'){
      control=el('textarea');control.rows=f.key==='body'?13:Math.max(3,Math.min(7,Math.ceil(value.length/45)));
    }else if(f.type==='category')control=select(f.key,{company:'公司新闻',exhibition:'展会新闻'},value);
    else control=input(f.key,f.type==='phone'?'tel':f.type==='date'&&value.length===7?'month':f.type);
    control.value=value;control.name=f.key;control.required=!f.optional;
    if('maxLength' in control)control.maxLength=f.max;
    if(f.type==='number'){control.min='0';control.max='9999999';}
    control.oninput=()=>{r.values[f.key]=control.value;dirty=true;};
    box=field(f.label,control);
  }
  if(value!==origin && r.status==='review')box.append(div('diff',small('当前官网'),f.type==='image'&&origin?picture(origin,'原图'):el('p','',origin||'暂无')));
  fields.append(box);
}

async function edit(id){
  if(!leave())return;
  const r=id?await api('open',{id}):await api('create',{lang});
  active=r;dirty=false;
  if(group!=='review'){group=r.group;menu();}
  const fresh=r.status==='new',review=r.status==='review',draft=r.status==='draft';
  const meta={id:r.id,version:r.version,schema:r.schema};
  const values=()=>({...meta,values:r.values});
  title(names[r.group]);
  const back=button('返回列表',()=>go(group),'textbtn','back');
  const header=div('edithead',div('inline',back,small(languages[r.lang]),badge(r.status)),el('h2','',r.title));
  if(r.note)header.append(div('hint','审核意见　'+r.note));
  if(r.stale)header.append(div('hint','官网已经换版，请联系技术负责人核对后再继续。'));
  if(!r.writable)header.append(div('hint',r.author+' 正在维护此稿件。当前为只读模式。'));
  const formarea=el('form','fields');formarea.onsubmit=e=>e.preventDefault();
  let part,chunk=0;
  for(const f of r.fields){
    if(f.block || !part || chunk===15){
      const section=el('details','sheet part'),name=f.block||'更多内容';
      section.open=r.fields.length<24||!part||review && r.fields.length<100;
      part=div('partbody');chunk=0;
      formarea.append(section);
      section.append(el('summary','',name),part);
    }
    chunk++;editField(f,r,part);
  }
  if(!r.writable||r.stale)formarea.querySelectorAll('input,textarea,button,select').forEach(n=>n.disabled=true);
  function ready(){
    if(r.busy)throw Error('图片正在上传，请稍后。');
    const invalid=formarea.querySelector(':invalid');
    if(invalid){invalid.closest('details').open=true;invalid.reportValidity();return false;}
    return true;
  }
  async function save(action,msg){
    if(!ready())return;
    if(action==='submit'&&!confirm('确认提交这份内容给管理员审核吗？提交后，官网仍显示当前版本。'))return;
    await api(action,values());dirty=false;
    if(action==='save')await edit(r.id);else await go(isAdmin()?'review':'desk',true);
    notify(msg);
  }
  async function operate(action,q,msg,more={}){
    if(r.busy)throw Error('请等待图片上传完成。');
    if(dirty&&action!=='discard')throw Error('当前有未提交的修改，请先重新提交审核或返回列表放弃修改。');
    if(!confirm(q))return;
    await api(action,{...meta,...more});dirty=false;await go(group,true);notify(msg);
  }
  async function preview(){
    if(!ready()&&r.writable)return;
    const {url}=await api('preview',values());
    const {body}=modal('页面预览 · '+languages[r.lang],true);
    const frame=el('iframe');frame.title='仅供核对的官网预览';frame.setAttribute('sandbox','allow-same-origin');
    frame.src=url;
    const tools=div('viewtools',small('仅本人可见，预览保留 10 分钟。'));
    if(r.group==='home'){
      const slides=select('slides',{'0':'轮播图 1','1':'轮播图 2','2':'轮播图 3','3':'轮播图 4'},'0');
      slides.setAttribute('aria-label','预览轮播图');
      slides.onchange=()=>frame.contentDocument?.querySelectorAll('[data-banner-slide]').forEach((slide,i)=>{
        slide.classList.toggle('is-active',i===Number(slides.value));
        slide.setAttribute('aria-hidden',String(i!==Number(slides.value)));
      });
      tools.append(slides);
    }
    tools.append(button('电脑',()=>frame.className='','textbtn'),button('手机',()=>frame.className='mobile','textbtn'));
    body.append(tools,frame);
  }
  const actions=div('actions',button('预览',preview,'btn','eye'));
  if(r.writable&&!r.stale){
    if(!review) actions.append(button('保存草稿',()=>save('save','草稿已保存。')));
    if(!review||!isAdmin())actions.append(button('提交审核',()=>save('submit','已提交审核。'),'btn primary','check'));
    if(review&&isAdmin()){
      actions.append(button('退回修改',async()=>{
        const note=prompt('请填写修改意见');
        if(note?.trim())await operate('return','确认退回给编辑员吗？','已退回修改。',{note});
      }),button('重新提交',()=>save('submit','修改已重新提交。')),
      button('确认发布',()=>operate('publish','确认将已审核的'+languages[r.lang]+'内容发布到官网吗？','已发布到官网。'),'btn primary','check'));
    }
  }
  const more=div('extra');
  if(r.writable&&(draft||review))more.append(button('放弃草稿',()=>operate('discard','确定放弃这份草稿吗？未发布的修改会丢失。','已放弃草稿。'),'textbtn danger'));
  if(!fresh&&!draft&&!review){
    if(r.status==='live')more.append(link('打开官网页面',r.path));
    if(r.canWithdraw&&isAdmin())more.append(button('下架这篇新闻',()=>operate('withdraw','文章和列表入口将从官网移除，是否确认？','新闻已下架。'),'textbtn danger'));
    if(r.history.length){
      const history=button('历史版本',()=>{
        const {body,close}=modal('恢复发布前的内容');
        for(const h of r.history)body.append(div('bar',div('',el('p','',fmt(h.at)+' · '+h.author),small(h.previous?'恢复到 '+fmt(h.previous):r.id.includes('-post-')?'恢复至未发布状态':'恢复到官网原版')),
          button('恢复',async()=>{close();await operate('restore','原版本会立即重新发布，确认恢复吗？','已恢复。',{key:h.key});})));
      },'textbtn','log');more.append(history);
    }
  }
  const tabs=fresh?div('bar',el('p','tip','发布语言'),langSwitch(()=>edit(null))):null;
  main.replaceChildren(header,...(tabs?[tabs]:[]),formarea,more,actions);
}
async function accounts(){
  const {members,invites}=await api('members');
  const add=button('邀请同事',()=>{
    const {body}=modal('邀请同事');
    body.append(form('生成一次性邀请',async d=>{
      if(d.role==='admin'&&!confirm('此人将能直接发布网站内容并管理其他账号，确定授予管理员权限吗？'))return;
      const {token}=await api('invite',d);
      body.replaceChildren(el('p','','已为 '+d.name+' 生成激活码。此码只显示一次，24 小时内有效。'),
        codeBox(token),small('请通过公司私密渠道交给本人。对方打开后台，点击“首次使用，激活账号”，填写获邀邮箱并设置独立密码。'));
      await accounts();
    },field('登录账号',input('name','text','字母开头，至少 3 位')),field('工作邮箱',input('email','email','对方的公司邮箱')),
      field('角色',select('role',{editor:'编辑员',admin:'管理员'},'editor'),'编辑员可保存草稿、提交审核。管理员还可发布、恢复版本和管理账号。')));
  },'btn primary','add');
  const deck=div('sheet');
  for(const u of [...members,...invites]){
    const pending=!!u.expires,can=pending||u.active&&u.name!==user.name&&u.name!=='sealion_admin';
    const t=pending?'撤销邀请':'停用账号';
    deck.append(div('row',div('thumbnail',icon('account')),div('line',el('b','',u.name+' · '+role(u.role)),small(u.email+(pending?' · 有效至 '+fmt(u.expires):''))),
      label(pending?'待激活':u.active?'正常':'已停用'),can?button(t,async()=>{
        if(!confirm('确定'+t+' '+u.name+' 吗？该账号将无法登录。'))return;
        await api(pending?'cancelInvite':'revoke',{name:u.name});await accounts();notify('已完成。');
      },'textbtn danger'):null));
  }
  main.replaceChildren(div('bar',el('h2','','成员与邀请'),add),deck,el('p','tip','每位同事应使用独立账号。交接时先邀请接任者，确认可以正常登录后再停用离职账号。'));
}
async function logs(){
  const records=(await api('log')).items;
  main.replaceChildren(div('bar',el('h2','','最近操作'),small('北京时间 · 最多 150 条')),
    div('sheet',records.map(l=>div('row',div('line',el('b','',l.action),small(l.name+' · '+l.label)),small(fmt(l.at))))));
}
function profile(){
  main.replaceChildren(div('sheet profile',el('h2','',user.name+' · '+role(user.role)),el('p','desc',user.email+' · '+(user.method==='email'?'邮箱验证':'手机验证器')),
    form('修改密码',async d=>{
      if(d.password!==d.confirm)throw Error('两次输入的密码不一致。');
      await api('password',{old:d.old,password:d.password});profile();notify('密码已更新，其他设备需要重新登录。');
    },field('当前密码',input('old','password','','current-password')),field('新密码',input('password','password','至少 14 位','new-password')),
      field('确认新密码',input('confirm','password','','new-password')))));
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
run(async()=>{try{await start(await api('status'));}catch(e){
  app.replaceChildren(div('loading',el('h2','','暂时无法打开后台'),el('p','',e.message),button('重新连接',()=>location.reload(),'btn primary')));
}});
