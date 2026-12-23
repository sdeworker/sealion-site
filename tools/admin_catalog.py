"""Build a compact index of editable, trusted site pages. Never includes admin data."""
import json
import html
import re
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
PUBLIC = BASE / 'public'
OUTPUT = BASE / 'admin/catalog.json'


def plain(s):
    return html.unescape(re.sub(r'<[^>]*>', '', s)).strip()


def one(p, s, fallback=None):
    m = re.search(p, s, re.S)
    if m is None and fallback is not None:
        return fallback
    assert m, p
    return plain(m[1])


def catalog():
    rows = {}
    for lang in ['zh', 'en', 'ru']:
        base = PUBLIC if lang == 'zh' else PUBLIC / lang
        root = '/' if lang == 'zh' else f'/{lang}/'

        def add(group, title, slug, suffix='', **meta):
            key = group + '-' + lang + suffix
            rows[key] = dict(id=key, group=group, lang=lang, title=title, path=root+slug, **meta)

        add('home', '首页轮播、数据与行业应用', '', cover='/assets/home-banner/gravimetric-installation.webp')
        add('intro', '企业介绍与价值观', 'about')
        add('cert', '资质荣誉', 'about', cover='/assets/certs/ip-01.jpg')
        for sub, label, group in [('pipe', '管道', 'product'), ('cable', '线缆', 'product'),
                                  ('industries', '行业', 'industry'), ('cases', '案例', 'case')]:
            for page in sorted((base / sub).glob('*.html')):
                if page.stem in ('index', 'video'):
                    continue
                main = page.read_text().split('<main', 1)[1].split('</main>')[0]
                title = one(r'<h1[^>]*>(.*?)</h1>', main, page.stem)
                cover = one(r'<img[^>]* src="(/assets/[^"]+)"', main, '')
                add(group, label+' · '+title, sub+'/'+page.stem, '-'+sub+'-'+page.stem, cover=cover)
        if not (base / 'news.html').exists():
            continue
        listing = (base / 'news.html').read_text()
        for item in re.findall(r'<article class="nw\b.*?</article>', listing, re.S):
            slug = one('/news/([a-z0-9-]+).html', item)
            detail = (base / 'news' / (slug+'.html')).read_text()
            title = one(r'<h1>(.*?)</h1>', detail)
            cover = one(r'nv-cover"><img src="([^"]*)"', detail, '')
            cat = one('class="nw-cat">(.*?)</span>', item)
            body = re.search(r'<div class="nv-body">(.*?)</div>', detail, re.S)[1]
            values = dict(title=title, date=one(r'datetime="([^"]+)"', item),
                          category='exhibition' if re.search(r'展会|exhib|expo', cat, re.I) else 'company',
                          summary=one(r'<p>(.*?)</p>', item, ''),
                          cover=cover, body='\n'.join(plain(p) for p in re.findall(r'<p>(.*?)</p>', body, re.S)))
            assert values['body'], slug
            add('news', title, 'news/'+slug, '-'+slug, cover=cover, values=values)
    rows['contact'] = dict(id='contact', group='contact', lang='all', title='联系方式与二维码', path='/contact')
    return rows


if __name__ == '__main__':
    data = catalog()
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')
    print(f'{len(data)} editable entries')
