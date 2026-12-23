import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {totp,validatePassword} from '../accounts.mjs';
import {entries,record,layout,validate,defaults,globalContent,makeArticle,newsList} from '../content.mjs';
import {pathInfo,render,previewMode,schema} from '../pages.mjs';

const template=path=>readFileSync(new URL('../../public'+path+(path.endsWith('/')?'index':'')+'.html',import.meta.url),'utf8');
const langs=['zh','en','ru'];
const image='/media/'+crypto.randomUUID()+'.webp';
test('All editable forms round-trip the official static content without changes',()=>{
  for(const r of entries){
    const html=template(r.path);
    const form=layout(r,html);
    assert.ok(form.fields.length>0);
    assert.deepEqual(validate(form.fields,defaults(form.fields),()=>false),defaults(form.fields),r.id);
    assert.equal(form.html,html,r.id);
  }
});
test('Home page keeps the four slides and full industry link in every language',()=>{
  for(const lang of langs){
    const r=record('home-'+lang),html=template(r.path),{fields}=schema(r,html);
    const images=fields.filter(f=>f.type==='image');
    assert.equal(images.length,5);
    const overlay=Object.fromEntries(images.map(f=>[f.key,image]));
    const output=layout(r,html,overlay).html;
    assert.equal(output.split(image).length-1,6);
    assert.equal(output.split('data-banner-slide').length-1,4);
    assert.ok(output.includes('href="'+r.path+'industries/"'));
    assert.equal(previewMode(output).split('/admin'+image).length-1,5);
    assert.ok(!previewMode(output).includes('<script'));
  }
});
test('Certificates update the full-size target and thumbnail together',()=>{
  for(const lang of langs){
    const r=record('cert-'+lang),html=template(r.path),{fields}=schema(r,html);
    assert.equal(fields.filter(f=>f.type==='image').length,16);
    const output=layout(r,html,{f0:image}).html;
    assert.ok(output.includes('href="'+image+'"'));
    assert.ok(output.includes('src="'+image+'"'));
    assert.ok(output.includes('data-cert-track'));
  }
});
test('Shared contacts update links and maintain valid structured data',()=>{
  for(const path of ['/','/en/','/ru/']){
    const output=globalContent(template(path),pathInfo(path).lang,{hotline:'+86-4008-000000',street:'海狮 & "软件" 研发部'});
    assert.ok(output.includes('tel:+864008000000'));
    for(const [,body] of output.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g))JSON.parse(body);
  }
});
test('Articles are plain text and appear on the corresponding list',()=>{
  for(const lang of langs){
    const r=makeArticle(lang),info=pathInfo(r.path);
    const html=template(info.asset);
    const v={title:'Example <主标题>',summary:'内容 & 信息',date:'2026-12-23',category:'company',cover:'',body:'第一段\n第二段'};
    const row={id:r.id,data:v,schema:schema(r,html).fingerprint};
    const page=render(html,info,{published:[row],ruOn:true});
    assert.ok(page.includes('Example &lt;主标题&gt;')&&page.includes('<p>第二段</p>'));
    assert.ok(newsList(html,lang,r.path.split('/post-')[0],{[r.id]:v},true).includes(r.path));
  }
});
test('Only uploaded image paths with permission are accepted',()=>{
  const {fields}=layout(record('home-zh'),template('/'));
  const v={...defaults(fields),f0:image};
  assert.throws(()=>validate(fields,v,()=>false));
  assert.equal(validate(fields,v,()=>true).f0,image);
  assert.throws(()=>validate(fields,{...v,f0:'https://example.org/logo.jpg'},()=>true));
});
test('Authenticator interoperates with RFC 6238 and enforces password length',()=>{
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',1),'287082');
  assert.throws(()=>validatePassword('short'));
  validatePassword(crypto.randomUUID());
});
