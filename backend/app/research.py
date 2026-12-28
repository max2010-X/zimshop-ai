"""Web research for Coral, the ZimShop AI assistant.

Coral searches the web before it answers and shows the sources to the user.
Keyed search APIs are used when a key is set in the server environment:
Tavily, Serper (Google), Brave Search, or Google Programmable Search.
Without a key, Coral uses public SearXNG search, Wikipedia and Bing RSS.
Only the Python standard library is used.
"""
from __future__ import annotations

import html
import ipaddress
import json
import os
import re
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from urllib import error, parse, request

BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0"
WIKI_UA = "ZimShopAI/1.0 (https://zimshopai.co.zw; support@zimshopai.co.zw)"
SEARXNG_BASES = ("https://searxng.world",)
CACHE_TTL = 600
CACHE_MAX = 200
GREETING_RE = re.compile(
    r"^(hi|hello|hey|yo|sup|good (morning|afternoon|evening)|howzit|mhoro|mhoroi|"
    r"thank(s| you)( a lot)?|ok(ay)?|cool|nice)[\s!.,]*$",
    re.I,
)
RULES_RE = re.compile(
    r"\b(deposit|refund|waiting queue|zimshop|how do i lend|how to lend|"
    r"list an item|list my (clothes|item)|rental request|how does renting work)\b",
    re.I,
)
BLOCK_TAG_RE = re.compile(r"<(script|style|noscript|svg|template)[^>]*>.*?</\1>", re.S | re.I)
TAG_RE = re.compile(r"<[^>]+>")
STOP_WORDS = {
    "what", "when", "where", "which", "with", "this", "that", "from", "have", "does", "did",
    "your", "about", "should", "would", "could", "wear", "best", "good", "great", "need", "want",
    "please", "pls", "tell", "make", "give", "find", "show", "into", "some", "more", "most",
    "image", "images", "picture", "pictures", "photo", "photos", "generate", "create", "draw",
    "design", "render", "full", "plan", "plans", "suggest", "recommend", "help", "like", "any",
    "can", "will", "just", "very", "really", "are", "was", "were", "been", "who", "why", "how",
    "the", "and", "for", "but", "not", "all", "also", "hello", "hey", "okay", "thanks",
    "today", "now", "one", "two", "how", "much", "many", "could", "you", "i",
}

_cache: dict[str, tuple[float, list[dict[str, str]]]] = {}


def _fetch(url: str, data: bytes | None = None, headers: dict[str, str] | None = None, timeout: int = 8, limit: int = 500_000) -> tuple[bytes, str]:
    hdrs = {"User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9"}
    if headers:
        hdrs.update(headers)
    http_request = request.Request(url, data=data, headers=hdrs, method="POST" if data else "GET")
    try:
        with request.urlopen(http_request, timeout=timeout) as response:
            raw = response.read(limit + 1)[:limit]
            return raw, response.headers.get("Content-Type", "")
    except (error.HTTPError, error.URLError, OSError, TimeoutError, ValueError):
        return b"", ""


def clean_text(value: str) -> str:
    text = BLOCK_TAG_RE.sub(" ", value or "")
    text = html.unescape(TAG_RE.sub(" ", text))
    return re.sub(r"\s+", " ", text).strip()


def domain_of(url: str) -> str:
    try:
        host = (parse.urlparse(url).hostname or "").lower()
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def _keywords(query: str) -> list[str]:
    return [
        word for word in re.findall(r"[a-z0-9][a-z0-9'-]*", query.casefold())
        if len(word) >= 3 and word not in STOP_WORDS
    ]


def search_query(message: str) -> str:
    """Turn a long chat message into a short, useful web search query."""
    text = " ".join((message or "").split())
    text = re.sub(r"^(hi|hello|hey|please|pls)[,!.:\s]+", "", text, flags=re.I)
    words = _keywords(text)
    if not words:
        return text[:120]
    return " ".join(words[:10])[:140]


