"""
Collects goods from the public sites of the companies in prisma/data/producers.jsonl.gz.

Facts only: product name, article number, brand, characteristics, the price published on the page (with its currency
and unit when the page states them), the page address and the date. Pictures and descriptions are not copied.
robots.txt is obeyed, one request at a time per site with a pause (Crawl-delay when given), a cap of pages per site.
A price is taken only from the product's own markup; a page without one gives an item without a price.

    python3 -I crawl.py producers.jsonl.gz outdir [--shard 0/4] [--threads 40] [--only slug,slug] [--limit N]

Writes outdir/items-<shard>.jsonl, one line per finished site {"slug", "status", "pages", "items": [...]};
a restart skips the sites already there.
"""
import argparse, collections, concurrent.futures, datetime, gzip, json, os, re, threading, time, urllib.parse, urllib.robotparser, warnings
import requests
from lxml import etree, html as LH

warnings.filterwarnings("ignore")
UA = "Mozilla/5.0 (compatible; CatalogBot/1.0)"
AGENT = "CatalogBot"
MAX_PAGES, MAX_ITEMS, MAX_BYTES, SITE_SECONDS, PAUSE = 45, 25, 2_500_000, 240, 0.7
# Goods are looked for in companies of these industries; the rest sell services, arms or are regulated.
SKIP_ONLY = {"logistics", "energy", "construction", "pharma", "conglomerate"}
ARMS = re.compile(r"\b(weapon|firearm|ammunition|munition|missile|rifle|pistol|warhead|defen[cs]e|arms manufactur|small arms|torpedo|tobacco|cigar|brew|distill|winery|whisk|vodka|wine|beer)|оруж|боеприпас|ракет|патронн|торпед|миномёт|миномет|табачн|сигар|водочн|пивовар|винодел|винзавод|спиртзавод", re.I)
BAD_NAME = re.compile(r"\b(rifle|pistol|revolver|shotgun|ammunition|cartridge \d|suppressor|silencer|cigarettes?|cigars?|vape|vodka|whisk(e)?y|wine|wein|vino|beer|bier|birra|cerveza|rum|gin|cognac|brandy|liqueur|t-?shirt|gift ?card|voucher|ticket|workshop|webinar|subscription)\b|водка|коньяк|вино\b|пиво|виски|ликёр|ликер|винтовк|карабин|пистолет\b(?! для|-)|патрон[ы]? (охот|спорт)|сигарет|подарочн\w* (карт|серт)|сертификат", re.I)
SECTION = re.compile(r"(product|produkt|producto|prodott|produit|produto|urun|ürün|catalog|katalog|catalogo|catalogue|tovar|goods|assort|shop/|/item|/p/|produkc|prodykc|produkts|produits|sortiment|erzeugnis|artikel|proizvod|izdeli|/seihin|vyrobk|wyrob)", re.I)
SKIP_URL = re.compile(r"\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xlsx?|mp4|css|js|ico|xml|woff2?)(\?|$)|/(cart|basket|korzina|login|account|compare|favorit|wishlist|search|filter|news|novosti|blog|press|career|vacan|contact|kontakt|about|privacy|cookie|legal|service|support|download|tag|author|feed|wp-json|recipe|recept|event)([/?.\-_]|$)|[?&](sort|order|filter|page|add|action|share|replytocom)=", re.I)
LANG_SEG = re.compile(r"^/(en|ru|de|fr|es|it|tr|pt|ar|zh|cn|ja|ko|pl|cs|nl|sv|da|fi|no|uk|kk|lv|lt|et|id|vi)(?:[-_][a-z]{2})?(?=/|$)", re.I)
QUOTE = re.compile(r"в корзину|запросить цену|узнать цену|заказать|оставить заявку|add to (cart|basket|quote)|request (a )?quote|get a quote|anfrage|in den warenkorb|solicitar|cotizar|cotación|orçamento|preventivo|devis|teklif|do koszyka|poptat|do košíku|询价|询盘|お問い合わせ", re.I)
GENERIC = re.compile(r"(наш[аи] )?(продукция|продукты|каталог|товары|ассортимент|главная|новости|о компании|контакты|услуги|products?|our products|product (range|catalog(ue)?|list|details?|overview)|catalog(ue)?|shop|home|all( products)?|services?|news|solutions?|overview|produkte|sortiment|shop|productos|cat[aá]logo|prodotti|produits|nos produits|produtos|[uü]r[uü]nler(imiz)?|产品(中心|展示)?|製品(情報|一覧)?|製品|error.*|404.*|page not found.*|not found|just a moment.*|access denied)( [–|-].*)?$|каталог (продукции|товаров)", re.I)
SPEC_NOISE = re.compile(r"cookie|https?:|©|e-?mail|телефон|phone|адрес|address|доставк|delivery|оплат|payment|цена|price|preis|prix|precio|prezzo|fiyat|налич|stock|availab|рейтинг|rating|review|отзыв|colou?r selected|qty|quantity|количеств|корзин|cart|share|поделит", re.I)
CUR = {"₽": "RUB", "руб": "RUB", "br": "BYN", "byn": "BYN", "₸": "KZT", "тг": "KZT", "€": "EUR", "eur": "EUR", "£": "GBP", "грн": "UAH", "₴": "UAH", "₺": "TRY", "tl": "TRY", "zł": "PLN", "kč": "CZK", "₹": "INR", "usd": "USD", "us$": "USD"}
UNITS = [("m2", r"м2|м²|кв\.? ?м|m2|m²|sqm|sq\.? ?m"), ("m3", r"м3|м³|куб|m3|m³"), ("t", r"тонн\w*|тн|т|ton(?:ne)?s?"), ("kg", r"кг|kg"), ("m", r"м|п\.? ?м|пог\.? ?м|lm|m"), ("l", r"л|литр\w*|l|liter|litre"), ("pcs", r"шт\w*|pcs?|piece|ea|each|st(?:ü|u)ck|stk|adet|ks|szt")]
ISO = re.compile(r"^[A-Z]{3}$")
clean = lambda s: re.sub(r"\s+", " ", str(s or "").replace("\xa0", " ")).strip()


