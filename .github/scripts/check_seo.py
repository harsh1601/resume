"""Check the static site or, with --live, the deployed GitHub Pages site."""

import argparse
from datetime import date, datetime
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import urlopen
from xml.etree import ElementTree as XML

ROOT = Path(__file__).resolve().parents[2]
SITE = "https://agrharsh.com"
ATOM = "{http://www.w3.org/2005/Atom}"
SITEMAP = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
VOID = set("area base br col embed hr img input link meta param source track wbr".split())


def require(condition, message):
    if not condition:
        raise ValueError(message)


class Page(HTMLParser):
    def __init__(self, source, path):
        super().__init__()
        self.path = path
        self.stack, self.title, self.schemas, self.links = [], [], [], []
        self.meta, self.rels, self.ids = {}, {}, set()
        self.lang, self.h1, self.json_text = None, 0, None
        self.feed(source)
        self.close()
        require(not self.stack, f"{path}: unclosed tags: {self.stack}")

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag not in VOID:
            self.stack.append(tag)
        if tag == "html":
            self.lang = attrs.get("lang")
        if tag == "h1":
            self.h1 += 1
        if attrs.get("id"):
            require(attrs["id"] not in self.ids, f"{self.path}: duplicate ID {attrs['id']}")
            self.ids.add(attrs["id"])
        if tag == "meta":
            self.meta[attrs.get("name") or attrs.get("property")] = attrs.get("content", "")
        if tag == "link":
            self.rels[(attrs.get("rel"), attrs.get("type"))] = attrs.get("href")
        if tag in {"a", "link", "script", "img", "iframe"}:
            self.links.extend(attrs[key] for key in ("href", "src") if attrs.get(key))
        if tag == "img":
            require(all(key in attrs for key in ("alt", "width", "height")),
                    f"{self.path}: missing image attributes for {attrs.get('src')}")
        if tag == "script" and attrs.get("type") == "application/ld+json":
            self.json_text = []

    def handle_startendtag(self, tag, attributes):
        self.handle_starttag(tag, attributes)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        require(self.stack and self.stack[-1] == tag, f"{self.path}: unexpected </{tag}>")
        self.stack.pop()
        if tag == "script" and self.json_text is not None:
            data = json.loads("".join(self.json_text))
            self.schemas.extend(data.get("@graph", [data]))
            self.json_text = None

    def handle_data(self, data):
        if self.json_text is not None:
            self.json_text.append(data)
        elif self.stack and self.stack[-1] == "title":
            self.title.append(data)


def local_path(path):
    target = ROOT / unquote(path.lstrip("/"))
    return target / "index.html" if path.endswith("/") or target.is_dir() else target


def read(path, live, status=200):
    if not live:
        return local_path(path).read_text(encoding="utf-8")
    try:
        response = urlopen(SITE + path, timeout=20)
    except HTTPError as error:
        response = error
    with response:
        require(response.status == status, f"{path}: HTTP {response.status}; expected {status}")
        return response.read().decode("utf-8")


