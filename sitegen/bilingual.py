"""Render independent editions. The catalog supplies shared template labels."""
from html import escape, unescape
from html.parser import HTMLParser
from pathlib import Path
import json
import re

CATALOG = Path(__file__).with_name("en.json")
HANGUL = re.compile(r"[가-힣ㄱ-ㅎㅏ-ㅣ]")
ATTR = re.compile(r'(\s)([a-zA-Z:-]+)="([^"]*)"')


class EnglishPage(HTMLParser):
    """Keep HTML, SVG, data attributes and relative document links intact."""
    def __init__(self, slug, catalog, used, missing):
        super().__init__()
        self.parts = []
        self.slug, self.catalog, self.used, self.missing = slug, catalog, used, missing
        self.events = False

    def translate(self, value):
        key = value.strip()
        if not key:
            return value
        if self.catalog.get(key, "").strip() and not HANGUL.search(self.catalog[key]):
            self.used.add(key)
            return value.replace(key, self.catalog[key], 1)
        # Names and titles here are already English. Format labels for any new entry.
        formats = [
            (r"(.+) \| 세종대학교 AIV", r"\1 | AIV at Sejong University"),
            (r"(.+) 사진 (\d+)", r"\1 · Photo \2"),
            (r"(.+) 사진 (\d+)장", r"\1 \2 photos"),
            (r"관련 프로젝트: (.+)", r"Related project: \1"),
            (r"(.+) 주행 영상", r"\1 driving footage"),
            (r"(.+) 영상", r"\1 video"),
            (r"(.+) 교수", r"Professor \1"),
            (r"(.+) 발표 자료 (\d+)쪽", r"\1 · Slide \2"),
            (r"(.+) 포스터", r"\1 poster"),
            (r"사진 (\d+)장 보기", r"View \1 photos"),
            (r"(\d+)번째 사진 보기", r"Show photo \1"),
            (r"(\d+)쪽", r"\1 slides"),
            (r"(\d+)분", r"\1 min"),
        ]
        for pattern, label in formats:
            match = re.fullmatch(pattern, key)
            if match:
                return value.replace(key, match.expand(label), 1)
        period = re.fullmatch(r"(.* · )(20\d\d)\.(0[1-9]|1[0-2]) ~ (20\d\d)\.(0[1-9]|1[0-2])", key)
        if period:
            prefix, y1, m1, y2, m2 = period.groups()
            month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
            return value.replace(key, f"{prefix or ''}{month[int(m1)-1]} {y1} – {month[int(m2)-1]} {y2}", 1)
        if key == "~":
            return value.replace("~", "–")
        if re.fullmatch(r"(?:20\d{2}\.)?\d{2}\.\d{2}", key):
            numbers = key.split(".")
            month, day = map(int, numbers[-2:])
            if 1 <= month <= 12 and 1 <= day <= 31:
                label = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()[month - 1]
                year = ", " + numbers[0] if len(numbers) == 3 else ""
                return value.replace(key, f"{label} {day}{year}")
        if re.fullmatch(r"20\d\d\.\d\d ~ 20\d\d\.\d\d", key):
            return value.replace(" ~ ", " – ")
        if HANGUL.search(key):
            self.missing.setdefault(self.slug, set()).add(key)
        return value

    def attribute(self, match):
        space, key, raw = match.groups()
        value = unescape(raw)
        if key in ("alt", "title", "aria-label", "content", "placeholder"):
            if value == "ko_KR":
                value = "en_US"
            elif value.endswith("/og-image.jpg"):
                value = value[:-len("og-image.jpg")] + "en/og-image.jpg"
            else:
                value = self.translate(value)
        elif key == "lang" and value == "ko":
            value = "en"
        elif key in ("href", "poster", "src", "srcset"):
            value = re.sub(r'(^|,\s*)(?=(?:assets|media|admin)/)', r'\1../', value)
        else:
            return match[0]
        return f'{space}{key}="{escape(value, quote=True)}"'

    def handle_starttag(self, tag, attrs):
        self.events = tag == "script" and dict(attrs).get("id") == "events"
        self.parts.append(ATTR.sub(self.attribute, self.get_starttag_text()))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        self.events = False
        self.parts.append(f"</{tag}>")

    def handle_decl(self, decl):
        self.parts.append(f"<!{decl}>")

    def handle_data(self, value):
        if self.events:
            events = json.loads(value)
            for event in events:
                event["title"] = self.translate(event["title"])
            self.parts.append(json.dumps(events, ensure_ascii=False).replace("<", r"\u003c"))
        else:
            self.parts.append(escape(self.translate(value), quote=False))


