# Data sources

Checked 28 December 2026. Numbers come from `pipeline/coverage.py`, which writes `coverage.json`. To repeat:

```
pipeline/download.sh
python3 -I pipeline/check_wikidata.py .data
python3 -I pipeline/coverage.py .data coverage.json
```

A season counts as complete only if every game played is there and the numbers add up. "Since X" means every season from X on is complete.

## Summary

| Source | Used for | Licence | State |
|---|---|---|---|
| nflverse-data | NFL | CC BY 4.0 | Checked, good |
| hoopR-nba-data | NBA | CC BY 4.0, built from ESPN | Checked, too many gaps to use alone |
| Fjelstul World Cup Database | Men's World Cup | CC BY-SA 4.0 | Checked, good, stops at 2022 |
| transfermarkt-datasets | Club football | Reported as CC0, not confirmed | **Data not checked, licence risk** |
| NBA box scores back to 1946 (`nba_api` or Kaggle) | NBA | Not confirmed | **Could not download** |
| Wikidata | Awards, finals | CC0 (as far as I know) | Partly checked, has gaps |
| Wikipedia | Award lists, fame scores | CC BY-SA (as far as I know) | **Refused our requests** |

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

## NBA back to 1946: not downloaded

- **stats.nba.com** (what `nba_api` calls) did not answer from this cloud server. One attempt, timed out after 25 seconds.
- **Kaggle** answered every request with "too many requests", even after waiting as long as it asked. Signing in with a free API key may fix this.
- **Terms:** a search summary of the NBA.com terms says they bar reusing material for commercial purposes. The terms have an "NBA Statistics" section that could not be read. Read it before launch: https://www.nba.com/termsofuse

## Football: transfermarkt-datasets (data not checked)

- **Updates have stopped.** Its README says collection stopped in July 2026 with no date to resume. No games after 6 July 2026, and no 2026-27 squads. A weekly refresh is not possible from it right now.
- **Licence risk.** Third-party listings show the project as CC0, but that covers the project's packaging. The data is scraped from Transfermarkt. In a 2018 mailing list thread, a reply quoted from Transfermarkt said the data is copyrighted under German law with no licence, and that they block bots: https://stat.ethz.ch/pipermail/r-package-devel/2018q1/002405.html
- Transfermarkt's current terms could not be opened from here.

## Awards and finals: Wikidata

| Set | Result |
|---|---|
| NBA MVP | Missing 1975, 1978 and 2023 |
| NBA Finals MVP | Missing 1977, 1979, 1981, 2007, 2008, 2016, 2020, 2021 and 2024 |
| European Cup and Champions League finals, players | A believable number of players for every final from 1956 to 2024 except 1973, which lists 48. 2025 and 2026 are filed differently and were not picked up. |

Only the number of players was checked for the finals, not the names. Wikidata cannot be the only source for any award: leaving out a real Finals MVP breaks rule 1. Each list needs a second source.

## What is blocked until the remaining sources are checked

- NBA before 2021-22, and NBA career totals
- All club football, including Champions League finals
- All awards and finals questions
- Fame scores, which need Wikipedia pageviews. Without them there is no rarity scoring.

## Added on 28 December 2026

| Source | Used for | Licence | Notes |
|---|---|---|---|
| [openfootball/worldcup.json](https://github.com/openfootball/worldcup.json) | 2026 men's World Cup: line-ups, substitutions, goals, squads | CC0 1.0 | All 104 matches. Every goal list matches the final score. 356 squad players linked to earlier World Cups by birthday and name. |
| [shufinskiy/nba_data](https://github.com/shufinskiy/nba_data) | Finding and rebuilding NBA games that the box scores lack or get wrong, 1996-97 to 2020-21 | Apache 2.0 on the repository; the play-by-play comes from stats.nba.com | The NBA's own terms still could not be read, so check this before the game makes money. |

**NBA coverage now:** every regular season and playoff game from 1996-97 to 27 December 2026 (38,463 games). 154 games were
missing or had a wrong total and are rebuilt from play-by-play. Two of those stay one point out against the final score
(archive games 21000930 and 21300215). 33 Chicago box score rows from 2025-26 had no player; the play-by-play
names the player or shows they did not play. NBA Cup finals are left out of regular season prompts.

**Still missing:** NBA player games before 1996-97, NFL player games before 1999, and club football.

## Sound effects

`preview/sfx.mp3` is packed by `preview/build_sfx.cjs`. Every clip is CC0 1.0.

| Clips | Pack | Taken from |
|---|---|---|
| Splashes, plunge, bubbles, bubble loop | 40 CC0 water, splash and slime SFX | [CC0-Public-Domain-Sounds](https://github.com/lavenderdotpet/CC0-Public-Domain-Sounds) |
| Water entry, water exit, underwater loop | Warfork CC0 assets, Team Forbidden | same |
| Lapping water loop, gong | 100 CC0 SFX, volumes 1 and 2 | same |
| Bell, low thud | Kenney Impact Sounds | same |
| Stadium crowd, arena buzzer | SoundKit by Soundza | [free-sfx-library](https://github.com/Robj1925/free-sfx-library) |
| Deep hum | A few ambient sounds, garsipal | same |

## Added for the wider question mix

| Source | Used for | Licence | Notes |
|---|---|---|---|
| nflverse games.csv | Head coaches and starting quarterbacks, every game since 1999 | CC BY 4.0 | No blanks in 7,515 games. "Jim Mora" is two people, split by team. |
| hoopR player_core and draft | NBA colleges, birthplaces, draft picks since 2003 | CC BY 4.0, built from ESPN | The birthplace country is blank for about 1,200 players, so Wikidata fills it. The college is the last one attended. |
| [Wikidata](https://www.wikidata.org), query in `pipeline/birthplaces.rq` | Birthplaces of NBA players | CC0 | Three towns were matched to a namesake abroad, and a few players had no country in either source. These are set by hand in `KNOWN` in `build_bank.py`. |
| NBA play-by-play (listed above) | Whether a player with no recorded minutes got on the court | As above | Written to `nba_seen.csv` by `fill_nba.py`. |

World Cup managers stop at 2022 because the 2026 files do not name them. Those prompts say so.
2026 matches with no bookings listed are read as having no cards: the file never holds an empty list.

NFL touchdowns are checked against every final score since 2001 (13,994 team scores). One was missing from the weekly file: Otis Amey's punt return in Week 1, 2005. It is added in `build_bank.py` from the nflverse play-by-play.