def check(live):
    sitemap = XML.fromstring(read("/sitemap.xml", live))
    items = {node.findtext(SITEMAP + "loc"): node.findtext(SITEMAP + "lastmod")
             for node in sitemap.findall(SITEMAP + "url")}
    require(len(items) == len(sitemap) and {SITE + path for path in ("/", "/resume/", "/blog/")} <= items.keys(),
            "Sitemap is missing core URLs or contains duplicates")
    require(f"Sitemap: {SITE}/sitemap.xml" in read("/robots.txt", live).splitlines(), "Missing sitemap directive")

    pages, titles, descriptions, articles = {}, set(), set(), {}
    for url, modified in items.items():
        require(url.startswith(SITE + "/") and not urlsplit(url).fragment, f"Unexpected sitemap URL: {url}")
        path = urlsplit(url).path
        date.fromisoformat(modified)
        page = Page(read(path, live), path)
        pages[url] = page
        title, description = "".join(page.title).strip(), page.meta.get("description", "")
        require(page.lang == "en-IN" and page.h1 == 1 and page.meta.get("viewport"),
                f"{path}: missing language, heading or viewport")
        require(0 < len(title) <= 60 and title not in titles, f"{path}: title length or duplication: {title}")
        require(0 < len(description) <= 160 and description not in descriptions, f"{path}: bad description")
        require("noindex" not in page.meta.get("robots", "") and "keywords" not in page.meta,
                f"{path}: unexpected robots directive or meta keywords")
        require(page.rels.get(("canonical", None)) == url, f"{path}: canonical mismatch")
        require(page.rels.get(("alternate", "application/atom+xml")) == "/feed.xml", f"{path}: missing feed link")
        require(any(node.get("dateModified") == modified for node in page.schemas), f"{path}: sitemap date mismatch")
        require(path == "/" or any(node.get("@type") == "BreadcrumbList" for node in page.schemas),
                f"{path}: missing breadcrumbs")
        if path == "/":
            require(title == "Harsh Agarwal | Vice President \u2013 Technology, GSTN"
                    and "Digital Public Infrastructure" in description[:100], "Unexpected homepage identity")
        for node in page.schemas:
            if node.get("@type") == "BlogPosting" and node.get("url") == url:
                articles[url] = node
        titles.add(title)
        descriptions.add(description)
        print(f"Validated {url}")

    feed = XML.fromstring(read("/feed.xml", live))
    require(feed.tag == ATOM + "feed" and feed.findtext(ATOM + "author/" + ATOM + "name"), "Invalid Atom root")
    updated = datetime.fromisoformat(feed.findtext(ATOM + "updated"))
    urls = set()
    for entry in feed.findall(ATOM + "entry"):
        url = entry.find(ATOM + "link").get("href")
        require(url in articles and url not in urls and entry.findtext(ATOM + "id") == url, f"Bad Atom ID: {url}")
        article = articles[url]
        require(entry.findtext(ATOM + "title") == article["headline"] and entry.findtext(ATOM + "summary"),
                f"{url}: bad Atom title or summary")
        first = datetime.fromisoformat(entry.findtext(ATOM + "published"))
        last = datetime.fromisoformat(entry.findtext(ATOM + "updated"))
        require(first.date().isoformat() == article["datePublished"]
                and last.date().isoformat() == article["dateModified"] and first <= last <= updated,
                f"{url}: invalid Atom dates")
        urls.add(url)
    require(urls == articles.keys() and len(urls) >= 2, "Feed and sitemap article lists differ")

    missing = "/seo-missing/nested/example/" if live else "/404.html"
    error = Page(read(missing, live, 404 if live else 200), missing)
    require("noindex" in error.meta.get("robots", "") and "Page Not Found" in "".join(error.title)
            and {"/", "/blog/", "/resume/"} <= set(error.links), "Missing branded 404 or recovery links")
    template_path = "/blog/articles/template.html"
    template = Page(read(template_path, live), template_path)
    require("noindex" in template.meta.get("robots", "") and SITE + template_path not in items,
            "Article template must be noindex and excluded from the sitemap")

    if not live:
        pages[SITE + missing] = error
        for url, page in pages.items():
            for link in page.links:
                address = urlsplit(urljoin(url, link))
                if address.scheme not in {"http", "https"} or address.netloc != urlsplit(SITE).netloc:
                    continue
                require(local_path(address.path).is_file(), f"{url}: broken internal link {link}")
                target = pages.get(SITE + address.path)
                if target and address.fragment:
                    require(unquote(address.fragment) in target.ids, f"{url}: missing anchor {link}")
    print(f"Validated sitemap, Atom feed ({len(urls)} essays), robots.txt, 404 and template.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="check the public site instead of the worktree")
    check(parser.parse_args().live)