def decorate(page, slug, lang, base, router, counterpart):
    en = lang == "en"
    if en:
        # The Korean homepage pairs English terms with Korean glosses.
        page = re.sub(r'(<strong>([^<]+)</strong>)<span class="part-ko">\2</span>', r'\1', page)
    folder = "../" if en else ""
    filename = slug + ".html"
    path = "" if slug == "index" else filename
    root = base.rstrip("/") + "/" if base else folder
    ko_url, en_url = root + path, root + "en/" + path
    if not base:
        ko_url = folder + filename
        en_url = ("" if en else "en/") + filename
    canonical = en_url if en else ko_url
    page = re.sub(r'  <link rel="canonical"[^>]*>\n?', '', page)
    page = re.sub(r'  <meta property="og:url"[^>]*>\n?', '', page)
    tags = [f'<link rel="canonical" href="{escape(canonical)}">',
            f'<meta property="og:url" content="{escape(canonical)}">',
            f'<meta property="og:locale:alternate" content="{"ko_KR" if en else "en_US"}">']
    paired = counterpart == slug
    for code, url in (("ko", ko_url), ("en", en_url), ("x-default", ko_url)) if paired else ():
        tags.append(f'<link rel="alternate" hreflang="{code}" href="{escape(url)}">')
    page = page.replace("</head>", "  " + "\n  ".join(tags) + "\n</head>")
    labels = ("Language" if en else "언어 선택")
    links = []
    for code, url, text in (("ko", folder + filename, "한국어"),
                            ("en", ("" if en else "en/") + filename, "English")):
        fallback = code != lang and not paired
        if fallback:
            url = ("../" if en else "en/") + counterpart + ".html"
        current = ' aria-current="page"' if lang == code else ""
        content = text if code == "ko" else '<span class="lang-full">English</span><span class="lang-short">EN</span>'
        hint = (' data-fallback="list" title="한국어 목록으로 이동"' if en else ' data-fallback="list" title="영문 목록으로 이동"') if fallback else ''
        links.append(f'<a lang="{code}" hreflang="{code}" href="{url}" data-lang="{code}" aria-label="{text}"{current}{hint}>{content}</a>')
    switch = f'<nav class="languages" aria-label="{labels}">' + '<span class="language-rule" aria-hidden="true"></span>'.join(links) + '</nav>'
    page = page.replace('<div class="header-tools">', '<div class="header-tools">' + switch, 1)
    if not en and paired:
        # Run before styles and body, respecting the existing self-only CSP.
        script = f'<script src="{escape(router)}" data-english="en/{filename}"></script>'
        page = page.replace('<meta name="viewport"', script + '\n  <meta name="viewport"', 1)
    return page


def counterpart(slug, other):
    if slug in other:
        return slug
    for prefix, listing in (("project-", "projects"), ("seminar-", "seminars"),
                            ("activity-", "activity"), ("news-", "news"),
                            ("recruit-", "recruit-history"), ("generation-", "generations")):
        if slug.startswith(prefix):
            return listing if listing in other else "index"
    return "library" if "library" in other else "index"


def bilingual(pages, base, router="assets/language.js", *, english):
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    # Preserve previously reviewed, slide-specific descriptions after changing the source title to English.
    for key, label in list(catalog.items()):
        match = re.fullmatch(r"(.+)( 발표 자료 \d+쪽| 포스터)", key)
        if match and match[1] in catalog:
            catalog[catalog[match[1]] + match[2]] = label
    used, missing = set(), {}
    result = {slug: decorate(source, slug, "ko", base, router, counterpart(slug, english))
              for slug, source in pages.items()}
    for slug, source in english.items():
        parser = EnglishPage(slug, catalog, used, missing)
        parser.feed(source)
        parser.close()
        result["en/" + slug] = decorate("".join(parser.parts), slug, "en", base, router, counterpart(slug, pages))
    if missing:
        print("English labels to review:", ", ".join(sorted(missing)))
    return result