class Site:
    def __init__(self, base):
        self.s = requests.Session()
        self.s.headers.update({"User-Agent": UA, "Accept": "text/html,application/xml;q=0.9,*/*;q=0.5", "Accept-Language": "en,ru;q=0.8,*;q=0.5"})
        self.base, self.t0, self.n, self.rp, self.pause, self.last, self.fails = base, time.time(), 0, None, PAUSE, 0, 0

    def left(self):
        return time.time() - self.t0 < SITE_SECONDS and self.fails < 6

    def raw(self, url, limit=MAX_BYTES):
        wait = self.last + self.pause - time.time()
        if wait > 0:
            time.sleep(wait)
        try:
            with self.s.get(url, timeout=(8, 12), stream=True, allow_redirects=True) as r:
                if r.status_code in (403, 429, 503):
                    self.fails += 2
                if r.status_code != 200:
                    return None, r.url, r.status_code
                buf, t = b"", time.time()
                for ch in r.iter_content(65536):
                    buf += ch
                    if len(buf) > limit or time.time() - t > 20:
                        break
                return (buf, r.headers.get("content-type", "")), r.url, 200
        except Exception:
            self.fails += 1
            return None, url, 0
        finally:
            self.last = time.time()

    def robots(self):
        rp = urllib.robotparser.RobotFileParser()
        got, _, code = self.raw(self.base + "/robots.txt", 300_000)
        text = got[0].decode("utf-8", "ignore") if got else ""
        if "<html" in text[:2000].lower():
            text = ""
        # 401/403 on robots.txt means "keep out"; 5xx / no answer: not now.
        if code in (401, 403) or code >= 500:
            text = "User-agent: *\nDisallow: /"
        rp.parse(text.splitlines())
        self.rp = rp
        try:
            d = rp.crawl_delay(AGENT)
            self.pause = min(max(float(d or 0), PAUSE), 20)
        except Exception:
            pass
        return re.findall(r"(?im)^\s*sitemap:\s*(\S+)", text)

    def ok(self, url):
        try:
            return self.rp.can_fetch(AGENT, url)
        except Exception:
            return False


