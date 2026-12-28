"""Regression checks for the site build. Run with python -X utf8 -m unittest -v."""
import copy
import json
import re
import unittest
import xml.etree.ElementTree as ET
import tempfile
from unittest.mock import patch
from pathlib import Path

import build
from sitegen import content as cms
from sitegen import markdown
from sitegen.images import Images


class SiteTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        build.IMAGES = Images(build.ROOT)
        cls.data = build.load_site()
        cls.pages = build.site(cls.data)
        cls.html = "".join(cls.pages.values())
        original = build.IMAGES
        try:
            build.IMAGES = Images(build.ROOT, edition="en")
            cls.english = build.site(build.load_site("en"))
        finally:
            build.IMAGES = original

    def test_language_pairs(self):
        base = "https://example.org/aiv-site/"
        pages = build.bilingual(self.pages, base, english=self.english)
        self.assertEqual(len(pages), len(self.pages) + len(self.english))
        for slug in self.pages.keys() & self.english.keys():
            ko, en = pages[slug], pages["en/" + slug]
            path = "" if slug == "index" else slug + ".html"
            with self.subTest(slug=slug):
                for html, lang, prefix in [(ko, "ko", ""), (en, "en", "en/")]:
                    self.assertIn(f'<html lang="{lang}"', html)
                    self.assertIn(f'rel="canonical" href="{base}{prefix}{path}"', html)
                    self.assertIn(f'hreflang="en" href="{base}en/{path}"', html)
                    self.assertIn(f'hreflang="ko" href="{base}{path}"', html)
                self.assertIn(f'href="../{slug}.html" data-lang="ko"', en)
                self.assertIn(f'href="en/{slug}.html" data-lang="en"', ko)
                self.assertNotIn('class="language-prompt"', en)
                self.assertNotIn('class="language-prompt"', ko)
                self.assertNotIn('assets/language.js', en)
                self.assertIn(f'data-english="en/{slug}.html"', ko)
                self.assertLess(ko.index('src="assets/language.js'), ko.index('<body'))
                self.assertIsNone(re.search("[가-힣]", en.replace("한국어", "")))
        self.assertNotIn('class="part-ko"', pages["en/index"])
        for slug in ("index", "about", "contact"):
            self.assertIn("Seoul, South Korea", pages["en/" + slug].split("<main ")[1].split("</main>")[0])

    def test_independent_editions(self):
        original = build.bilingual(self.pages, "", english=self.english)
        ko = dict(self.pages, news=self.pages["news"] + "<p>번역되지 않은 새 소식</p>")
        ko["news-ko-only"] = ko["news"]
        pages = build.bilingual(ko, "", english=self.english)
        self.assertEqual({k:v for k,v in original.items() if k.startswith("en/")},
                         {k:v for k,v in pages.items() if k.startswith("en/")})
        self.assertNotIn("en/news-ko-only", pages)
        self.assertNotIn("data-english=", pages["news-ko-only"])
        self.assertNotIn('rel="alternate"', pages["news-ko-only"])
        self.assertIn('href="en/news.html" data-lang="en"', pages["news-ko-only"])
        en = dict(self.english, news=self.english["news"] + "<p>Independent</p>")
        en["project-en-only"] = en["news"]
        pages = build.bilingual(self.pages, "", english=en)
        self.assertEqual(pages["news"], original["news"])
        self.assertIn("Independent", pages["en/news"])
        self.assertNotIn("project-en-only", pages)
        self.assertIn('href="../projects.html" data-lang="ko"', pages["en/project-en-only"])

    def test_english_media_is_separate(self):
        self.assertIn("../media/en/hero/", build.bilingual(self.pages, "", english=self.english)["en/index"])
        self.assertNotIn("media/en/", self.pages["index"])

    def test_every_menu_entry_has_its_own_page(self):
        for key, _, children in build.NAV:
            self.assertIn(key, self.pages)
            for slug, label in children:
                self.assertIn(slug, self.pages, label)
                if len(children) > 1:
                    self.assertIn('aria-current="page"', self.pages[slug])

    def test_contact_is_a_single_word_top_menu(self):
        top = [label for _, label, _ in build.NAV]
        self.assertIn("문의", top)
        self.assertIn("<h1>문의 및 오시는 길</h1>", self.pages["contact"])
        self.assertIn("<title>문의 및 오시는 길 | 세종대학교 AIV</title>", self.pages["contact"])

    def test_home_hero_rotates_several_photos(self):
        slides = re.findall(r'class="hero-slide[ "]', self.pages["index"])
        self.assertEqual(len(slides), len(self.data["hero"]))
        self.assertGreaterEqual(len(slides), 1)
        self.assertNotIn("is-solid", self.pages["index"].split("</header>")[0].split("<header")[1].split(">")[0])

    def test_single_hero(self):
        page = build.site({**self.data, "hero": self.data["hero"][:1]})["index"]
        self.assertEqual(page.count('class="hero-slide is-active"'), 1)
        self.assertIn('class="wrap hero-controls" hidden', page)
        with self.assertRaises(build.ContentError):
            build.site({**self.data, "hero": []})

    def test_schedule_text_round_trips_and_all_links_checked(self):
        title = "비교 <A> & B"
        event = {"date": "2000-01-01", "title": title, "url": "about.html"}
        page = build.site({**self.data, "events": [event]})["schedule"]
        payload = page.split('id="events">', 1)[1].split('</script>', 1)[0]
        self.assertNotIn("<", payload)
        self.assertEqual(json.loads(payload)[-1]["title"], title)
        self.assertIn("script-src 'self'", page)
        with self.assertRaises(ValueError):
            build.site({**self.data, "events": [{**event, "url": "file:example"}]})

    def test_recruitment_privacy_and_dates(self):
        info = self.data["recruitment"]
        self.assertFalse(info.get("url"))
        with self.assertRaises(build.ContentError):
            build.recruitment_content({**info, "url": "https://example.org/old"}, None)
        with self.assertRaises(build.ContentError):
            build.recruitment_content({**info, "start": "2099-12-30", "end": "2099-12-29"}, None)
        with self.assertRaises(build.ContentError):
            build.recruitment_content({**info, "notice_url": "https://" + "forms.gle" + "/example"}, None)
        valid = build.recruitment_content({**info, "notice_url": "https://example.org/news"}, None)
        self.assertIn("지원 방법 확인하기", valid)
        self.assertNotIn('id="apply"', build.recruitment_content({**info, "notice_url": ""}, None))

    def test_every_post_and_photo_is_published(self):
        for entry in self.data["posts"]:
            self.assertIn(f'{entry["kind"]}-{entry["code"]}', self.pages)
            for photo in entry["photos"]:
                self.assertIn(photo["src"], self.html, entry["code"])
        for name, photos in self.data["highlights"].items():
            for photo in photos:
                self.assertIn(photo["src"], self.html, name)

    def test_private_details_stay_out(self):
        self.assertIsNone(re.search(r"(?<![\w=])01[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)", self.html))
        self.assertNotIn("aiv-4/29", self.html)
        self.assertIsNone(build.FORM_LINK.search(self.html))
        for path in (build.ROOT / "content").rglob("*"):
            if path.suffix in (".md", ".json"):
                self.assertIsNone(build.FORM_LINK.search(path.read_text(encoding="utf-8")), path)

    def test_titles_are_escaped(self):
        data = copy.deepcopy(self.data)
        target = next((item for item in data["posts"] if item["kind"] == "activity"), None)
        if not target:
            self.skipTest("no activity post")
        target["title"] = "새 활동 <기록>"
        pages = build.site(data)
        self.assertIn("새 활동 &lt;기록&gt;", pages["activity"])
        self.assertNotIn("새 활동 <기록>", pages["activity"])

    def test_press_board_has_dates_and_thumbnails(self):
        press = self.pages["press"]
        for item in self.data["articles"]:
            if item["photo"]:
                self.assertIn(item["photo"]["src"], press)
            self.assertIn(item["date"].replace("-", "."), press)

    def test_blog_post_has_byline_and_toc(self):
        for item in self.data["blog"]:
            post = self.pages[item["slug"]]
            self.assertIn('class="byline"', post)
            self.assertIn("<time", post)
            for anchor, _ in item["headings"]:
                self.assertIn(f'href="#{anchor}"', post)

    def test_article_without_thumbnail(self):
        article = {"title": "기사", "date": "2026-01-01", "url": "https://example.org/",
                   "target": "settings/press#articles.0", "photo": None}
        card = build.press_card(article)
        self.assertIn("기사", card)
        self.assertNotIn("card-media", card)

    def test_projects_have_pages_and_home_feature(self):
        if not self.data["projects"]:
            self.assertNotIn('class="feature"', self.pages["index"])
            return
        for project in self.data["projects"]:
            self.assertIn(f'project-{project["slug"]}', self.pages)
        self.assertIn('class="feature"', self.pages["index"])

    def test_post_links_back_to_its_project(self):
        linked = [entry for entry in self.data["posts"] if entry["project"]]
        for entry in linked:
            self.assertIn(f'href="project-{entry["project"]}.html"', self.pages[f'{entry["kind"]}-{entry["code"]}'])


    def test_body_alt_without_visible_caption(self):
        entry = next(iter(cms.entries(build.ROOT, "projects")))
        name = next(entry["dir"].glob("*.webp")).name
        entry = dict(entry, meta={}, body=f"![차량]({name})")
        self.assertIn("<figcaption>차량</figcaption>", build.render_body(entry)[0])
        entry["meta"]["alt_as_caption"] = False
        html = build.render_body(entry)[0]
        self.assertIn('alt="차량"', html)
        self.assertNotIn("<figcaption>", html)
        entry["body"] = f'![차량]({name} "시험 경로")'
        self.assertIn("<figcaption>시험 경로</figcaption>", build.render_body(entry)[0])

    def test_photo_row_shares_keep_one_height(self):
        # shares set by hand crop each photo to the height the row has without them
        entry = next((item for item in cms.entries(build.ROOT, "activity") if len(list(item["dir"].glob("*.webp"))) >= 2), None)
        if not entry:
            self.skipTest("no post with two photos")
        folder = entry["dir"]
        names = sorted(path.name for path in folder.glob("*.webp"))[:2]
        entry = dict(entry, body=f"![]({names[0]}){{width=70%}}\n![]({names[1]}){{width=30%}}")
        html = build.render_body(entry)[0]
        ratios = [float(value) for value in re.findall(r'class="tile crop" style="aspect-ratio: ([\d.]+)"', html)]
        photos = [build.body_photo(entry, name) for name in names]
        total = sum(photo["w"] / photo["h"] for photo in photos)
        self.assertEqual(len(ratios), 2)
        self.assertAlmostEqual(ratios[0] / ratios[1], 70 / 30, places=2)
        self.assertAlmostEqual(ratios[0], 0.7 * total, places=2)

    def test_click_to_edit_targets_exist(self):
        # every data-edit on the site names a field the editor can find
        targets = set(re.findall(r'data-edit="([^"]+)"', self.html))
        self.assertIn("settings/pages#home.hero_title", targets)
        for target in targets:
            file, _, field = target.partition("#")
            path = build.ROOT / "content" / (f"{file}.json" if file.startswith("settings/") else f"{file}/index.md")
            self.assertTrue(path.is_file(), target)
            if file.startswith("settings/") and field:
                value = json.loads(path.read_text(encoding="utf-8"))
                for key in field.split("."):
                    value = value[int(key)] if isinstance(value, list) else value[key]


