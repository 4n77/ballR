import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Num, PANEL } from "@/components/ui";
import { cn } from "@/lib/cn";
import { leagueProfiles, marketHistory, type TeamProfile } from "@/data/soccer/analysis";
import type { MatchModel, Outcome } from "@/data/soccer/markets";
import type { SoccerWorld } from "@/data/soccer/world";
import type { RawFixture } from "@/data/soccer/types";
import { Crest, Face, clubName, useOdds } from "../common";
import { label as injLabel } from "../player/Sections";
import { ImpactCard } from "@/features/common/ImpactCard";
import { soccerImpact } from "@/data/soccer/impact";
import { ChanceBar, Compare, HOME_C, AWAY_C, PanelHead, pctS } from "./parts";
import { ShotMap } from "./ShotMap";
import { SoccerBoxSheet, findMatch } from "../BoxSheet";

/** Everything about the match that isn't a price: numbers with hit rates, goals, head to head, style, shots, team news, form. */
export function Overview({ w, f, m, onTab }: { w: SoccerWorld; f: RawFixture; m: MatchModel; onTab: (t: string) => void }) {
  const profiles = useMemo(() => leagueProfiles(w, f.l), [w, f.l]);
  const ph = profiles.get(f.h);
  const pa = profiles.get(f.a);
  return (
    <div className="space-y-3 px-3">
      <KeyNumbers w={w} f={f} m={m} />
      {/* Two independent columns, so a short panel never leaves a hole beside a tall one. */}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-3">
          {ph && pa && <GoalsPanel w={w} f={f} ph={ph} pa={pa} />}
          <NewsSummary w={w} f={f} onMore={() => onTab("news")} />
        </div>
        <div className="space-y-3">
          {ph && pa && <StylePanel w={w} f={f} ph={ph} pa={pa} />}
          <Table w={w} f={f} />
        </div>
      </div>
      <FormStrip w={w} f={f} onMore={() => onTab("form")} />
    </div>
  );
}

