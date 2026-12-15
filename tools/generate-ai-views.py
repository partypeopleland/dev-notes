"""Generate the public AI reading views from the published HTML. Uses Python 3 only."""

import argparse
from ast import literal_eval
from dataclasses import dataclass, field
from hashlib import sha256
from html import escape
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import urljoin


SITE = "https://dev.missart.net"
AUTHORS = "art + aris"
INTRO = "art 的技術筆記，記錄實際用過的工具和做法，由 art 與 AI 共同創作。"
VOID = set("area base br col embed hr img input link meta param source track wbr".split())
INLINE = set("a b br code em i img kbd mark s small span strong sub sup time".split())
HEADINGS = {f"h{level}" for level in range(1, 7)}
CONTROLS = {"diagram-controls", "panorama-hint", "room-tabs", "scen-btns"}
SKIP = {"button", "dialog", "form", "nav", "script", "style", "template"}


@dataclass
class Node:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)
    svg_source: str = ""

    def find(self, tag=None):
        for item in self.children:
            if isinstance(item, Node):
                if tag is None or item.tag == tag:
                    yield item
                yield from item.find(tag)

    def first(self, tag):
        return next(self.find(tag), None)

    def text(self):
        return "".join(item.text() if isinstance(item, Node) else item for item in self.children)

    def classes(self):
        return self.attrs.get("class", "").split()


def element(tag, *children, **attrs):
    return Node(tag, attrs, list(children))