class MarkdownTest(unittest.TestCase):
    def render(self, text):
        return markdown.render(text, lambda src, alt, caption: f"[img {src}|{alt}|{caption}]")[0]

    def test_html_is_escaped(self):
        html = self.render('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">')
        self.assertNotIn("<script>", html)
        self.assertNotIn("<img", html)

    def test_photo_rows(self):
        layout = lambda src, alt, caption, **extra: f"[{src} {extra.get('width')} {bool(extra.get('row'))}]"
        text = '![a](x.webp "c")\n![b](y.webp){width=40%}\n\n![solo](z.webp){width=60%}\n\n![full](q.webp)'
        html = markdown.render(text, layout)[0]
        # lines without a blank line between them are one row; a lone share of a row is split from what is left
        self.assertIn('<div class="photo-row">[x.webp 60.0 True][y.webp 40.0 True]</div>', html)
        self.assertIn("[z.webp 60.0 False]", html)
        self.assertIn("[q.webp None False]", html)

    def test_only_safe_links(self):
        html = self.render("[a](javascript:alert(1)) [b](https://example.com) [c](activity.html)")
        self.assertNotIn('href="javascript', html)
        self.assertIn('href="https://example.com" target="_blank" rel="noopener"', html)
        self.assertIn('href="activity.html"', html)

    def test_blocks(self):
        html = self.render("## 제목\n\n첫 줄\n둘째 줄\n\n- 하나\n- **둘**\n\n1. 가\n2. 나\n\n> 인용\n\n![설명](a.webp \"캡션\")")
        self.assertIn("<h2>제목</h2>", html)
        self.assertIn("<p>첫 줄<br>둘째 줄</p>", html)
        self.assertIn("<ul><li>하나</li><li><strong>둘</strong></li></ul>", html)
        self.assertIn("<ol><li>가</li><li>나</li></ol>", html)
        self.assertIn("<blockquote><p>인용</p></blockquote>", html)
        self.assertIn("[img a.webp|설명|캡션]", html)

    def test_captioned_figure_from_editor(self):
        html = self.render('<figure><img src="photo.webp" alt="차량"><figcaption>주행 시험</figcaption></figure>')
        self.assertIn("[img photo.webp|차량|주행 시험]", html)

    def test_escaped_markers_stay_text(self):
        self.assertEqual(self.render(r"\- 항목 아님 \*별\*"), "<p>- 항목 아님 *별*</p>")

    def test_live_editor_output(self):
        # the admin editor escapes a lone ~ so "16~17일" is not read as strike-through
        self.assertEqual(self.render(r"5월 16\~17일, 60\~70cm"), "<p>5월 16~17일, 60~70cm</p>")
        self.assertEqual(build.editor_alt("주행 시험|0.50"), "주행 시험")
        self.assertEqual(build.editor_alt("1/2 스케일"), "1/2 스케일")