def parse(got, url):
    body, ct = got
    if b"<" not in body[:4000]:
        return None
    m = re.search(r"charset=([\w-]+)", ct, re.I) or re.search(rb"charset=[\"']?([\w-]+)", body[:4000], re.I)
    enc = (m.group(1) if m else "utf-8")
    enc = enc.decode() if isinstance(enc, bytes) else enc
    try:
        text = body.decode(enc, "replace")
    except LookupError:
        text = body.decode("utf-8", "replace")
    text = re.sub(r"^\s*<\?xml[^>]*\?>", "", text).replace("\x00", "")
    try:
        d = LH.document_fromstring(text)
        d.make_links_absolute(url, resolve_base_href=True, handle_failures="ignore")
        return d
    except Exception:
        return None


def norm(u):
    p = urllib.parse.urlsplit(u.strip())
    return urllib.parse.urlunsplit((p.scheme, p.netloc.lower(), p.path or "/", p.query, ""))


def host(u):
    return re.sub(r"^www\.", "", urllib.parse.urlsplit(u).netloc.lower())


def sitemap_urls(site, maps):
    todo, seen, out = collections.deque(maps[:4] or [site.base + "/sitemap.xml"]), set(), []
    while todo and len(seen) < 7 and len(out) < 40000 and site.left():
        u = todo.popleft()
        if u in seen or not u.startswith("http"):
            continue
        seen.add(u)
        got, _, _ = site.raw(u, 12_000_000)
        if not got:
            continue
        b = got[0]
        if b[:2] == b"\x1f\x8b":
            try:
                b = gzip.decompress(b)[:30_000_000]
            except Exception:
                continue
        locs = [x.decode("utf-8", "ignore").strip().replace("&amp;", "&") for x in re.findall(rb"<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+)", b)]
        if b"<sitemapindex" in b[:3000]:
            # Product maps first.
            todo.extend(sorted(locs, key=lambda x: (not SECTION.search(x + "/"), bool(re.search(r"image|video|news|post|blog|tag|author", x, re.I))))[:8])
            todo = collections.deque(sorted(todo, key=lambda x: not SECTION.search(x + "/")))
        else:
            out += locs
    return out


def pick_lang(urls, prefer):
    """One language version of the site: the company's own language or English / Russian, whatever comes first in `prefer`."""
    by = collections.Counter((LANG_SEG.match(urllib.parse.urlsplit(u).path) or [None, ""])[1].lower() for u in urls)
    if len(by) < 2:
        return urls
    best = next((l for l in prefer if by.get(l, 0) >= 3), by.most_common(1)[0][0])
    return [u for u in urls if (LANG_SEG.match(urllib.parse.urlsplit(u).path) or [None, ""])[1].lower() == best]


def spread(urls, n):
    """n addresses taken evenly from the site's sections, the deepest pages of each first."""
    groups = collections.defaultdict(list)
    for u in urls:
        groups[urllib.parse.urlsplit(u).path.rstrip("/").rsplit("/", 1)[0]].append(u)
    qs = [collections.deque(v) for _, v in sorted(groups.items(), key=lambda kv: (-kv[0].count("/"), -len(kv[1])))]
    out = []
    while qs and len(out) < n:
        qs = [q for q in qs if q]
        for q in qs:
            if q and len(out) < n:
                out.append(q.popleft())
    return out


