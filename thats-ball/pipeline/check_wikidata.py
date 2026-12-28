"""Checks how complete Wikidata is for awards and European Cup finals. Writes <data dir>/wikidata.json,
which coverage.py picks up. Usage: python3 -I check_wikidata.py <data dir>"""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

LAST = 2026  # latest year every award below had been handed out when this was written


def ask(query):
    url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(query)
    req = urllib.request.Request(url, headers={"User-Agent": "thats-ball-data-check/0.1"})
    with urllib.request.urlopen(req, timeout=55) as r:
        return [{k: v["value"] for k, v in b.items()} for b in json.load(r)["results"]["bindings"]]


out = {}
# Award -> (Wikidata item, first year awarded)
for name, (item, first) in {"nba_mvp": ("Q222047", 1956), "nba_finals_mvp": ("Q739499", 1969)}.items():
    rows = ask(f"SELECT DISTINCT ?y WHERE {{ ?p p:P166 ?s . ?s ps:P166 wd:{item}; pq:P585 ?t . BIND(YEAR(?t) AS ?y) }}")
    found = {int(r["y"]) for r in rows}
    out[name] = dict(first=first, missing_years=[y for y in range(first, LAST + 1) if y not in found])

rows = ask("""SELECT ?y (COUNT(DISTINCT ?p) AS ?players) WHERE { ?m wdt:P31 wd:Q80716240; wdt:P585 ?d; wdt:P710 ?p .
              ?p wdt:P31 wd:Q5 . BIND(YEAR(?d) AS ?y) } GROUP BY ?y""")
players = {int(r["y"]): int(r["players"]) for r in rows}
# 11 a side is the floor. Two teams with five substitutes each, plus one for extra time, is the ceiling.
out["european_cup_final_players"] = dict(
    first=1956, players_by_year=dict(sorted(players.items())),
    missing_or_wrong=[y for y in range(1956, LAST + 1) if not 22 <= players.get(y, 0) <= 34])
Path(sys.argv[1], "wikidata.json").write_text(json.dumps(out, indent=1))
print(json.dumps(out))