def _score(item: dict[str, str], words: list[str]) -> float:
    title = item.get("title", "").casefold()
    snippet = item.get("snippet", "").casefold()
    score = 0.0
    for word in words:
        if word in title:
            score += 2.0
        elif word in snippet:
            score += 1.0
    return score


def _item(title: object, url: object, snippet: object, engine: str = "") -> dict[str, str] | None:
    link = str(url or "").strip()
    if not link.startswith(("http://", "https://")):
        return None
    clean_title = clean_text(str(title or ""))[:160] or domain_of(link)
    return {
        "title": clean_title,
        "url": link[:500],
        "domain": domain_of(link),
        "snippet": clean_text(str(snippet or ""))[:320],
        "engine": engine,
    }


def _tavily(query: str) -> list[dict[str, str]]:
    key = os.getenv("TAVILY_API_KEY", "").strip()
    if not key:
        return []
    body = json.dumps({"api_key": key, "query": query, "max_results": 6, "search_depth": "basic"}).encode()
    raw, _ = _fetch("https://api.tavily.com/search", data=body, headers={"Content-Type": "application/json"}, timeout=12)
    if not raw:
        return []
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return []
    rows = data.get("results", []) if isinstance(data, dict) else []
    return [item for item in (_item(r.get("title"), r.get("url"), r.get("content"), "tavily") for r in rows if isinstance(r, dict)) if item]


def _serper(query: str) -> list[dict[str, str]]:
    key = os.getenv("SERPER_API_KEY", "").strip()
    if not key:
        return []
    body = json.dumps({"q": query, "num": 6, "gl": "zw", "hl": "en"}).encode()
    raw, _ = _fetch(
        "https://google.serper.dev/search",
        data=body,
        headers={"X-API-KEY": key, "Content-Type": "application/json"},
        timeout=12,
    )
    if not raw:
        return []
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return []
    rows = data.get("organic", []) if isinstance(data, dict) else []
    return [item for item in (_item(r.get("title"), r.get("link"), r.get("snippet"), "google") for r in rows if isinstance(r, dict)) if item]


def _brave(query: str) -> list[dict[str, str]]:
    key = os.getenv("BRAVE_SEARCH_API_KEY", "").strip()
    if not key:
        return []
    url = "https://api.search.brave.com/res/v1/web/search?count=6&country=zw&search_lang=en&q=" + parse.quote(query)
    raw, _ = _fetch(url, headers={"X-Subscription-Token": key, "Accept": "application/json"}, timeout=12)
    if not raw:
        return []
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return []
    rows = data.get("web", {}).get("results", []) if isinstance(data, dict) else []
    return [item for item in (_item(r.get("title"), r.get("url"), r.get("description"), "brave") for r in rows if isinstance(r, dict)) if item]


def _google_cse(query: str) -> list[dict[str, str]]:
    key = os.getenv("GOOGLE_CSE_KEY", "").strip()
    cx = os.getenv("GOOGLE_CSE_ID", "").strip()
    if not key or not cx:
        return []
    url = (
        "https://www.googleapis.com/customsearch/v1?num=6&hl=en&key="
        + parse.quote(key)
        + "&cx="
        + parse.quote(cx)
        + "&q="
        + parse.quote(query)
    )
    raw, _ = _fetch(url, headers={"Accept": "application/json"}, timeout=12)
    if not raw:
        return []
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return []
    rows = data.get("items", []) if isinstance(data, dict) else []
    return [item for item in (_item(r.get("title"), r.get("link"), r.get("snippet"), "google") for r in rows if isinstance(r, dict)) if item]


