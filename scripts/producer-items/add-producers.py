"""
Adds companies to prisma/data/producers.jsonl.gz from a list, one per line: site|name|country|city|industries[|trusted]

    python3 -I add-producers.py producers.jsonl.gz list.txt [list2.txt …] [--report out.txt]

A company is added only when its site answers, robots.txt lets us in, the address is not in the file yet and the home
page names the company. "trusted" in the sixth column: the pair of name and site comes from the company's own card in
a directory, so the name is not looked for on the page. The slug, the address of the company's page, never changes later.
"""
import argparse, concurrent.futures, gzip, json, os, re, secrets, sys, unicodedata, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl as C

RU = dict(zip("абвгдежзийклмнопрстуфхцчшщъыьэюяіїєґ", "a b v g d e zh z i y k l m n o p r s t u f kh ts ch sh shch  y  e yu ya i yi ye g".split(" ")))
FORMS = re.compile(r"\b(ооо|оао|зао|пао|ао|нао|чуп|уп|тоо|ип|кфх|гк|тд|нпо|нпп|пк|фгбну|фгуп|ltd|llc|inc|gmbh|group|holding|industries|company|групп[аы]?|компания|завод|комбинат|холдинг|агрохолдинг|производитель|производственная|производство|торговый|дом|фабрика|предприятие|общество|фермерское|хозяйство)\b", re.I)
PARKED = re.compile(r"domain (is )?(for sale|name|parking)|buy this domain|домен (продаётся|продается|припаркован|не прилинкован)|срок регистрации домена|site not found|coming soon|index of /|welcome to nginx|apache2? .*default|under construction|сайт (в разработке|не опубликован|отключ)|casino|казино|slot|порно", re.I)


def slugify(s):
    s = "".join(RU.get(c, c) for c in s.lower().replace("ё", "е"))
    s = unicodedata.normalize("NFKD", s.replace("ı", "i").replace("ł", "l").replace("ø", "o")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:70].strip("-")


def check(row):
    dom, name, cc, city, ind, trusted = row
    site = C.Site("https://" + dom)
    site.robots()
    if not site.ok("https://" + dom + "/"):
        return row, "robots", None
    got, home, code = site.raw("https://" + dom + "/")
    if not got and code == 0:
        got, home, code = site.raw("http://" + dom + "/")
    if not got:
        return row, f"http{code}", None
    doc = C.parse(got, home)
    if doc is None:
        return row, "nohtml", None
    title = C.clean(doc.findtext(".//title"))
    mails = list(dict.fromkeys(m.lower() for m in re.findall(r"mailto:([\w.+-]+@[\w-]+\.[\w.-]+\w)", " ".join(doc.xpath("//a/@href")))))[:3]
    desc = (doc.xpath("//meta[@name='description']/@content") or [""])[0]
    for e in doc.xpath("//script|//style"):
        e.drop_tree()
    text = C.clean(doc.text_content())
    if PARKED.search(title) or (len(text) < 400 and PARKED.search(text)):
        return row, "parked", None
    if not trusted:
        hay = slugify_long(title + " " + desc + " " + text[:60000])
        toks = [t for t in slugify(FORMS.sub(" ", name)).split("-") if len(t) > 3] or [slugify(name).replace("-", "")]
        if not any(t in hay for t in toks):
            return row, "name not found: " + title[:60], None
    return row, "ok", {"host": C.host(home), "title": title, "desc": C.clean(desc)[:300], "mails": mails}


def slugify_long(s):
    s = "".join(RU.get(c, c) for c in s.lower().replace("ё", "е"))
    return unicodedata.normalize("NFKD", s.replace("ı", "i").replace("ł", "l").replace("ø", "o")).encode("ascii", "ignore").decode()


def main():
    a = argparse.ArgumentParser()
    a.add_argument("base"); a.add_argument("lists", nargs="+"); a.add_argument("--report", default="")
    a = a.parse_args()
    with gzip.open(a.base, "rt", encoding="utf-8") as f:
        base = [json.loads(x) for x in f if x.strip()]
    hosts = {re.sub(r"^www\.", "", (p.get(k) or "").lower()).split("/")[0] for p in base for k in ("domain", "website")}
    slugs = {p["slug"] for p in base}
    rows, seen = [], set()
    for path in a.lists:
        with open(path, encoding="utf-8") as f:
            for l in f:
                c = [x.strip() for x in l.rstrip("\n").split("|")]
                if len(c) < 5:
                    continue
                dom = re.sub(r"^(https?://)?(www\.)?", "", c[0].lower()).strip("/").split("/")[0]
                if dom in seen or dom in hosts:
                    continue
                seen.add(dom)
                rows.append((dom, c[1], c[2], c[3] or None, c[4].split(","), len(c) > 5 and c[5] == "trusted"))
    added, log, names = [], [], set()
    with concurrent.futures.ThreadPoolExecutor(80) as ex:
        for row, why, x in ex.map(check, rows):
            dom, name, cc, city, ind, _ = row
            if x and (x["host"] in hosts or (name.lower(), cc) in names):
                why, x = "known", None
            log.append(f"{why}\t{dom}\t{name}")
            if not x:
                continue
            hosts |= {x["host"], dom}
            names.add((name.lower(), cc))
            slug = slugify(name) or slugify(dom)
            if slug in slugs:
                slug = f"{slug}-{slugify(dom.split('.')[0])}"
            while slug in slugs:
                slug += "-" + secrets.token_hex(2)
            slugs.add(slug)
            added.append({"slug": slug, "name": name, "nativeName": None, "country": cc, "city": city, "website": x["host"], "domain": x["host"], "industries": ind, "products": None, "about": None,
                          "siteText": x["desc"] or None, "founded": None, "heavy": False, "source": "web:" + C.datetime.date.today().isoformat(), "emails": [m for m in x["mails"] if not m.endswith((".png", ".jpg"))], "letterKey": secrets.token_urlsafe(9)})
    with gzip.open(a.base, "wt", encoding="utf-8", compresslevel=9) as f:
        for p in base + added:
            f.write(json.dumps(p, ensure_ascii=False) + "\n")
    if a.report:
        with open(a.report, "w", encoding="utf-8") as f:
            f.write("\n".join(log))
    print(len(rows), "checked,", len(added), "added")


if __name__ == "__main__":
    main()