def ld_nodes(doc):
    for s in doc.xpath("//script[contains(@type,'ld+json')]/text()"):
        try:
            data = json.loads(s.strip().rstrip(";"), strict=False)
        except Exception:
            continue
        todo = [data]
        while todo:
            x = todo.pop()
            if isinstance(x, list):
                todo += x
            elif isinstance(x, dict):
                yield x
                todo += [v for k, v in x.items() if k in ("@graph", "mainEntity", "hasVariant") and isinstance(v, (list, dict))]


def money(v):
    s = re.sub(r"[^\d.,]", "", clean(v))
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(",", "") if s.rfind(".") > s.rfind(",") else s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".") if re.search(r",\d{1,2}$", s) else s.replace(",", "")
    elif s.count(".") > 1:
        s = s.replace(".", "")
    try:
        f = float(s.strip("."))
    except ValueError:
        return None
    return f if 0.01 <= f < 1e9 else None


def unit_of(text):
    m = re.search(r"(?:/|\bза|\bper|\bpro)\s*(?:1\s*)?([^\s,;)]{1,8}(?:\s?м)?)", text.lower())
    if m:
        w = m.group(1).strip(". ")
        for k, rx in UNITS:
            if re.fullmatch(rx, w):
                return k
    return None


def first(x):
    return first(x[0]) if isinstance(x, list) and x else x if not isinstance(x, list) else None


def breadcrumbs(doc):
    for n in ld_nodes(doc):
        if n.get("@type") == "BreadcrumbList" and isinstance(n.get("itemListElement"), list):
            out = []
            for i in n["itemListElement"]:
                if isinstance(i, dict):
                    it = i.get("item")
                    out.append(clean(i.get("name") or (it.get("name") if isinstance(it, dict) else "")))
            if any(out):
                return [x[:80] for x in out if x]
    els = doc.xpath("//*[contains(translate(@class,'BREADCUM','breadcum'),'breadcrumb') or contains(@id,'breadcrumb')]")
    for e in els[:3]:
        out = [clean(a.text_content())[:80] for a in e.xpath(".//a")]
        if out:
            return [x for x in out if x][:8]
    return []


def specs(doc, ld):
    out = {}

    def add(k, v):
        k, v = clean(k).strip(" :–-"), clean(v).strip(" :")
        if 2 <= len(k) <= 60 and 1 <= len(v) <= 120 and k.lower() != v.lower() and not SPEC_NOISE.search(k) and not re.search(r"https?:|@|[{}<>]", v) and re.search(r"[^\W\d_]", k) and len(out) < 16:
            out.setdefault(k, v)

    for p in (ld or {}).get("additionalProperty") or []:
        if isinstance(p, dict) and not isinstance(p.get("value"), (dict, list)):
            add(p.get("name"), str(p.get("value") if p.get("value") is not None else "") + (" " + p["unitText"] if isinstance(p.get("unitText"), str) else ""))
    for tr in doc.xpath("//table//tr[count(td|th)=2][not(ancestor::header or ancestor::footer or ancestor::nav)]")[:60]:
        c = tr.xpath("td|th")
        if not tr.xpath(".//form|.//select|.//input"):
            add(c[0].text_content(), c[1].text_content())
    for dl in doc.xpath("//dl[not(ancestor::footer or ancestor::nav)]")[:6]:
        dts, dds = dl.xpath(".//dt"), dl.xpath(".//dd")
        if len(dts) == len(dds):
            for a, b in zip(dts, dds):
                add(a.text_content(), b.text_content())
    if len(out) < 3:
        for e in doc.xpath("//*[contains(@class,'char') or contains(@class,'propert') or contains(@class,'spec') or contains(@class,'attribute') or contains(@class,'param')][self::li or self::div][count(*)=2]")[:60]:
            if len(clean(e.text_content())) < 180:
                add(e[0].text_content(), e[1].text_content())
    return [{"key": k, "value": v} for k, v in out.items()]