def _searx(query: str) -> list[dict[str, str]]:
    bases: list[str] = []
    env_base = os.getenv("SEARXNG_URL", "").strip().rstrip("/")
    if env_base:
        bases.append(env_base)
    for base in os.getenv("SEARXNG_URLS", "").split(","):
        clean = base.strip().rstrip("/")
        if clean and clean not in bases:
            bases.append(clean)
    for base in SEARXNG_BASES:
        if base not in bases:
            bases.append(base)
    for base in bases:
        url = f"{base}/search?q={parse.quote(query)}&format=json&safesearch=1&language=en"
        raw, _ = _fetch(url, headers={"Accept": "application/json"}, timeout=7)
        if not raw:
            continue
        try:
            data = json.loads(raw.decode("utf-8", "replace"))
        except ValueError:
            continue
        rows = data.get("results", []) if isinstance(data, dict) else []
        words = _keywords(query)
        found: list[dict[str, str]] = []
        for row in rows:
            if not isinstance(row, dict):
                continue
            engine = str(row.get("engine", "web"))
            item = _item(row.get("title"), row.get("url"), row.get("content"), engine)
            if not item:
                continue
            found.append(item)
        if words:
            scored = [(_score(item, words), index, item) for index, item in enumerate(found)]
            strong = [item for score, _index, item in sorted(scored, key=lambda row: (-row[0], row[1])) if score >= 2]
            if len(strong) >= 2:
                found = strong
        outside_wiki = [item for item in found if item["engine"] not in {"wikipedia", "wikidata"}]
        if len(outside_wiki) >= 2:
            return outside_wiki
        if len(found) >= 2:
            return found
    return []


def _wikipedia(query: str) -> list[dict[str, str]]:
    url = "https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=4&format=json&srsearch=" + parse.quote(query)
    raw, _ = _fetch(url, headers={"User-Agent": WIKI_UA, "Accept": "application/json"}, timeout=7)
    if not raw:
        return []
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return []
    rows = data.get("query", {}).get("search", []) if isinstance(data, dict) else []
    words = _keywords(query)
    out: list[dict[str, str]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        title = str(row.get("title") or "")
        if not title:
            continue
        if words and not any(word in title.casefold() for word in words):
            continue
        link = "https://en.wikipedia.org/wiki/" + parse.quote(title.replace(" ", "_"))
        item = _item(title, link, row.get("snippet"), "wikipedia")
        if item:
            out.append(item)
    return out


def _bing_rss(query: str) -> list[dict[str, str]]:
    url = "https://www.bing.com/search?format=rss&count=8&q=" + parse.quote(query)
    raw, _ = _fetch(url, headers={"Accept": "application/rss+xml, application/xml, text/xml"}, timeout=7)
    if not raw:
        return []
    text = raw.decode("utf-8", "replace")
    words = _keywords(query)
    out: list[dict[str, str]] = []
    for block in re.findall(r"<item>(.*?)</item>", text, re.S):
        title = re.search(r"<title>(.*?)</title>", block, re.S)
        link = re.search(r"<link>(.*?)</link>", block, re.S)
        desc = re.search(r"<description>(.*?)</description>", block, re.S)
        title_text = clean_text(html.unescape(title.group(1))) if title else ""
        snippet = clean_text(html.unescape(desc.group(1))) if desc else ""
        item = _item(title_text, link.group(1) if link else "", snippet, "bing")
        if item and (not words or _score(item, words) >= 2):
            out.append(item)
    return out


def search_provider_name() -> str:
    if os.getenv("TAVILY_API_KEY", "").strip():
        return "Tavily web search"
    if os.getenv("SERPER_API_KEY", "").strip():
        return "Google web search"
    if os.getenv("BRAVE_SEARCH_API_KEY", "").strip():
        return "Brave web search"
    if os.getenv("GOOGLE_CSE_KEY", "").strip() and os.getenv("GOOGLE_CSE_ID", "").strip():
        return "Google Programmable Search"
    return "Web search + Wikipedia"


def _pick(rows: list[dict[str, str]], limit: int) -> list[dict[str, str]]:
    seen: set[str] = set()
    per_domain: dict[str, int] = {}
    picked: list[dict[str, str]] = []
    for row in rows:
        if not row or row["url"] in seen or not row["domain"]:
            continue
        if per_domain.get(row["domain"], 0) >= 2:
            continue
        seen.add(row["url"])
        per_domain[row["domain"]] = per_domain.get(row["domain"], 0) + 1
        picked.append(row)
        if len(picked) >= limit:
            break
    return picked


def _safe_url(url: str) -> bool:
    try:
        parsed = parse.urlparse(url)
    except ValueError:
        return False
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    host = parsed.hostname
    if host == "localhost" or host.endswith(".local"):
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError:
        return False
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0])
        except ValueError:
            continue
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False
    return True


