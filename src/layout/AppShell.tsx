import { Rts } from "@/features/rts/Rts";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { SportId } from "@/data/types";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { GlobalSearch } from "@/features/players/GlobalSearch";
import { Bookmark, Users, ChevronDown, House, Radio, Shield, LayoutList, Moon, Settings, Timer, Trophy, UserSearch, Star, Sun } from "lucide-react";
import { useEffect, useLayoutEffect } from "react";
import { Logo } from "./Logo";
import { SportPicker } from "./SportPicker";
import { useSettings } from "@/store/settings";
import { useBets } from "@/store/bets";
import { useFavourites } from "@/store/favourites";
import { useUi } from "@/store/ui";
import { SPORTS } from "@/data/sports";
import { SportLogo } from "@/components/SportLogo";
import { IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";

type NavItem = { to: string; label: string; icon: typeof House; end?: boolean };

/** The same last tab in every sport: bookmarks from all sports and followed players. */
const BOOKMARKS: NavItem = { to: "/saved", label: "Bookmarks", icon: Bookmark, end: false };

const NAV: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/props", label: "Props", icon: LayoutList },
  { to: "/players", label: "Players", icon: UserSearch },
  BOOKMARKS,
];
const basketballNav = (sport: string): NavItem[] => [...NAV.slice(0, 2), { to: `/${sport}/dvp`, label: "DvP", icon: Shield, end: false }, ...NAV.slice(2)];

const SOCCER_NAV: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/props", label: "Edges", icon: LayoutList },
  { to: "/soccer/live", label: "Live", icon: Radio },
  { to: "/soccer/dvp", label: "DvP", icon: Shield },
  { to: "/players", label: "Players", icon: UserSearch },
  BOOKMARKS,
];
const NHL_NAV: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/nhl/props", label: "Props", icon: Users },
  { to: "/props", label: "Edges", icon: LayoutList },
  { to: "/nhl/dvp", label: "DvP", icon: Shield },
  { to: "/players", label: "Players", icon: UserSearch },
  BOOKMARKS,
];
/** Sports with their own pages; the rest use the NBA layout. */
const RACING_NAV: NavItem[] = [
  { to: "/", label: "Meetings", icon: House, end: true },
  { to: "/props", label: "Next up", icon: Timer },
  { to: "/racing/results", label: "Results", icon: Trophy },
  { to: "/racing/form", label: "In form", icon: Star },
  BOOKMARKS,
];
const DARTS_NAV: NavItem[] = [
  { to: "/", label: "Matches", icon: House, end: true },
  { to: "/darts/props", label: "Props", icon: Users },
  { to: "/props", label: "Edges", icon: LayoutList },
  BOOKMARKS,
];
const OWN_NAV: Partial<Record<string, NavItem[]>> = { soccer: SOCCER_NAV, nhl: NHL_NAV, racing: RACING_NAV, darts: DARTS_NAV };

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSettings((s) => s.theme);
  const toggle = useSettings((s) => s.toggleTheme);
  return (
    <IconButton label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} onClick={toggle} className={className}>
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </IconButton>
  );
}

function SportPill() {
  const sport = useSettings((s) => s.sport);
  const open = useUi((s) => s.open);
  const meta = SPORTS.find((s) => s.id === sport)!;
  return (
    <button
      onClick={() => open("sport")}
      className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-card pr-2.5 pl-2.5 text-sm text-ink transition-colors hover:border-line-2"
      aria-label={`Sport: ${meta.short}. Change sport`}
    >
      <SportLogo sport={meta} size={18} />
      {meta.short}
      <ChevronDown size={14} className="text-ink-3" />
    </button>
  );
}

function SavedCount({ className }: { className?: string }) {
  const n = useBets((s) => s.bets.length) + useFavourites((s) => s.picks.length);
  if (!n) return null;
  return (
    <span className={cn("absolute inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] text-accent-ink", className)}>
      {n}
    </span>
  );
}

export function AppShell() {
  // Boot splash: tell it where the header logo sits, so the mark lands exactly on it.
  useLayoutEffect(() => {
    const splash = document.getElementById("splash");
    const logo = document.querySelector('header a[aria-label="runthestats home"] svg');
    if (!splash || !logo) return;
    const r = logo.getBoundingClientRect();
    splash.style.setProperty("--sp-x", `${r.left + r.width / 2 - window.innerWidth / 2}px`);
    splash.style.setProperty("--sp-y", `${r.top + r.height / 2}px`);
  }, []);
  const theme = useSettings((s) => s.theme);
  const sport = useSettings((s) => s.sport);
  const toast = useUi((s) => s.toast);
  const { pathname } = useLocation();
  const onPlayer = /\/player\//.test(pathname);
  const nav = OWN_NAV[sport] ?? basketballNav(sport);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#000000" : "#f6f5f1");
  }, [theme]);

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  // A shared link to a sport's page switches the header to that sport. Runs only when the address
  // changes: picking a sport while still on another sport's page must not be undone before the move home.
  useEffect(() => {
    const m = /^\/(soccer|nba|nhl|nfl|euroleague|wnba|racing|darts)\//.exec(pathname);
    const st = useSettings.getState();
    if (m && m[1] !== st.sport) st.setSport(m[1] as SportId);
  }, [pathname]);

  return (
    <div className="min-h-dvh bg-bg text-ink">
      {!onPlayer && (
        <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
            <SportPill />
            <div className="flex flex-1 justify-center md:justify-start md:pl-4">
              <NavLink to="/" aria-label="runthestats home"><Logo /></NavLink>
            </div>
            <nav className="hidden items-center gap-1 md:flex">
              {nav.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    cn("relative inline-flex h-9 items-center rounded-md px-3 text-sm transition-colors", isActive ? "bg-card-2 text-ink" : "text-ink-3 hover:text-ink")
                  }
                >
                  {n.label}
                  {n.to === "/saved" && <SavedCount className="-top-1 -right-1" />}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-0.5">
              <GlobalSearch />
              <ThemeToggle />
              <NavLink to="/settings" aria-label="Settings">
                {({ isActive }) => (
                  <span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-card-2", isActive ? "text-ink" : "text-ink-2")}>
                    <Settings size={18} />
                  </span>
                )}
              </NavLink>
            </div>
          </div>
        </header>
      )}

      <main className="mx-auto max-w-6xl pb-28 md:pb-12">
        <ErrorBoundary resetKey={pathname + sport}><Outlet /></ErrorBoundary>
        <footer className="px-4 pt-10 pb-4 text-center text-xs text-ink-3">
          For research purposes only. Gamble responsibly. 18+
        </footer>
      </main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur-md md:hidden" aria-label="Main">
        <div className={cn("grid h-16", { 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6" }[nav.length])}>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="flex flex-col items-center justify-center gap-1">
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <n.icon size={20} strokeWidth={isActive ? 2.2 : 1.8} className={isActive ? "text-ink" : "text-ink-3"} />
                    {n.to === "/saved" && <SavedCount className="-top-1.5 -right-2.5" />}
                  </span>
                  <span className={cn("text-[10px]", isActive ? "text-ink" : "text-ink-3")}>{n.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <SportPicker />
      <Rts />

      {toast && (
        <div className="anim-rise pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center md:bottom-8">
          <div className="rounded-md border border-line-2 bg-card-3 px-4 py-2.5 text-sm text-ink">{toast}</div>
        </div>
      )}
    </div>
  );
}