/** Injuries with the club's record with and without each player, both sides next to each other on wide screens. */
export function NewsTab({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  return <div className="px-3"><TeamNews w={w} f={f} /></div>;
}

/** Head to head, the shot map and each side's recent results. */
export function FormTab({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  return (
    <div className="space-y-3 px-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 [&>*]:min-w-0">
        {[f.h, f.a].map((t) => <TeamForm key={t} w={w} team={t} home={t === f.h} />)}
      </div>
      <H2H w={w} f={f} />
      <ShotMap w={w} f={f} />
    </div>
  );
}

/** Who's out, key players first, one line each with how the side did without them. */
function NewsSummary({ w, f, onMore }: { w: SoccerWorld; f: RawFixture; onMore: () => void }) {
  const rank = { key: 0, rotation: 1, minor: 2 } as const;
  const sides = [f.h, f.a].map((team) => {
    const list = [...(w.squad.get(team) ?? [])].map((id) => w.players.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p && p.team === team && (!!p.inj || !!f.lineup?.out.includes(p.id)))
      .map((p) => ({ p, imp: soccerImpact(w, team, p.id) }))
      .sort((a, b) => (a.imp ? rank[a.imp.role.tier] : 3) - (b.imp ? rank[b.imp.role.tier] : 3) || (b.imp?.role.min ?? 0) - (a.imp?.role.min ?? 0));
    return { team, list };
  });
  return (
    <section className={PANEL}>
      <PanelHead title="Team news" note="Who's out and how each side did without them." />
      {sides.map(({ team, list }, i) => (
        <div key={team} className="border-b border-line px-3.5 py-2 last:border-b-0">
          <div className="mb-1 flex items-center gap-1.5 text-xs" style={{ color: i ? AWAY_C : HOME_C }}>
            <Crest w={w} id={team} size={14} /> {clubName(w.teams.get(team)?.name ?? "")} <span className="text-ink-3">· {list.length} out</span>
          </div>
          {list.length === 0 ? <p className="text-xs text-ink-3">Nobody listed out.</p> : (
            <ul className="space-y-1">
              {list.slice(0, 3).map(({ p, imp }) => {
                const dm = imp && imp.without.n ? imp.without.margin - imp.with.margin : null;
                return (
                  <li key={p.id} className="flex items-center gap-2 text-xs">
                    <Face w={w} id={p.id} size={22} />
                    <span className="min-w-0 flex-1 truncate text-ink">{p.short} <span className="text-ink-3">{p.pos}</span></span>
                    {imp && imp.role.tier !== "minor" && <span className={cn("rounded-[3px] px-1 text-[9px] uppercase", imp.role.tier === "key" ? "bg-neg-soft text-neg" : "bg-yellow-soft text-yellow")}>{imp.role.tier === "key" ? "Key" : "Rotation"}</span>}
                    {dm != null && imp!.role.tier !== "minor" ? (
                      <span className={cn("w-24 text-right text-[10px]", dm <= -0.3 ? "text-neg" : dm >= 0.3 ? "text-pos" : "text-ink-3")}>
                        w/o <Num>{`${dm > 0 ? "+" : ""}${dm.toFixed(1)}`}</Num> GD/g
                      </span>
                    ) : <span className="w-28 truncate text-right text-[10px] text-ink-3" title={p.inj ? injLabel(p.inj) : undefined}>{p.inj ? injLabel(p.inj).split(/[,:]/)[0] : "Left out"}</span>}
                  </li>
                );
              })}
              {list.length > 3 && <li className="text-[10px] text-ink-3">+{list.length - 3} more</li>}
            </ul>
          )}
        </div>
      ))}
      <button onClick={onMore} className="w-full border-t border-line py-2 text-xs text-ink-2 hover:bg-card-2 hover:text-ink">Full team news with and without</button>
    </section>
  );
}

/** Last five for each side as coloured boxes, linking to the Form tab. */
function FormStrip({ w, f, onMore }: { w: SoccerWorld; f: RawFixture; onMore: () => void }) {
  const last = (team: number) => (w.byTeam.get(team) ?? []).slice(0, 5).map((x) => {
    const [a, b] = x.h === team ? x.s : [x.s[1], x.s[0]];
    return { id: x.id, r: a > b ? "W" : a < b ? "L" : "D", s: `${a}-${b}`, opp: x.h === team ? x.a : x.h };
  });
  const CLS = { W: "bg-pos-soft text-pos", L: "bg-neg-soft text-neg", D: "bg-card-3 text-ink-2" } as const;
  return (
    <button onClick={onMore} className={cn(PANEL, "grid w-full grid-cols-1 gap-2 px-3.5 py-3 text-left hover:border-line-2 sm:grid-cols-2")}>
      {[f.h, f.a].map((t, i) => (
        <span key={t} className="flex items-center gap-2">
          <Crest w={w} id={t} size={16} />
          <span className="w-20 truncate text-xs" style={{ color: i ? AWAY_C : HOME_C }}>{clubName(w.teams.get(t)?.name ?? "")}</span>
          <span className="flex gap-1">
            {last(t).map((g) => (
              <span key={g.id} title={`${g.s} v ${clubName(w.teams.get(g.opp)?.name ?? "")}`} className={cn("inline-flex h-5 w-5 items-center justify-center rounded text-[10px]", CLS[g.r as "W"])}>{g.r}</span>
            ))}
          </span>
          <span className="ml-auto text-[10px] text-ink-3 sm:hidden">{i === 0 ? "Form, H2H, shots" : ""}</span>
        </span>
      ))}
    </button>
  );
}

const find = (m: MatchModel, id: string, key: string) => m.markets.find((x) => x.id === id)?.outcomes.find((o) => o.key === key);

/** Headline numbers, each with the model's chance, the best real price, and how often it happened in both sides' games. */
function KeyNumbers({ w, f, m }: { w: SoccerWorld; f: RawFixture; m: MatchModel }) {
  const tiles: { title: string; big: string; o?: Outcome; market: string; label: string; line?: number }[] = [
    { title: "Goals", big: (m.lh + m.la).toFixed(1), o: find(m, "goals", "over@2.5"), market: "goals", label: "Over 2.5", line: 2.5 },
    { title: "Both score", big: pctS(find(m, "btts", "yes")?.p ?? 0), o: find(m, "btts", "yes"), market: "btts", label: "Yes" },
    { title: "Corners", big: (m.ch + m.ca).toFixed(1), o: find(m, "corners", "over@9.5"), market: "corners", label: "Over 9.5", line: 9.5 },
    { title: "Yellow cards", big: (m.yh + m.ya).toFixed(1), o: find(m, "cards", "over@3.5"), market: "cards", label: "Over 3.5", line: 3.5 },
    { title: "Penalty", big: pctS(m.pen), o: find(m, "pen", "yes"), market: "pen", label: "Awarded" },
    { title: "First half", big: pctS(find(m, "1hgoals", "over@0.5")?.p ?? 0), o: find(m, "1hgoals", "over@0.5"), market: "1hgoals", label: "Over 0.5", line: 0.5 },
  ];
  const odds = useOdds();
  return (
    <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {tiles.map((t) => {
        const key = t.o?.key ?? "yes";
        const hh = marketHistory(w, f.h, true, t.market, key, t.line);
        const ha = marketHistory(w, f.a, false, t.market, key, t.line);
        const hist = hh && ha ? (hh[0] + ha[0]) / (hh[1] + ha[1]) : null;
        return (
          <div key={t.title} className="rounded-xl border border-line bg-card p-3">
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-[11px] text-ink-3">{t.title}</span>
              <Num className="text-lg leading-none text-ink">{t.big}</Num>
            </div>
            {t.o && (
              <>
                <div className="mt-2 flex items-baseline justify-between text-xs">
                  <span className="text-ink-2">{t.label}</span>
                  <Num className="text-ink">{pctS(t.o.p)}</Num>
                </div>
                <ChanceBar p={t.o.p} className="mt-1" />
                <div className="mt-1.5 flex items-baseline justify-between text-[10px] text-ink-3">
                  <span>{hist != null ? <>Hit <Num className={hist >= t.o.p + 0.08 ? "text-pos" : hist <= t.o.p - 0.08 ? "text-neg" : "text-ink-2"}>{pctS(hist)}</Num></> : "\u00a0"}</span>
                  <span>{t.o.book ? <><Num className={t.o.book.best > t.o.fair ? "text-pos" : "text-ink-2"}>{odds(t.o.book.best)}</Num></> : <>fair <Num>{odds(t.o.fair)}</Num></>}</span>
                </div>
              </>
            )}
          </div>
        );
      })}
      <p className="col-span-full -mt-0.5 text-[10px] text-ink-3">Big number: expected in this match. Bar: the model's chance. Hit: how often it landed in both teams' games this season, green when well above the model and red when well below. Price: best bookmaker, green when above fair.</p>
    </section>
  );
}

/** How many each side scores and gives up, at the venue they play this one, ranked in the league. */
function GoalsPanel({ w, f, ph, pa }: { w: SoccerWorld; f: RawFixture; ph: TeamProfile; pa: TeamProfile }) {
  const rows: { k: string; label: string; better: "high" | "low"; fmt?: "pct" | "int" | "dec" }[] = [
    { k: "gf", label: "Scored a game", better: "high" },
    { k: "ga", label: "Conceded a game", better: "low" },
    { k: "xgf", label: "xG for", better: "high" },
    { k: "xga", label: "xG against", better: "low" },
    { k: "sota", label: "On target faced", better: "low" },
    { k: "g1h", label: "Conceded in 1st half", better: "low" },
    { k: "cs", label: "Clean sheets", better: "high", fmt: "pct" },
    { k: "fts", label: "Failed to score", better: "low", fmt: "pct" },
    { k: "o25", label: "Over 2.5 in their games", better: "high", fmt: "pct" },
    { k: "btts", label: "Both scored", better: "high", fmt: "pct" },
  ];
  return (
    <section className={PANEL}>
      <PanelHead title="Goals for and against" note={`Season in ${w.league.get(f.l)?.name}. Small number: league rank, 1st is most. Green is good for that side.`} right={<VenueKey w={w} f={f} />} />
      <div className="px-3.5 py-2">
        {rows.map((r) => {
          const a = ph.stats[r.k], b = pa.stats[r.k];
          return <Compare key={r.k} label={r.label} a={a?.value ?? null} b={b?.value ?? null} ra={a && [a.rank, a.n]} rb={b && [b.rank, b.n]} fmt={r.fmt} better={r.better} />;
        })}
      </div>
      <div className="grid grid-cols-2 gap-px border-t border-line bg-line text-center text-[11px]">
        <div className="bg-card px-2 py-2 text-ink-3">At home: <Num className="text-ink">{(ph.home.gf ?? 0).toFixed(2)}</Num> scored, <Num className="text-ink">{(ph.home.ga ?? 0).toFixed(2)}</Num> conceded</div>
        <div className="bg-card px-2 py-2 text-ink-3">Away: <Num className="text-ink">{(pa.away.gf ?? 0).toFixed(2)}</Num> scored, <Num className="text-ink">{(pa.away.ga ?? 0).toFixed(2)}</Num> conceded</div>
      </div>
    </section>
  );
}

function VenueKey({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  return (
    <span className="flex shrink-0 items-center gap-2 text-[10px] text-ink-3">
      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: HOME_C }} /><Crest w={w} id={f.h} size={14} /></span>
      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: AWAY_C }} /><Crest w={w} id={f.a} size={14} /></span>
    </span>
  );
}