def _page_text(url: str, limit: int = 1200) -> str:
    if not _safe_url(url):
        return ""
    raw, ctype = _fetch(url, timeout=5, limit=350_000)
    if not raw or ctype and not any(kind in ctype for kind in ("text/html", "text/plain", "application/xhtml")):
        return ""
    text = clean_text(raw.decode("utf-8", "replace"))
    if len(text) < 200:
        return ""
    return text[:limit]


def _enrich(items: list[dict[str, str]]) -> None:
    def work(item: dict[str, str]) -> None:
        details = _page_text(item["url"])
        if details:
            item["details"] = details

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(work, items[:2]))


def research(query: str, limit: int = 6, fetch_pages: bool = True) -> list[dict[str, str]]:
    """Search the web for a user question and return a short source list."""
    clean_query = search_query(query)
    if not clean_query:
        return []
    cached = _cache.get(clean_query)
    if cached and time.time() - cached[0] < CACHE_TTL:
        return cached[1]
    rows: list[dict[str, str]] = []
    for helper in (_tavily, _serper, _brave, _google_cse, _searx):
        try:
            rows = helper(clean_query)
        except Exception:  # noqa: BLE001
            rows = []
        if len(rows) >= 3:
            break
    if len(rows) < 2:
        try:
            rows = rows + _wikipedia(clean_query)
        except Exception:  # noqa: BLE001
            pass
    if len(rows) < 2:
        try:
            rows = rows + _bing_rss(clean_query)
        except Exception:  # noqa: BLE001
            pass
    picked = _pick(rows, limit)
    if fetch_pages and picked:
        try:
            _enrich(picked)
        except Exception:  # noqa: BLE001
            pass
    _cache[clean_query] = (time.time(), picked)
    if len(_cache) > CACHE_MAX:
        for key in sorted(_cache, key=lambda item: _cache[item][0])[:50]:
            _cache.pop(key, None)
    return picked


def should_research(message: str, has_images: bool = False) -> bool:
    text = " ".join((message or "").split())
    if has_images or len(text) < 8:
        return False
    if GREETING_RE.match(text):
        return False
    if RULES_RE.search(text):
        return False
    return True


def research_brief(items: list[dict[str, str]], query: str = "") -> str:
    """System text that gives the model the web research with its sources."""
    if not items:
        return ""
    lines = [
        f'Web research results for "{query}" (found on the web just now). Use them for facts, current trends, '
        'prices and practical tips. When you use a fact, name the source in plain words, for example '
        '"according to Vogue". Do not write URLs. If a result is not useful, ignore it. Never invent a fact '
        "that is not in these results or in safe general knowledge."
    ]
    parts: list[str] = [lines[0]]
    for index, item in enumerate(items, 1):
        part = f"[{index}] {item['title']} — {item['domain']}\n{item.get('snippet', '')}"
        if item.get("details"):
            part += f"\n{item['details']}"
        parts.append(part)
    return "\n\n".join(parts)[:6000]


def public_sources(items: list[dict[str, str]]) -> list[dict[str, str]]:
    return [
        {"title": item["title"], "url": item["url"], "domain": item["domain"], "snippet": item.get("snippet", "")[:220]}
        for item in items
    ]
