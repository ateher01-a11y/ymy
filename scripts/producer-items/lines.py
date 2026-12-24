"""
Raw materials, metals, farm goods: their makers rarely keep a shop with product cards, they name what they make in the
menu, headings and lists of the site ("Slabs", "Пшеница 3 класс"). This step collects those short names with the page
they stand on; build.ts keeps only the ones that are a clear kind of goods and fit the company's industry.

    python3 -I lines.py producers.jsonl.gz outdir [--industries steel,agro] [--source web:] [--shard 0/4] [--threads 40] [--limit N]

Writes outdir/lines-<shard>.jsonl, one line per site {"slug", "status", "lines": [{"t", "url", "k", "lang"}]}. The same
rules as crawl.py: robots.txt, a pause between requests, few pages per site, names only.
"""
import argparse, concurrent.futures, gzip, json, os, re, sys, threading, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl as C

PAGES, MAX_LINES = 14, 500
# A page about the company's goods, by its address or by the words of the link.
GOODS = re.compile(r"product|produc|produkt|prodott|produit|urun|ürün|catal|katal|tovar|goods|assort|ассортим|продукц|каталог|товар|что мы производим|выращива|растениевод|crops?\b|grain|зерно|commodit|business|деятельност|exports?|экспорт|what we (do|make|grow)|our (range|business)|产品|製品|產品|제품|المنتجات|metal|металл|steel|сталь|casting|лить|agro", re.I)
# Industries served, references, news: goods named there are not the company's own.
OTHERS = re.compile(r"/(industr|application|solution|sector|branch|referen|project|case|news|novost|blog|article|stat[iy]|press|media|career|vacan|contact|about|history|invest|sustain|policy|privacy|partner|client|zakup|tender|suppliers?|procure|purchas|market-?(news|review)|glossar|faq|tag|author)", re.I)


def lines_of(doc, url):
    lang = C.clean(doc.get("lang") or (doc.xpath("//html/@lang") or [""])[0]).lower()[:2] or None
    out = []
    h = C.host(url)

    def add(t, u, k):
        t = C.clean(t).strip(" •·–—-:;,.»«>")
        if 2 <= len(t) <= 80 and len(t.split()) <= 9 and re.search(r"[^\W\d_]{2}", t) and not re.search(r"[!?@{}<>|]|https?:|\d{3}[- ]\d{2}", t):
            out.append({"t": t, "url": u, "k": k, "lang": lang})

    for e in doc.xpath("//script|//style|//noscript|//form"):
        e.drop_tree()
    for a in doc.xpath("//a[@href]"):
        u = a.get("href")
        if u.startswith("http") and C.host(u) == h and not C.SKIP_URL.search(u) and not OTHERS.search(urllib.parse.urlsplit(u).path):
            add(a.text_content(), C.norm(u), "a")
    if not OTHERS.search(urllib.parse.urlsplit(url).path):
        for x in doc.xpath("//h1|//h2|//h3|//h4"):
            add(x.text_content(), url, "h1" if x.tag == "h1" else "h")
        for x in doc.xpath("//li[not(.//li) and not(.//a)]|//td[not(*) and not(preceding-sibling::td)]|//strong|//b"):
            add(x.text_content(), url, "li")
    return out


def visit(p):
    r = {"slug": p["slug"], "status": "ok", "lines": []}
    start = p["website"] if p["website"].startswith("http") else "https://" + p["website"]
    sp = urllib.parse.urlsplit(start)
    site = C.Site(f"{sp.scheme}://{sp.netloc}")
    site.robots()
    if not site.ok(start):
        return {**r, "status": "robots"}
    got, home, code = site.raw(start)
    if not got and code == 0 and start.startswith("https"):
        got, home, code = site.raw("http" + start[5:])
    if not got:
        return {**r, "status": f"http{code}"}
    if C.host(home) != C.host(site.base):
        r["movedTo"] = C.host(home)
        x = urllib.parse.urlsplit(home)
        site.base = f"{x.scheme}://{x.netloc}"
        site.robots()
        if not site.ok(home):
            return {**r, "status": "robots"}
    doc = C.parse(got, home)
    if doc is None:
        return {**r, "status": "nohtml"}
    r["title"] = C.clean(doc.findtext(".//title"))[:200]
    d = doc.xpath("//meta[@name='description']/@content")
    r["desc"] = C.clean(d[0])[:300] if d else ""
    # A site that opens in a rare language: the page of the company in Russian or English is easier to sort and to read.
    h, seen, todo, best = C.host(home), {C.norm(home)}, [], {}

    def take(doc, url):
        for a in doc.xpath("//a[@href]"):
            u = a.get("href")
            if not u.startswith("http") or C.host(u) != h or C.SKIP_URL.search(u):
                continue
            path = urllib.parse.unquote(urllib.parse.urlsplit(u).path)
            if OTHERS.search(path):
                continue
            t = C.clean(a.text_content())
            w = 2 * bool(C.SECTION.search(path + "/")) + bool(GOODS.search(t)) + bool(GOODS.search(path))
            if w:
                u = C.norm(u)
                if u not in seen and u not in best:
                    best[u] = (-w, path.count("/"), len(best))
        for l in lines_of(doc, url):
            key = l["t"].lower()
            old = got_lines.get(key)
            # The link to the goods' own page says more than the page it was found on.
            if (old is None and len(got_lines) < MAX_LINES) or (old and old["k"] == "li" and l["k"] != "li"):
                got_lines[key] = l

    got_lines = {}
    take(doc, C.norm(home))
    n = 0
    while best and n < PAGES and site.left() and len(got_lines) < MAX_LINES:
        u = min(best, key=best.get)
        del best[u]
        seen.add(u)
        if not site.ok(u):
            continue
        got, at, _ = site.raw(u)
        n += 1
        d = C.parse(got, at) if got and C.host(at) == h else None
        if d is not None:
            take(d, C.norm(at))
    r["lines"] = list(got_lines.values())
    return r


def main():
    a = argparse.ArgumentParser()
    a.add_argument("src"); a.add_argument("out")
    a.add_argument("--shard", default="0/1"); a.add_argument("--threads", type=int, default=40)
    a.add_argument("--industries", default=""); a.add_argument("--source", default=""); a.add_argument("--limit", type=int, default=0)
    a = a.parse_args()
    k, n = map(int, a.shard.split("/"))
    want = set(filter(None, a.industries.split(",")))
    with (gzip.open(a.src, "rt", encoding="utf-8") if a.src.endswith(".gz") else open(a.src, encoding="utf-8")) as f:
        rows = [json.loads(x) for x in f if x.strip()]
    rows = [p for i, p in enumerate(rows) if i % n == k and p.get("website") and (not want or want & set(p["industries"])) and p["source"].startswith(a.source) and not C.ARMS.search(" ".join([p["name"], (p.get("about") or {}).get("en", "")]))]
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, f"lines-{k}.jsonl")
    done = set()
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            done = {json.loads(x)["slug"] for x in f if x.endswith("}\n")}
    rows = [p for p in rows if p["slug"] not in done][: a.limit or None]
    lock = threading.Lock()
    with open(path, "a", encoding="utf-8") as out, concurrent.futures.ThreadPoolExecutor(a.threads) as ex:
        def one(p):
            try:
                r = visit(p)
            except Exception as e:
                r = {"slug": p["slug"], "status": "error " + type(e).__name__, "lines": []}
            with lock:
                out.write(json.dumps(r, ensure_ascii=False) + "\n"); out.flush()
        list(ex.map(one, rows))


if __name__ == "__main__":
    main()
