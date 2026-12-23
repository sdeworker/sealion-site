from html.parser import HTMLParser
from pathlib import Path
import re
import unittest
from urllib.parse import unquote, urlsplit


PUBLIC = Path(__file__).resolve().parents[1] / "public"
ROOTS = {"zh": "/", "en": "/en/", "ru": "/ru/"}


class Elements(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.elements = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, dict(attrs)))


def local_file(url):
    path = unquote(urlsplit(url).path).lstrip("/")
    if not path or path.endswith("/"):
        path += "index.html"
    candidate = PUBLIC / path
    if not candidate.exists() and not candidate.suffix:
        candidate = candidate.with_suffix(".html")
    return candidate


def catalogue_links(prefix):
    html = local_file(prefix + "industries/").read_text(encoding="utf-8")
    return [attrs["href"] for tag, attrs in Elements(html).elements
            if tag == "a" and "pcard" in attrs.get("class", "").split()]


class IndustryNavigationTest(unittest.TestCase):
    def test_each_homepage_has_localized_entry_below_its_image(self):
        for lang, prefix in ROOTS.items():
            with self.subTest(language=lang):
                html = local_file(prefix).read_text(encoding="utf-8")
                section = re.search(r'<section\b[^>]*\bid="industries"[^>]*>(.*?)</section>', html, re.S)
                self.assertIsNotNone(section)
                elements = Elements(section[1]).elements
                links = [attrs["href"] for tag, attrs in elements if tag == "a"]
                self.assertIn(f"/assets/apply/industry-applications-{lang}-4k.webp", links)
                self.assertIn(prefix + "industries/", links)
                self.assertTrue(local_file(prefix + "industries/").is_file())
                self.assertLess(section[1].index("</a>"), section[1].index('class="ind-more"'))

    def test_catalogues_have_the_same_twelve_localized_destinations(self):
        expected = {url.rsplit("/", 1)[-1] for url in catalogue_links(ROOTS["zh"])}
        self.assertEqual(len(expected), 12)
        for lang, prefix in ROOTS.items():
            with self.subTest(language=lang):
                links = catalogue_links(prefix)
                self.assertEqual(len(links), 12)
                self.assertEqual({url.rsplit("/", 1)[-1] for url in links}, expected)
                for url in links:
                    self.assertTrue(url.startswith(prefix + "industries/"), url)
                    self.assertTrue(local_file(url).is_file(), url)

    def test_detail_links_and_return_paths_resolve(self):
        for lang, prefix in ROOTS.items():
            for url in catalogue_links(prefix):
                with self.subTest(language=lang, page=url):
                    html = local_file(url).read_text(encoding="utf-8")
                    main = html.split("<main", 1)[1].split("</main>", 1)[0]
                    elements = Elements(main).elements
                    links = [attrs["href"] for tag, attrs in elements if tag == "a"]
                    self.assertGreaterEqual(links.count(prefix + "industries/"), 2)
                    for href in links:
                        if not href.startswith("/"):
                            continue
                        target = local_file(href)
                        self.assertTrue(target.is_file(), f"{url}: {href}")
                        fragment = urlsplit(href).fragment
                        if fragment:
                            self.assertIn(f'id="{fragment}"', target.read_text(encoding="utf-8"))
                    for tag, attrs in elements:
                        if tag == "img" and attrs.get("src", "").startswith("/"):
                            self.assertTrue(local_file(attrs["src"]).is_file(), attrs["src"])

    def test_language_switch_destinations_exist_for_every_industry_page(self):
        relative_pages = ["index.html"] + [url.rsplit("/", 1)[-1] for url in catalogue_links("/")]
        for relative in relative_pages:
            for lang, prefix in ROOTS.items():
                with self.subTest(language=lang, page=relative):
                    page = local_file(prefix + "industries/" + relative)
                    elements = Elements(page.read_text(encoding="utf-8")).elements
                    alternates = {attrs.get("hreflang"): attrs.get("href")
                                  for tag, attrs in elements
                                  if tag == "link" and attrs.get("rel") == "alternate"}
                    for hreflang, target_prefix in (("zh-CN", "/"), ("en", "/en/"), ("ru", "/ru/")):
                        target = alternates.get(hreflang)
                        self.assertIsNotNone(target, hreflang)
                        self.assertTrue(urlsplit(target).path.startswith(target_prefix + "industries/"))
                        self.assertTrue(local_file(target).is_file(), target)


if __name__ == "__main__":
    unittest.main()
