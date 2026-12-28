# Data sources

Checked 28 December 2026. Numbers come from `pipeline/coverage.py`, which writes `coverage.json`. To repeat:

```
pipeline/download.sh
python3 -I pipeline/coverage.py .data coverage.json
```

A season counts as complete only if every game played is there and the numbers add up. "Since X" means every season from X on is complete.

## Summary

| Source | Used for | Licence | State |
|---|---|---|---|
| nflverse-data | NFL | CC BY 4.0 | Checked, good |
| hoopR-nba-data | NBA | CC BY 4.0, built from ESPN | Checked, too many gaps to use alone |
| Fjelstul World Cup Database | Men's World Cup | CC BY-SA 4.0 | Checked, good, stops at 2022 |
| transfermarkt-datasets | Club football | Not confirmed | **Not checked** |
| NBA box scores back to 1946 (`nba_api` or Kaggle) | NBA | Not confirmed | **Not checked** |
| Wikidata, Wikipedia | Awards, finals, fame scores | Not confirmed | **Not checked** |

## NFL: nflverse-data

| Data | Complete from | Notes |
|---|---|---|
| Regular season game stats | 2001 | Weekly files start in 1999, but three games are missing: BAL at STL (1999 week 1), SD at KC (2000 week 3), BUF at MIA (2000 week 6). |
| Playoff game stats | 1999 | None missing. |
| Targets | 2009 | Empty from 2003 to 2008. |
| Draft picks | 1980 | Every pick present. The draft began in 1936. |
| Played for a team | 2013 | See below. |
| Tackles | Not cleared | Counted from play-by-play, not checked against official totals. |

- **Score check:** player touchdowns and kicks were added up for every team in every game and compared with the final score. From 2001 on, one team-game has a gap that a team safety or two-point play could not explain. A gap of 2 or 4 points is allowed, so a missing two-point conversion could go unnoticed.
- **"Played for" before 2013:** rosters go back to 1920, but being on a roster does not prove an appearance. Snap counts do, and they start in 2013 (the 2012 file has no rows). Before that, a lineman with no stats cannot be shown to have played.
- **Career totals:** only safe for players whose careers began in 2001 or later, unless another source is added.
- **IDs:** most rosters before the 1990s have no player ID. Players there need matching on name plus birth date, with a manual check for clashes.
- **Commercial use:** allowed by the licence with credit.

## NBA: hoopR-nba-data

Box scores from 1993-94. Not good enough alone:

| | Unbroken complete run |
|---|---|
| Regular season | 2021-22 to 2024-25 only |
| Playoffs | 2015-16 to 2025-26 |

- 14 regular seasons have games missing. The worst are 1999-00 (27 missing) and 2005-06 (12 missing).
- In some other seasons, a few teams' player points do not add up to the final score. The worst is 1994-95, with 34.
- The 2025-26 season has all 1,230 games, but 7 team box scores do not add up.
- NBA Cup finals are tagged as regular season games and must be removed.
- **Commercial use:** the licence allows it with credit, but says it does not cover the provider's own terms. The provider is ESPN.

Plan: use a full NBA source as the base and keep this one as a cross-check.

## Football: Fjelstul World Cup Database

© 2023 Joshua C. Fjelstul, Ph.D. https://www.github.com/jfjelstul/worldcup

| Data | Coverage |
|---|---|
| Goals | 1930 to 2022. Matches the final score total in all 22 tournaments. Shootout goals are kept separate. |
| Appearances | 1970 to 2022. No appearance data before 1970. |
| Squads | 1930 to 2022, sizes not checked against an outside list. |

- The 2026 World Cup is not included, so questions must say "up to 2022" until it is added.
- **Commercial use:** allowed with credit, but share-alike: a database built from this one must carry the same licence. A newer version at worldcups.ai is non-commercial only, so do not use that one.

## Football: transfermarkt-datasets (not checked)

Its README says collection stopped in July 2026 with no date to resume. There are no games after 6 July 2026, and 2026-27 squads are not covered. A weekly football refresh is not possible from it right now.

The data is scraped from Transfermarkt. The licence and Transfermarkt's own terms still need to be read before relying on it, above all for commercial use.

## What is blocked until the remaining sources are checked

- NBA before 2021-22, and NBA career totals
- All club football, including Champions League finals
- All awards and finals questions
- Fame scores, which need Wikipedia pageviews. Without them there is no rarity scoring.