class SafetyTest(unittest.TestCase):
    def test_images_stay_inside_the_project(self):
        images = Images(build.ROOT)
        for path in ("../secret.jpg", "/etc/passwd", "content/../../x.webp"):
            with self.assertRaises(ValueError):
                images.photo(path)

    @patch.object(build, "EDITOR_ORIGIN", "")
    def test_organization_pages_exclude_editor(self):
        url = "https://sejong-aiv.github.io/"
        with tempfile.TemporaryDirectory() as folder, patch.object(build, "SITE_URL", url):
            out = Path(folder) / "public"
            build.build(out)
            self.assertEqual([p.name for p in (out / "admin").iterdir()], ["index.html"])
            status = (out / "admin/index.html").read_text(encoding="utf-8")
            self.assertNotIn("<script", status)
            self.assertNotIn("<form", status)
            self.assertNotIn("workers.dev", status)
            for path in ("index.html", "en/index.html"):
                html = (out / path).read_text(encoding="utf-8")
                self.assertNotIn('class="admin-link"', html)
                self.assertIn(f'rel="canonical" href="{url}{path.removesuffix("index.html")}"', html)

            self.check_search_metadata(out, url)

    def check_search_metadata(self, out, url):
        verification = build.GOOGLE_VERIFICATION_FILE
        self.assertEqual((out / verification).read_bytes(), ("google-site-verification: " + verification).encode())
        home = (out / "index.html").read_text(encoding="utf-8")
        english = (out / "en/index.html").read_text(encoding="utf-8")
        self.assertIn("<title>세종대학교 자율주행 동아리 AIV</title>", home)
        self.assertIn("<title>AIV | Sejong University Autonomous Driving Club</title>", english)
        self.assertIn('name="description" content="' + build.HOME_DESCRIPTION + '"', home)
        self.assertIn("Sejong University in Seoul, South Korea", english.split("</head>")[0])
        data = re.findall(r'<script type="application/ld\+json">(.*?)</script>', home)
        self.assertEqual(len(data), 1)
        website, club = json.loads(data[0])["@graph"]
        self.assertEqual(website["url"], url)
        self.assertEqual(website["publisher"]["@id"], club["@id"])
        self.assertTrue((out / club["logo"].removeprefix(url)).is_file())
        self.assertIn(build.GITHUB, club["sameAs"])
        sitemap = ET.parse(out / "sitemap.xml")
        locations = [node.text for node in sitemap.findall(".//{*}loc")]
        self.assertCountEqual(locations, [
            url + path.relative_to(out).as_posix().removesuffix("index.html")
            for folder in (out, out / "en") for path in folder.glob("*.html") if path.name != verification
        ])
        self.assertIsNone(sitemap.find(".//{*}lastmod"))

    @patch.object(build, "SITE_URL", "https://sejong-aiv.github.io/")
    @patch.object(build, "EDITOR_ORIGIN", "https://editor.example.org")
    def test_public_login_is_only_a_link_to_the_access_protected_editor(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "public"
            build.build(out)
            login = (out / "admin/index.html").read_text(encoding="utf-8")
            self.assertEqual(sorted(p.name for p in (out / "admin").iterdir()), ["google-g.png", "index.html"])
            self.assertEqual(login.count("<a "), 1)
            self.assertIn('href="https://editor.example.org/admin/"', login)
            self.assertIn("Google로 로그인", login)
            self.assertIn("noindex", login)
            for text in ("<script", "<form", "<input", "GitHub", "로그인 유지"):
                self.assertNotIn(text, login)
            for path, href in (("index.html", "admin/"), ("en/index.html", "../admin/")):
                self.assertIn('class="admin-link" href="' + href + '"', (out / path).read_text(encoding="utf-8"))
            self.check_search_metadata(out, build.SITE_URL)

    def test_admin_page_is_locked_down(self):
        page = (build.ROOT / "admin" / "index.html").read_text(encoding="utf-8")
        self.assertIn('name="robots" content="noindex', page)
        self.assertIn("Content-Security-Policy", page)
        self.assertIn("object-src 'none'", page)

    def test_admin_collections_point_at_real_folders(self):
        config = (build.ROOT / "admin" / "config.yml").read_text(encoding="utf-8")
        for folder in re.findall(r"^\s+folder: (content/\S+)", config, re.M):
            self.assertTrue((build.ROOT / folder).is_dir(), folder)
        for file in re.findall(r"^\s+file: (content/\S+)", config, re.M):
            self.assertTrue((build.ROOT / file).is_file(), file)
            json.loads((build.ROOT / file).read_text(encoding="utf-8"))

    def test_entry_front_matter_is_valid(self):
        for folder in list(cms.POST_FOLDERS) + ["blog", "projects"]:
            for entry in cms.entries(build.ROOT, folder):
                self.assertTrue(entry["meta"]["title"])


if __name__ == "__main__":
    unittest.main()