def item(doc, url):
    ld = next((n for n in ld_nodes(doc) if "Product" in (n.get("@type") if isinstance(n.get("@type"), list) else [n.get("@type")]) and n.get("name")), None)
    md = doc.xpath("//*[contains(@itemtype,'schema.org/Product')]")
    md = md[0] if len(md) == 1 else None
    h1 = [clean(x.text_content()) for x in doc.xpath("//h1")]
    h1 = [x for x in h1 if x]
    og = {m.get("property"): m.get("content") for m in doc.xpath("//meta[@property and @content]")}
    og_product = "product" in (og.get("og:type") or "").lower()

    name = clean(first(ld.get("name")) if ld else "")
    if (not name or len(name) > 140) and h1:
        name = h1[0]
    if not name and md is not None:
        x = md.xpath(".//*[@itemprop='name']")
        name = clean(x[0].get("content") or x[0].text_content()) if x else ""
    name = LH.fromstring("<p>" + name + "</p>").text_content().strip() if "&" in name or "<" in name else name
    if not (4 <= len(name) <= 160) or BAD_NAME.search(name):
        return None
    # "Product name - Company name" in a heading: the name alone.
    name = re.split(r"\s+[|–—-]\s+(?=(?:ОАО|ООО|АО|ЗАО|ПАО|СООО|ИООО)\b)", name)[0].strip(" -–|")
    if GENERIC.match(name):
        return None
    attrs = [a for a in specs(doc, ld) if not re.match(r"(наименование (показател|параметр)|parameter|показатель|характеристик|property|specification)", a["key"], re.I)]
    crumbs = [c for c in breadcrumbs(doc) if c != name]
    # A bare article number says nothing: the kind of goods from the breadcrumbs goes first.
    if not re.search(r"[^\W\d_]{3}", name):
        kind = next((c for c in reversed(crumbs) if len(c) < 60 and re.search(r"[^\W\d_]{3}", c) and not GENERIC.match(c)), None)
        if not kind:
            return None
        name = f"{kind} {name}"
    path = urllib.parse.urlsplit(url).path
    structured = bool(ld or md is not None or og_product)
    if not structured:
        # No product markup: a page of the goods section with one heading and a table of characteristics
        # or a request button, and not a list of other goods.
        m = SECTION.search(path + "/")
        if not 1 <= len(h1) <= 2 or not m or GENERIC.match(name):
            return None
        kids = {x for x in (urllib.parse.urlsplit(a).path.rstrip("/") for a in doc.xpath("//a/@href")) if x.startswith(path.rstrip("/") + "/")}
        # How deep below the goods section the page lies: /catalog/bolts/m8 → 2, /catalog/bolts → 1.
        depth = len([x for x in path[m.start():].strip("/").split("/") if x]) - 1
        asks = bool(QUOTE.search(doc.text_content()[:200_000]))
        if len(kids) > 2 or not (depth >= 2 or (depth == 1 and (len(attrs) >= 3 or asks)) or len(attrs) >= 5):
            return None

    price = cur = unit = None
    if ld:
        for o in ld.get("offers") if isinstance(ld.get("offers"), list) else [ld.get("offers")]:
            if isinstance(o, dict):
                ps = first(o.get("priceSpecification")) or {}
                v = o.get("price") or o.get("lowPrice") or (ps.get("price") if isinstance(ps, dict) else None)
                c = o.get("priceCurrency") or (ps.get("priceCurrency") if isinstance(ps, dict) else None)
                if money(v) and c:
                    price, cur = money(v), clean(c).upper()
                    break
    if price is None and md is not None:
        p, c = md.xpath(".//*[@itemprop='price']"), md.xpath(".//*[@itemprop='priceCurrency']")
        if p and c:
            price, cur = money(p[0].get("content") or p[0].text_content()), clean(c[0].get("content") or c[0].text_content()).upper()
    if price is None and og.get("product:price:amount"):
        price, cur = money(og["product:price:amount"]), clean(og.get("product:price:currency")).upper()
    els = [e for e in doc.xpath("//*[contains(@class,'price') or contains(@class,'Price')]") if len(clean(e.text_content())) < 60]
    if price is None and structured is False and 1 <= len(els) <= 6:
        t = clean(els[0].text_content())
        m = re.search(r"\d[\d  .,]*", t)
        c = next((v for k, v in CUR.items() if k in t.lower()), None)
        if m and c:
            price, cur = money(m.group(0)), c
    if cur == "RUR":
        cur = "RUB"
    if price is None or not cur or not ISO.match(cur):
        price = cur = None
    else:
        unit = next((u for u in (unit_of(clean(e.text_content())) for e in els[:4]) if u), None)

    brand = ld.get("brand") if ld else None
    brand = clean(brand.get("name") if isinstance(brand, dict) else brand if isinstance(brand, str) else "")[:60] or None
    sku = clean(first(ld.get("sku") or ld.get("mpn")) if ld else "")[:60] or None
    if ld and isinstance(ld.get("category"), str):
        crumbs += [clean(ld["category"])[:80]]
    lang = clean(doc.get("lang") or (doc.xpath("//html/@lang") or [""])[0]).lower()[:2]
    return {"name": name, "lang": lang or None, "sku": sku, "brand": brand, "attrs": attrs, "price": price, "currency": cur, "unit": unit, "crumbs": crumbs[-6:], "url": url, "at": datetime.date.today().isoformat()}