function H2H({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  const h = f.h2h;
  // This season's meetings from our own data cover cups where the feed's list does not.
  const name = (id: number) => clubName(w.teams.get(id)?.name ?? "");
  if (!h) {
    const met = (w.byTeam.get(f.h) ?? []).filter((m) => m.h === f.a || m.a === f.a);
    return (
      <section className={PANEL}>
        <PanelHead title="Head to head" note={met.length ? "This season" : "No meetings in the data yet. Full history arrives with the next data refresh."} />
        {met.length > 0 && <Meetings w={w} f={f} list={met.map((m) => [m.t, m.h, m.a, m.s[0], m.s[1]])} />}
      </section>
    );
  }
  const [hw, d, aw] = h.w;
  return (
    <section className={PANEL}>
      <PanelHead title="Head to head" note={`${h.n} meetings on record, ${((h.g[0] + h.g[1]) / h.n).toFixed(1)} goals a game.`} right={<VenueKey w={w} f={f} />} />
      <div className="px-3.5 pt-3">
        <div className="flex h-7 overflow-hidden rounded-md text-[11px]">
          {[[hw, HOME_C, name(f.h)], [d, "var(--card-3)", "Draw"], [aw, AWAY_C, name(f.a)]].map(([n, c, l]) => Number(n) > 0 && (
            <span key={String(l)} className="flex items-center justify-center px-1.5 text-bg" style={{ width: `${(Number(n) / h.n) * 100}%`, background: String(c), color: c === "var(--card-3)" ? "var(--text)" : undefined }}>
              <Num>{String(n)}</Num>
            </span>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-ink-3">
          <span>{name(f.h)} wins</span><span>Draws</span><span>{name(f.a)} wins</span>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 text-center text-[11px] text-ink-3">
          <span>Goals <Num className="text-ink">{String(h.g[0])}</Num></span>
          <span>Goals <Num className="text-ink">{String(h.g[1])}</Num></span>
        </div>
      </div>
      <Meetings w={w} f={f} list={h.recent} />
    </section>
  );
}

function Meetings({ w, f, list }: { w: SoccerWorld; f: RawFixture; list: [number, number, number, number, number][] }) {
  const [open, setOpen] = useState<number | null>(null);
  const over = list.filter((r) => r[3] + r[4] > 2.5).length;
  const btts = list.filter((r) => r[3] > 0 && r[4] > 0).length;
  return (
    <>
      <ul className="mt-2 border-t border-line">
        {list.map(([t, h, a, hs, as]) => {
          const winner = hs > as ? h : as > hs ? a : null;
          const col = winner === f.h ? HOME_C : winner === f.a ? AWAY_C : "var(--text-3)";
          return (
            <li key={`${t}${h}`} onClick={() => { const m = findMatch(w, t, h, a); if (m) setOpen(m.id); }}
              className={cn("grid grid-cols-[52px_1fr_auto_1fr] items-center gap-2 px-3.5 py-1.5 text-xs", findMatch(w, t, h, a) && "cursor-pointer hover:bg-card-2")}>
              <span className="text-ink-3">{new Date(t * 1000).toLocaleDateString("en-AU", { month: "short", year: "2-digit" })}</span>
              <span className="flex min-w-0 items-center justify-end gap-1.5 truncate text-right text-ink-2">{clubName(w.teams.get(h)?.name ?? "")}<Crest w={w} id={h} size={14} /></span>
              <span className="rounded-[4px] px-1.5 py-0.5 text-center text-ink" style={{ boxShadow: `inset 0 -2px 0 ${col}` }}><Num>{`${hs}-${as}`}</Num></span>
              <span className="flex min-w-0 items-center gap-1.5 truncate text-ink-2"><Crest w={w} id={a} size={14} />{clubName(w.teams.get(a)?.name ?? "")}</span>
            </li>
          );
        })}
      </ul>
      {open != null && <SoccerBoxSheet w={w} matchId={open} team={f.h} onClose={() => setOpen(null)} />}
      {list.length > 0 && (
        <p className="border-t border-line px-3.5 py-2 text-[11px] text-ink-3">
          Last {list.length}: over 2.5 in <Num className="text-ink">{`${over}/${list.length}`}</Num>, both scored in <Num className="text-ink">{`${btts}/${list.length}`}</Num>.
        </p>
      )}
    </>
  );
}

/** How each side plays, with league ranks, and plain tags from where they sit in the league. */
function StylePanel({ w, f, ph, pa }: { w: SoccerWorld; f: RawFixture; ph: TeamProfile; pa: TeamProfile }) {
  const rows: { k: string; better: "high" | "low"; fmt?: "pct" | "int" | "dec" }[] = [
    { k: "poss", better: "high", fmt: "pct" }, { k: "passes", better: "high", fmt: "int" }, { k: "passPct", better: "high", fmt: "pct" },
    { k: "long", better: "high" }, { k: "crosses", better: "high" }, { k: "f3", better: "high", fmt: "int" }, { k: "touches", better: "high" },
    { k: "big", better: "high" }, { k: "bigA", better: "low" }, { k: "boxShare", better: "high", fmt: "pct" }, { k: "shf", better: "high" }, { k: "sha", better: "low" },
    { k: "cf", better: "high" }, { k: "def", better: "high" }, { k: "dribbles", better: "high" }, { k: "aerial", better: "high", fmt: "pct" },
    { k: "fouls", better: "low" }, { k: "yf", better: "low" },
  ];
  const have = rows.filter((r) => ph.stats[r.k] || pa.stats[r.k]);
  return (
    <section className={PANEL}>
      <PanelHead title="Style of play" note={ph.style || pa.style ? "Per game this season, small number is the league rank (1st is most)." : "Possession and passing arrive with the next data refresh. Shots, corners and cards below."} right={<VenueKey w={w} f={f} />} />
      <div className="grid grid-cols-2 gap-2 border-b border-line px-3.5 py-2.5">
        {[ph, pa].map((p, i) => (
          <div key={p.team} className={cn("flex flex-wrap content-start items-start gap-1", i === 1 && "justify-end")}>
            {p.tags.length ? p.tags.map((t) => (
              <span key={t} className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: `color-mix(in srgb, ${i ? AWAY_C : HOME_C} 16%, transparent)`, color: i ? AWAY_C : HOME_C }}>{t}</span>
            )) : <span className="text-[10px] text-ink-3">No stand-out traits</span>}
          </div>
        ))}
      </div>
      <div className="px-3.5 py-2">
        {have.map((r) => {
          const a = ph.stats[r.k], b = pa.stats[r.k];
          return <Compare key={r.k} label={(a ?? b).label} a={a?.value ?? null} b={b?.value ?? null} ra={a && [a.rank, a.n]} rb={b && [b.rank, b.n]} fmt={r.fmt} better={r.better} />;
        })}
      </div>
    </section>
  );
}

/** Injured and doubtful players on both sides, and the lineups when published. */
function TeamNews({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  const rank = { key: 0, rotation: 1, minor: 2 } as const;
  const out = (team: number) => [...(w.squad.get(team) ?? [])].map((id) => w.players.get(id))
    .filter((p): p is NonNullable<typeof p> => !!p && p.team === team && (!!p.inj || !!f.lineup?.out.includes(p.id)))
    .map((p) => ({ p, imp: soccerImpact(w, team, p.id) }))
    .sort((a, b) => (a.imp ? rank[a.imp.role.tier] : 3) - (b.imp ? rank[b.imp.role.tier] : 3) || (b.imp?.role.min ?? 0) - (a.imp?.role.min ?? 0));
  const lineup = f.lineup ? (f.lineup.st === "confirmed" ? "Confirmed lineups are in" : "Lineups are predicted") : "No lineups yet";
  return (
    <section className={PANEL}>
      <PanelHead title="Injuries and team news" note={`${lineup}. The club with and without each player this season; key players open.`} />
      <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-line">
      {[f.h, f.a].map((t, i) => {
        const list = out(t);
        return (
          <div key={t} className="border-b border-line last:border-b-0 lg:border-b-0">
            <div className="flex items-center gap-1.5 bg-card-2 px-4 py-1.5 text-xs" style={{ color: i ? AWAY_C : HOME_C }}><Crest w={w} id={t} size={16} /> {clubName(w.teams.get(t)?.name ?? "")} <span className="text-ink-3">· {list.length} out</span></div>
            {list.length ? list.slice(0, 10).map(({ p, imp }) => {
              const status = <span className="text-neg">{p.inj ? injLabel(p.inj) : "Left out of the lineup"}</span>;
              const name = <Link to={`/soccer/player/${p.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{p.name} <span className="text-ink-3">{p.pos}</span></Link>;
              return imp ? (
                <ImpactCard key={p.id} face={<Face w={w} id={p.id} size={34} />} name={name} status={status} impact={imp} unit="goals" mateName={(m) => w.players.get(Number(m))?.short ?? m} />
              ) : (
                <div key={p.id} className="flex items-center gap-2.5 border-b border-line px-4 py-2 last:border-b-0">
                  <Face w={w} id={p.id} size={28} /><span className="min-w-0 flex-1 truncate text-xs text-ink">{name}</span>{status}
                </div>
              );
            }) : <p className="px-4 py-2 text-xs text-ink-3">Nobody listed out.</p>}
          </div>
        );
      })}
      </div>
    </section>
  );
}

/** The league table around both sides. */
function Table({ w, f }: { w: SoccerWorld; f: RawFixture }) {
  const rows = w.standings[f.l];
  if (!rows?.length) return null;
  const ix = rows.map((r, i) => (r[0] === f.h || r[0] === f.a ? i : -1)).filter((i) => i >= 0);
  const show = new Set<number>();
  for (const i of ix) for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < rows.length) show.add(k);
  const list = [...show].sort((a, b) => a - b);
  return (
    <section className={PANEL}>
      <PanelHead title="Table" note={w.league.get(f.l)?.name} />
      <table className="w-full text-xs">
        <thead><tr className="text-[10px] text-ink-3"><th className="py-1.5 pl-3.5 text-left font-normal">#</th><th className="text-left font-normal">Team</th><th className="text-right font-normal">P</th><th className="text-right font-normal">GD</th><th className="text-right font-normal">xGD</th><th className="pr-3.5 text-right font-normal">Pts</th></tr></thead>
        <tbody>
          {list.map((i, j) => {
            const r = rows[i];
            const me = r[0] === f.h ? HOME_C : r[0] === f.a ? AWAY_C : null;
            return (
              <tr key={r[0]} className={cn("border-t border-line", j > 0 && i - list[j - 1] > 1 && "border-t-2 border-dashed")} style={me ? { background: `color-mix(in srgb, ${me} 10%, transparent)` } : undefined}>
                <td className="py-1.5 pl-3.5 text-ink-3"><Num>{String(r[1])}</Num></td>
                <td><span className="flex items-center gap-1.5"><Crest w={w} id={r[0]} size={14} /><span className={cn("truncate", me ? "text-ink" : "text-ink-2")}>{clubName(w.teams.get(r[0])?.name ?? "")}</span></span></td>
                <td className="text-right text-ink-3"><Num>{String(r[2])}</Num></td>
                <td className="text-right text-ink-2"><Num>{`${r[6] - r[7] > 0 ? "+" : ""}${r[6] - r[7]}`}</Num></td>
                <td className="text-right text-ink-3"><Num>{`${r[9] - r[10] > 0 ? "+" : ""}${(r[9] - r[10]).toFixed(1)}`}</Num></td>
                <td className="pr-3.5 text-right text-ink"><Num>{String(r[8])}</Num></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Last ten: results, and goals for and against per game as bars. */
export function TeamForm({ w, team, home }: { w: SoccerWorld; team: number; home: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const ms = (w.byTeam.get(team) ?? []).slice(0, 10);
  const col = home ? HOME_C : AWAY_C;
  const top = Math.max(3, ...ms.map((m) => Math.max(m.s[0], m.s[1])));
  return (
    <section className={PANEL}>
      <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
        <Crest w={w} id={team} size={22} />
        <span className="text-sm" style={{ color: col }}>{clubName(w.teams.get(team)?.name ?? "")}</span>
        <span className="ml-auto text-[11px] text-ink-3">Last {ms.length}</span>
      </header>
      <div className="flex items-end gap-1 px-3.5 pt-3" style={{ height: 96 }}>
        {ms.slice().reverse().map((m) => {
          const h = m.h === team;
          const gf = h ? m.s[0] : m.s[1], ga = h ? m.s[1] : m.s[0];
          const r = gf > ga ? "W" : gf === ga ? "D" : "L";
          return (
            <div key={m.id} onClick={() => setOpen(m.id)} className="flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-0.5 hover:opacity-80" title={`${gf}-${ga} ${h ? "v" : "@"} ${clubName(w.teams.get(h ? m.a : m.h)?.name ?? "")}`}>
              <div className="flex w-full items-end justify-center gap-px" style={{ height: 60 }}>
                <span className="w-1/2 max-w-[10px] rounded-t-[2px]" style={{ height: `${(gf / top) * 100}%`, minHeight: 2, background: col }} />
                <span className="w-1/2 max-w-[10px] rounded-t-[2px] bg-neg/70" style={{ height: `${(ga / top) * 100}%`, minHeight: 2 }} />
              </div>
              <span className={cn("flex h-4 w-4 items-center justify-center rounded-[3px] text-[9px]", r === "W" ? "bg-pos-soft text-pos" : r === "L" ? "bg-neg-soft text-neg" : "bg-card-3 text-ink-2")}>{r}</span>
              <Crest w={w} id={h ? m.a : m.h} size={12} />
            </div>
          );
        })}
      </div>
      {open != null && <SoccerBoxSheet w={w} matchId={open} team={team} onClose={() => setOpen(null)} />}
      <p className="px-3.5 pt-1.5 pb-2.5 text-[10px] text-ink-3">Bars: goals scored in their colour, conceded in red. Oldest on the left. Tap a match for the box score.</p>
      <ul className="border-t border-line">
        {ms.slice(0, 6).map((m) => {
          const h = m.h === team;
          return (
            <li key={m.id} onClick={() => setOpen(m.id)} className="flex cursor-pointer items-center gap-2 px-3.5 py-1.5 text-xs hover:bg-card-2">
              <span className="w-12 text-ink-3">{new Date(m.t * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span>
              <span className="text-ink-3">{h ? "v" : "@"}</span>
              <Crest w={w} id={h ? m.a : m.h} size={16} />
              <span className="min-w-0 flex-1 truncate text-ink-2">{clubName(w.teams.get(h ? m.a : m.h)?.name ?? "")}</span>
              <span className="text-[10px] text-ink-3">{w.league.get(m.l)?.name.replace(/^UEFA /, "")}</span>
              <Num className="text-ink">{`${h ? m.s[0] : m.s[1]}-${h ? m.s[1] : m.s[0]}`}</Num>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

