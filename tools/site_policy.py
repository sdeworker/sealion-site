"""Check that the generated static pages can run under the site's response policy."""
import base64
from fnmatch import fnmatchcase
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urlsplit


class PagePolicy(HTMLParser):
    def __init__(self, path, scripts, report):
        super().__init__()
        self.path = path
        self.scripts = scripts
        self.report = report

    def problem(self, reason):
        self.report(f"{self.path}:{self.getpos()[0]} {reason}")

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag in {"style", "base", "object", "embed", "iframe", "form"}:
            self.problem(f"当前内容安全策略不支持 <{tag}>")
        if "style" in attrs or any(key.startswith("on") for key in attrs):
            self.problem("样式和事件处理应使用站内 CSS 或 JS 文件")
        if tag == "script":
            if "src" not in attrs:
                if attrs.get("type") != "application/ld+json":
                    self.problem("不允许内嵌可执行脚本")
            else:
                src = attrs["src"] or ""
                if not re.fullmatch(r"/assets/[\w-]+\.js\?v=[0-9a-f]{8}", src):
                    self.problem("脚本必须使用带版本号的站内文件")
                elif not attrs.get("integrity") or attrs["integrity"] != self.scripts.get(src.split("?")[0]):
                    self.problem("脚本文件与完整性校验值不匹配，请重新生成页面")
        if tag == "link" and attrs.get("rel") == "stylesheet":
            href = attrs.get("href") or ""
            if not href.startswith("https://fonts.googleapis.com/") and not local(href):
                self.problem("样式表来源未获许可")
        for key in ("src", "poster"):
            if key in attrs and not local(attrs[key] or ""):
                self.problem(f"{key} 必须使用站内路径")
        for candidate in (attrs.get("srcset") or "").split(","):
            if candidate.strip() and not local(candidate.strip().split()[0]):
                self.problem("响应式图片必须使用站内路径")
        if tag == "a":
            href = attrs.get("href") or ""
            rel = (attrs.get("rel") or "").split()
            if not local(href) and not href.startswith(("#", "tel:", "mailto:", "https://", "http://")):
                self.problem("链接类型未获许可")
            if attrs.get("target") == "_blank" and "noopener" not in rel:
                self.problem("新窗口链接缺少 noopener")
            if urlsplit(href).scheme in {"http", "https"} and "noreferrer" not in rel:
                self.problem("外部链接缺少 noreferrer")


def local(path):
    return path.startswith("/") and not path.startswith("//") and "\\" not in path


def check_public(root, report):
    root = Path(root)
    ignored = {line.strip() for line in (root / ".assetsignore").read_text(encoding="utf-8").splitlines()
               if line.strip() and not line.startswith("#")}
    required = {".env*", ".dev.vars*", ".git/", "*.pem", "*.key", "*.bak", "*.sql", "/assets/app.js"}
    if not required <= ignored:
        report("请补齐 .assetsignore 中的私有文件排除规则")
    for item in root.rglob("*"):
        if item.is_symlink() or any(fnmatchcase(item.name.lower(), rule.rstrip("/"))
                                   for rule in ignored if not rule.startswith("/")):
            report(f"{item} 不应放入公开目录")

    scripts = {}
    for path in (root / "assets").glob("*.js"):
        src = "/assets/" + path.name
        if src not in ignored:
            digest = hashlib.sha384(path.read_bytes()).digest()
            scripts[src] = "sha384-" + base64.b64encode(digest).decode("ascii")
    for path in root.rglob("*.html"):
        parser = PagePolicy(path, scripts, report)
        parser.feed(path.read_text(encoding="utf-8"))
        parser.close()