def crawl(p):
    w = p["website"]
    start = w if w.startswith("http") else "https://" + w
    r = {"slug": p["slug"], "status": "ok", "pages": 0, "items": []}
    sp = urllib.parse.urlsplit(start)
    site = Site(f"{sp.scheme}://{sp.netloc}")
    maps = site.robots()
    if not site.ok(start):
        return {**r, "status": "robots"}
    got, home, code = site.raw(start)
    if not got and start.startswith("https://") and code == 0:
        got, home, code = site.raw("http://" + start[8:])
    if not got:
        return {**r, "status": f"http{code}"}
    if host(home) != host(site.base):
        # Moved to another address: the rules of the new host apply; a sold domain is told by the claim of its name elsewhere.
        r["movedTo"] = host(home)
        x = urllib.parse.urlsplit(home)
        site.base = f"{x.scheme}://{x.netloc}"
        maps = site.robots()
        if not site.ok(home):
            return {**r, "status": "robots"}
    doc = parse(got, home)
    if doc is None:
        return {**r, "status": "nohtml"}
    r["title"] = clean(doc.findtext(".//title"))[:160]
    h = host(home)
    good = lambda u: u.startswith("http") and host(u) == h and not SKIP_URL.search(u) and SECTION.search(urllib.parse.urlsplit(u).path + "/")
    own = {"RU": "ru", "BY": "ru", "KZ": "ru", "DE": "de", "AT": "de", "FR": "fr", "ES": "es", "IT": "it", "TR": "tr", "BR": "pt", "PT": "pt", "CN": "zh"}.get(p["country"], "en")
    prefer = [own, "", "en", "ru", "de", "fr", "es", "it", "tr", "pt"]
    links = [norm(a) for a in doc.xpath("//a/@href") if good(a)]
    smap = [norm(u) for u in sitemap_urls(site, maps) if good(u)]
    seen, items, names = {norm(home)}, [], set()
    # The site map gives product pages at once; without one the goods sections are walked from the home page.
    queue = collections.deque(spread(pick_lang(list(dict.fromkeys(smap)), prefer), MAX_PAGES) if len(smap) >= 5 else pick_lang(list(dict.fromkeys(links)), prefer)[:25])
    walk, misses = len(smap) < 5, 0
    while queue and r["pages"] < MAX_PAGES and len(items) < MAX_ITEMS and site.left():
        u = queue.popleft()
        if u in seen or not site.ok(u):
            continue
        seen.add(u)
        got, at, _ = site.raw(u)
        r["pages"] += 1
        d = parse(got, at) if got and host(at) == h else None
        if d is None:
            continue
        try:
            it = item(d, norm(at))
        except Exception:
            it = None
        if it and it["name"].lower() not in names:
            names.add(it["name"].lower())
            items.append(it)
            misses = 0
        else:
            misses += 1
            # Nothing on 14 pages in a row from the map: these are not product pages, try the links of the home page.
            if not walk and misses >= 14 and not items:
                walk, misses = True, 0
                queue = collections.deque(links[:25])
            if misses >= 18:
                break
        if walk and it is None:
            depth = urllib.parse.urlsplit(at).path.rstrip("/")
            new = [n for n in dict.fromkeys(norm(a) for a in d.xpath("//a/@href") if good(a)) if n not in seen]
            deep = [n for n in new if urllib.parse.urlsplit(n).path.startswith(depth + "/")]
            queue.extendleft(reversed(deep[:6]))
            queue.extend(n for n in new if n not in deep[:6])
            queue = collections.deque(list(dict.fromkeys(queue))[:300])
    # The same heading or table on every page is the site's template, not the goods.
    c = collections.Counter((a["key"], a["value"]) for i in items for a in i["attrs"])
    if len(items) >= 5:
        for i in items:
            i["attrs"] = [a for a in i["attrs"] if c[(a["key"], a["value"])] < len(items) or a["key"].lower() in ("brand", "бренд", "производитель")]
    r["items"] = items
    return r


