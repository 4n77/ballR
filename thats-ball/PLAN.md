# that's ball! build plan

A sports trivia dive. Open-ended prompt, typed answer, and the rarer the correct answer, the deeper you sink.

## Naming

The game is called **that's ball!**. It replaces the working title everywhere: UI, share text, code and URLs.

| Where | Text |
|---|---|
| Name in the UI | that's ball! |
| Folder and package name | `thats-ball` |
| Top tier (100 points) | That's Ball! |
| Share header | `THAT'S BALL! NBA #12` |

## Where it lives

Everything sits in `thats-ball/`. The existing runthestats app in the rest of this repo is not touched, and shares no code, dependencies or workflows with it.

```
thats-ball/
  PLAN.md  DATA_SOURCES.md  coverage.json
  pipeline/          Python: download, check, build, load to Postgres
  web/               Next.js app (phase 2 on)
    src/engine/      shared interface: spec, compile, render, matcher, rarity
    src/sports/nfl/  src/sports/nba/  src/sports/football/
```

A sport module exports its stats, templates, definitions and team list. Nothing in one sport imports another. A new sport is a new folder plus one line in the registry.

## The rules that win any conflict

1. Every correct answer is accepted. Answers come from a query, never a hand-written or capped list.
2. A user never sees the same question twice, except archive dailies.
3. No question the data cannot fully answer. The generator only reads `coverage.json` rows marked `ready`.

## How a question works

One JSON spec goes through two functions: `render(spec)` gives the text and `compile(spec)` gives a parameterised query. The ID is a hash of the normalised spec. A second hash of the sorted answer IDs removes near duplicates and stops reworded repeats.

"Since X" comes from the coverage file, never from the template author. If a competition's data stops early, the text says "up to Y".

## Definitions

- **Played for**: at least one official appearance. NFL can only prove this from 2013 (see DATA_SOURCES.md).
- **Won a final**: appeared in the final for the winning team. "In the matchday squad" is a separate template.
- Every stat question says whether playoffs are included.
- Shootout goals never count as goals.
- NFL seasons use the starting year. NBA and football use 2015-16.
- NBA Cup finals do not count as regular season games.
- **Franchise moves** (proposed): a question uses the team name of the time. Seattle SuperSonics and Oklahoma City Thunder are separate answers. The NFL stats files use today's code for every season (2008 Raiders appear as LV), so the pipeline has to restore the old names.

## Phases and the check that ends each one

| # | Phase | Done when |
|---|---|---|
| 1 | Data check | Coverage measured, licences written up, **owner has approved** |
| 2 | NBA end to end, 5 templates | Known-answer tests pass and a full dive can be played |
| 3 | Question engine, all NBA templates | 10,000 random questions valid, 20,000 prompts with no repeat, real count reported |
| 4 | NFL and football, then All Sports | Same checks for each sport, mix rule holds |
| 5 | Daily with archive, Endless, Practice | A year of dailies with no repeats, refresh resumes, answers never leak |
| 6 | Design | Works at 375 px with the keyboard open, reduced motion respected |
| 7 | Accounts, Dive Log, leaderboards | Guest history merges on sign up |
| 8 | Full test run and deploy guide | Every test in section 10 of the brief passes |

If the real question count is under 1,000,000, the report prints the real number and what would lift it.