class Document(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.source = source
        self.offsets = [0]
        for match in re.finditer("\n", source):
            self.offsets.append(match.end())
        self.svg_start = None
        self.root = element("document")
        self.stack = [self.root]
        self.feed(source)
        self.close()

    def source_offset(self):
        line, column = self.getpos()
        return self.offsets[line - 1] + column

    def handle_starttag(self, tag, attrs):
        node = Node(tag, dict(attrs))
        self.stack[-1].children.append(node)
        if tag == "svg":
            self.svg_start = self.source_offset()
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            node = self.stack[index]
            if node.tag == tag:
                if tag == "svg":
                    end = self.source.index(">", self.source_offset()) + 1
                    node.svg_source = self.source[self.svg_start:end]
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def compact(text):
    return " ".join(text.split())


def markdown_text(text):
    return re.sub(r"([\\`*\[\]<>])", r"\\\1", text)


def code_span(text):
    fence = "`" * (1 + max(map(len, re.findall(r"`+", text)), default=0))
    if text.startswith(("`", " ")) or text.endswith(("`", " ")):
        text = f" {text} "
    return f"{fence}{text}{fence}"


def md_inline(node):
    if isinstance(node, str):
        return markdown_text(re.sub(r"\s+", " ", node))
    text = "".join(map(md_inline, node.children))
    if node.tag == "a" and node.attrs.get("href"):
        return f"[{text}](<{node.attrs['href']}>)"
    if node.tag == "img":
        return f"![{markdown_text(node.attrs.get('alt', ''))}](<{node.attrs['src']}>)"
    if node.tag == "code":
        return code_span(compact(node.text()))
    if node.tag in {"b", "strong"} and text.strip():
        return f"**{text.strip()}**"
    if node.tag in {"em", "i"} and text.strip():
        return f"*{text.strip()}*"
    return "<br>" if node.tag == "br" else text


def md_table(node):
    rows = []
    for row in node.find("tr"):
        cells = [md_flow(cell.children, " <br> ").replace("|", r"\|")
                 for cell in row.children if isinstance(cell, Node) and cell.tag in {"td", "th"}]
        rows.append(cells)
    if not rows:
        return ""
    return "\n".join("| " + " | ".join(row) + " |"
                     for row in [rows[0], ["---"] * len(rows[0]), *rows[1:]])


def md_block(node):
    if node.tag == "svg":
        return ""
    if node.tag == "pre":
        code = node.text().strip("\n")
        fence = "`" * max(3, 1 + max(map(len, re.findall(r"`+", code)), default=0))
        return f"{fence}\n{code}\n{fence}"
    if node.tag in HEADINGS:
        return "#" * int(node.tag[1]) + " " + md_flow(node.children)
    if node.tag == "table":
        return md_table(node)
    if node.tag in {"ol", "ul"}:
        items = []
        start = int(node.attrs.get("start", 1))
        for item in node.children:
            if not isinstance(item, Node) or item.tag != "li":
                continue
            prefix = f"{start + len(items)}. " if node.tag == "ol" else "- "
            text = md_flow(item.children).splitlines()
            if text:
                items.append(prefix + text[0] + "".join("\n" + " " * len(prefix) + line for line in text[1:]))
        return "\n".join(items)
    if node.tag == "blockquote":
        return "\n".join(f"> {line}".rstrip() for line in md_flow(node.children).splitlines())
    if node.tag == "hr":
        return "---"
    return md_flow(node.children)


def md_flow(children, separator="\n\n"):
    blocks, inline = [], []
    for item in children:
        if isinstance(item, str) or item.tag in INLINE:
            inline.append(md_inline(item))
            continue
        blocks.append("".join(inline).strip())
        inline.clear()
        blocks.append(md_block(item))
    blocks.append("".join(inline).strip())
    return separator.join(part for part in blocks if part)


def html_node(node):
    if isinstance(node, str):
        return escape(node, quote=False)
    if node.svg_source:
        return node.svg_source
    attrs = "".join(f" {key}" if value is None else f' {key}="{escape(str(value), quote=True)}"'
                    for key, value in node.attrs.items())
    opening = f"<{node.tag}{attrs}>"
    if node.tag in VOID:
        return opening
    return opening + "".join(map(html_node, node.children)) + f"</{node.tag}>"


JS_STRING = r"'(?:\\.|[^'\\])*'|\x22(?:\\.|[^\x22\\])*\x22"


def scenario_content(path, source_url):
    # Read the data literals used by Room's interactive map without running its script.
    script = path.with_name("article.js").read_text(encoding="utf-8")
    nodes = re.search(r"var MAP_NODES=\{(.*?)\n\};", script, re.S)[1]
    edges = re.search(r"var MAP_EDGES=\[(.*?)\n\];", script, re.S)[1]
    annotations = re.search(r"var MAP_ANNOS=\[(.*?)\n\];", script, re.S)[1]
    scenarios = re.search(r"var SCEN=\{(.*?)\n\};", script, re.S)[1]

    def labels(source, keys):
        fields = "|".join(keys)
        return re.findall(rf"\b(?:{fields}):({JS_STRING})", source)

    node_items = []
    for line in nodes.strip().splitlines():
        title, subtitle, kind = map(literal_eval, labels(line, ("t", "s", "tag")))
        node_items.append(element("li", f"{title} · {subtitle} · {kind}"))
    edge_fields = list(map(literal_eval, labels(edges, ("type", "name"))))
    edge_items = [element("li", f"{kind} · {name}") for kind, name in zip(edge_fields[::2], edge_fields[1::2])]
    edge_items.extend(element("li", literal_eval(label)) for label in labels(annotations, ("text",)))

    content = [element("p", element("a", "互動式 SVG 全貌圖", href=source_url + "#scenario-view")),
               element("p", "圖中節點"), element("ul", *node_items),
               element("p", "圖中連線與註記"), element("ul", *edge_items)]
    for scenario in re.split(r"\n\s*\w+:\{nodes:", scenarios.strip()):
        arrow = literal_eval(labels(scenario, ("arrow",))[0])
        title = literal_eval(labels(scenario, ("title",))[0])
        body = literal_eval(labels(scenario, ("body",))[0])
        step_data = re.search(r"\bsteps:\[(.*?)\btitle:", scenario, re.S)[1]
        steps = re.findall(rf"\[({JS_STRING}),\s*({JS_STRING})\]", step_data)
        content.extend([element("h4", title), element("p", arrow),
                        element("ol", *(element("li", element("strong", literal_eval(step)), " ",
                                                literal_eval(detail)) for step, detail in steps)),
                        element("p", body)])
    return content


class Article:
    def __init__(self, path, source, document):
        self.path = path
        self.source = source
        self.slug = path.parent.name
        self.ai_url = f"{SITE}/ai/{self.slug}/"
        self.md_url = f"{SITE}/{self.slug}.md"
        meta = {node.attrs.get("name") or node.attrs.get("property"): node.attrs.get("content")
                for node in document.find("meta")}
        self.url = next((node.attrs["href"] for node in document.find("link")
                         if node.attrs.get("rel") == "canonical"), f"{SITE}/{self.slug}/")
        self.title = meta.get("og:title") or compact(document.first("h1").text())
        self.summary = meta.get("description") or meta["og:description"]
        self.date = meta.get("article:published_time") or document.first("time").attrs["datetime"]
        header = document.first("header")
        self.lede = next((node for node in header.find("p") if "lede" in node.classes()), None)
        self.tags = [node.attrs["content"] for node in document.find("meta")
                     if node.attrs.get("property") == "article:tag"]
        if not self.tags:
            self.tags = [compact(node.text()) for node in header.find() if "tag" in node.classes()]
        self.styles = [urljoin(self.url, node.attrs["href"]) for node in document.find("link")
                       if node.attrs.get("rel") == "stylesheet"
                       and urljoin(self.url, node.attrs["href"]).partition("?")[0] != SITE + "/assets/theme.css"]
        audio = next((node for node in document.find("section") if "article-audio" in node.classes()), None)
        self.audio_links = [element("a", link.text(), href=urljoin(self.url, link.attrs["href"]))
                            for link in audio.find("a")] if audio else []
        self.audio_markdown = " · ".join(map(md_inline, self.audio_links))
        main = document.first("main")
        self.tabs = {}
        self.tool_summaries = {}
        for button in main.find("button"):
            target = button.attrs.get("aria-controls")
            if button.attrs.get("data-tab"):
                target = "tab-" + button.attrs["data-tab"]
            if target and target.startswith(("panel-", "tab-")):
                self.tabs[target] = compact(button.text())
            if target and "tool-card" in button.classes():
                self.tool_summaries[target] = [element("p", *item.children) for item in button.find("span")]
        self.svg_count = 0
        self.body = self.expand(main, 0)

    def expand(self, node, heading_shift):
        classes = set(node.classes())
        if node.tag in SKIP or classes & CONTROLS:
            return []
        if node.tag == "svg":
            return self.diagram(node)
        attrs = {key: value for key, value in node.attrs.items()
                 if key not in {"hidden", "aria-hidden", "aria-live", "role"}
                 and not key.startswith("data-")}
        for attr in ("src", "href"):
            if attrs.get(attr):
                attrs[attr] = urljoin(self.url, attrs[attr])
        if classes & {"room-panel", "tab-panel"}:
            other_classes = classes - {"room-panel", "tab-panel", "active"}
            attrs.pop("class", None)
            if other_classes:
                attrs["class"] = " ".join(sorted(other_classes))
        if node.tag == "table":
            attrs.pop("class", None)
        tab = self.tabs.get(attrs.get("id"))
        children = [element("h2", tab)] if tab else []
        children.extend(self.tool_summaries.get(attrs.get("id"), []))
        for item in node.children:
            if isinstance(item, Node):
                children.extend(self.expand(item, heading_shift + bool(tab)))
            else:
                children.append(item)
        if attrs.get("id") == "scenario-view" and any(
                child.attrs.get("id") == "mapDesktop" for child in node.find("div")):
            children.extend(scenario_content(self.path, self.url))
        tag = node.tag
        if tag in HEADINGS:
            if not compact(node.text()):
                return []
            tag = f"h{min(6, int(tag[1]) + heading_shift)}"
        return [Node(tag, attrs, children)]

    def diagram(self, node):
        if "map-mobile" in node.classes():
            return []
        self.svg_count += 1
        anchor = f"diagram-{self.svg_count}"
        title = node.first("title")
        description = node.first("desc")
        caption = compact(title.text()) if title else node.attrs.get("aria-label", "")
        if description:
            caption = f"{caption}。{compact(description.text())}"
        labels = list(dict.fromkeys(compact(label.text()) for label in node.find("text")
                                    if compact(label.text())))
        node.svg_source = node.svg_source.replace(" map-desktop", "", 1) if "map-desktop" in node.classes() else node.svg_source
        return [element("div", node, id=anchor),
                element("p", element("a", "SVG 圖", href=f"{self.ai_url}#{anchor}"),
                        f" · {caption}" if caption else ""),
                element("ul", *(element("li", label) for label in labels))]

    def markdown(self):
        meta = [f"- 作者：{AUTHORS}", f"- 日期：{self.date}",
                f"- 標籤：{markdown_text('、'.join(self.tags))}",
                f"- 原文：<{self.url}>", f"- AI HTML：<{self.ai_url}>",
                f"- 摘要：{markdown_text(self.summary)}"]
        if self.audio_markdown:
            meta.append(f"- {self.audio_markdown}")
        body = ([self.lede] if self.lede else []) + self.body
        return f"# {markdown_text(self.title)}\n\n" + "\n".join(meta) + "\n\n" + md_flow(body) + "\n"

    def html(self, theme_url, navbar_url="/assets/navbar.css", navbar_js="/assets/navbar.js"):
        details = element("dl", element("dt", "作者"), element("dd", AUTHORS),
                          element("dt", "日期"), element("dd", element("time", self.date, datetime=self.date)),
                          element("dt", "標籤"), element("dd", "、".join(self.tags)),
                          element("dt", "摘要"), element("dd", self.summary),
                          element("dt", "原文"), element("dd", element("a", self.url, href=self.url)))
        if self.audio_links:
            details.children.extend([element("dt", "聽重點"),
                                     *(element("dd", link) for link in self.audio_links)])
        nav = element("nav", element("a", "AI 版索引", href="/ai/"), " · ",
                      element("a", "Markdown", href=self.md_url))
        header = element("header", element("h1", self.title), details,
                         *([self.lede] if self.lede else []))
        return html_page(self.title, html_node(nav) + html_node(header) + html_node(self.body[0]),
                         self.url, self.md_url, self.styles, theme_url=theme_url, navbar_url=navbar_url, navbar_js=navbar_js)


NAVBAR = """<header class="site-header">
  <div class="frame header-inner">
    <a class="brand" href="/"><span class="brand-mark" aria-hidden="true">✦</span>dev.missart.net</a>
    <nav aria-label="主要導覽">
      <a class="blog-link" href="/"><img src="/assets/art-avatar.png" alt="" width="22" height="22">art的辦公桌</a>
      <a href="/#articles">文章</a>
      <a href="/team/">團隊</a>
      <a href="/ai/">AI版</a>
      <button type="button" class="sprite-toggle" title="開關首頁小人" aria-pressed="true">✦小人</button>
    </nav>
  </div>
</header>"""


def html_page(title, body, canonical, alternate, styles=(), *, theme_url, navbar_url="/assets/navbar.css", navbar_js="/assets/navbar.js"):
    body = re.sub(r"(?m)^[ \t]+$", "", body)
    stylesheet_links = "".join(f'<link rel="stylesheet" href="{escape(url)}">\n' for url in styles)
    mime = "text/markdown" if alternate.endswith(".md") else "text/plain"
    return f"""<!doctype html>
<!-- Generated by tools/generate-ai-views.py -->
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} · dev notes AI 版</title>
<link rel="canonical" href="{escape(canonical)}">
<link rel="alternate" type="{mime}" href="{escape(alternate)}">
<link rel="stylesheet" href="{escape(theme_url)}">
<link rel="stylesheet" href="{escape(navbar_url)}">
{stylesheet_links}<style>
body {{ background: var(--bg); color: var(--ink); font: 1rem/1.75 var(--sans); margin: 0; }}
.ai-page {{ max-width: 68rem; margin: auto; padding: 1.5rem clamp(1rem, 4vw, 2.5rem) 4rem; overflow-wrap: anywhere; }}
.ai-page > header {{ padding: 0; }}
.ai-page h2 {{ margin-block: 2rem 1rem; }}
.ai-page a {{ color: var(--accent); }}
.ai-page img, .ai-page svg {{ max-width: 100%; height: auto; }}
.ai-page pre {{ overflow-x: auto; padding: 1rem; background: var(--code-bg); }}
.ai-page table {{ width: 100%; border-collapse: collapse; }}
.ai-page :is(th, td) {{ border: 1px solid var(--line); padding: .35rem .6rem; text-align: start; }}
.ai-page figure {{ margin-inline: 0; }}
.ai-page dt {{ font-weight: bold; }}
.ai-page dd {{ margin: 0 0 .5rem; }}
</style>
</head>
<body>
{NAVBAR}
<div class="ai-page">
{body}
</div>
<script src="{escape(navbar_js)}" defer></script>
</body>
</html>
"""


def human_links(source, ai_path, alternate, mime):
    alternate_tag = f'<link rel="alternate" type="{mime}" href="{alternate}">'
    redirect = (f'<script>if (new URLSearchParams(location.search).get("view") === "ai") '
                f'location.replace("{ai_path}" + location.hash);</script>')
    head = f"{alternate_tag}\n{redirect}\n"
    if head not in source:
        source = source.replace("</head>", head + "</head>", 1)
    return source  # unified navbar already carries the AI版 link


def write(root, relative_path, text):
    path = root / relative_path
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_text(encoding="utf-8") != text:
        path.write_text(text, encoding="utf-8")


def main(root):
    theme_version = sha256((root / "assets/theme.css").read_bytes()).hexdigest()[:12]
    theme_url = f"/assets/theme.css?v={theme_version}"
    navbar_version = sha256((root / "assets/navbar.css").read_bytes() + (root / "assets/navbar.js").read_bytes()).hexdigest()[:12]
    navbar_url = f"/assets/navbar.css?v={navbar_version}"
    navbar_js = f"/assets/navbar.js?v={navbar_version}"
    articles = []
    for path in sorted(root.glob("*/index.html")):
        if path.parent.name in {"ai", "team"}:
            continue
        source = path.read_text(encoding="utf-8")
        document = Document(source).root
        if any(node.attrs.get("property") == "og:type" and node.attrs.get("content") == "article"
               for node in document.find("meta")):
            articles.append(Article(path, source, document))
    articles.sort(key=lambda article: article.date, reverse=True)

    team = root / "team"
    team_pages = []
    for path in [team / "index.html", *sorted(team.glob("*/index.html"))]:
        if not path.is_file():
            continue
        page = Document(path.read_text(encoding="utf-8")).root
        meta = {node.attrs.get("property"): node.attrs.get("content") for node in page.find("meta")}
        team_pages.append((meta["og:title"], meta["og:url"], meta["og:description"]))

    index_items = [element("li", element("a", article.title, href=article.ai_url), " · ",
                           element("a", "Markdown", href=article.md_url),
                           *(item for link in article.audio_links for item in (" · ", link)),
                           element("p", article.summary))
                   for article in articles]
    index = element("main", element("h1", "dev notes AI 版"), element("p", INTRO),
                    element("p", element("a", "原站首頁", href="/"), " · ",
                            element("a", "llms.txt", href="/llms.txt")), element("ul", *index_items))
    entries = [f"- [{markdown_text(article.title)}]({article.md_url})"
               f"（[AI HTML]({article.ai_url})）"
               f"{' · ' + article.audio_markdown if article.audio_markdown else ''}"
               f" — {article.summary}" for article in articles]
    llms = (f"# Art 的 dev notes\n\n> {INTRO}\n\n"
            "在首頁或文章網址加上 `?view=ai`，瀏覽器會開啟對應 AI 版。"
            "`/<slug>.md` 提供純 Markdown，`/ai/<slug>/` 提供所有頁籤一次展開的 HTML。"
            f"[AI 版索引]({SITE}/ai/)列出所有文章。\n\n## 文章\n\n" + "\n".join(entries) + "\n")

    if team_pages:
        index.children.extend([
            element("h2", "團隊"),
            element("ul", *(element("li", element("a", title, href=url), element("p", summary))
                            for title, url, summary in team_pages)),
        ])
        llms += "\n## 團隊\n\n" + "".join(
            f"- [{markdown_text(title)}]({url}) — {summary}\n" for title, url, summary in team_pages
        )

    outputs = {"ai/index.html": html_page("文章索引", html_node(index), f"{SITE}/ai/", f"{SITE}/llms.txt",
                                          theme_url=theme_url, navbar_url=navbar_url, navbar_js=navbar_js),
               "llms.txt": llms,
               "index.html": human_links((root / "index.html").read_text(encoding="utf-8"),
                                         "/ai/", f"{SITE}/llms.txt", "text/plain")}
    for article in articles:
        ai_path = f"/ai/{article.slug}/"
        outputs.update({f"{article.slug}.md": article.markdown(),
                        f"ai/{article.slug}/index.html": article.html(theme_url, navbar_url, navbar_js),
                        f"{article.slug}/index.html": human_links(article.source, ai_path,
                                                                  article.md_url, "text/markdown")})
    for path, content in outputs.items():
        write(root, path, content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, help="Built site directory")
    main(parser.parse_args().site)