def wanted(p):
    return p.get("website") and not set(p["industries"]) <= SKIP_ONLY and not ARMS.search(" ".join([p["name"], p.get("nativeName") or "", *((p.get("about") or {}).get(k, "") for k in ("en", "ru"))]))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("src"); a.add_argument("out"); a.add_argument("--shard", default="0/1"); a.add_argument("--threads", type=int, default=40)
    a.add_argument("--only"); a.add_argument("--limit", type=int); a.add_argument("--countries")
    o = a.parse_args()
    rows = [json.loads(l) for l in gzip.open(o.src, "rt", encoding="utf-8")]
    rows = [p for p in rows if wanted(p)]
    if o.only:
        rows = [p for p in rows if p["slug"] in set(o.only.split(","))]
    if o.countries:
        cs = o.countries.split(","); rows = sorted((p for p in rows if p["country"] in cs), key=lambda p: cs.index(p["country"]))
    k, n = map(int, o.shard.split("/"))
    rows = [p for i, p in enumerate(rows) if i % n == k][: o.limit]
    path = os.path.join(o.out, f"items-{k}.jsonl")
    done = {json.loads(l)["slug"] for l in open(path, encoding="utf-8")} if os.path.exists(path) else set()
    rows = [p for p in rows if p["slug"] not in done]
    lock, stat, t0 = threading.Lock(), collections.Counter(), time.time()
    print(f"shard {k}/{n}: {len(rows)} sites, {len(done)} done before", flush=True)

    def one(p):
        try:
            r = crawl(p)
        except Exception as e:
            r = {"slug": p["slug"], "status": "error " + type(e).__name__, "pages": 0, "items": []}
        with lock:
            f.write(json.dumps(r, ensure_ascii=False) + "\n"); f.flush()
            stat["sites"] += 1; stat["with"] += bool(r["items"]); stat["items"] += len(r["items"]); stat["priced"] += sum(i["price"] is not None for i in r["items"]); stat[r["status"][:9]] += 1
            if stat["sites"] % 100 == 0:
                print(int(time.time() - t0), dict(stat), flush=True)

    with open(path, "a", encoding="utf-8") as f, concurrent.futures.ThreadPoolExecutor(o.threads) as ex:
        list(ex.map(one, rows))
    print("done", int(time.time() - t0), dict(stat), flush=True)


if __name__ == "__main__":
    main()
