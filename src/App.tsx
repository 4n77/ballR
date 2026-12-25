import { HashRouter, MemoryRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./layout/AppShell";
import { Home } from "./features/home/Home";
import { PropsFeed } from "./features/feed/PropsFeed";
import { LegacyPlayerRedirect, PlayerPage } from "./features/player/PlayerPage";
import { DvpPage } from "./features/dvp/DvpPage";
import { Favourites } from "./features/favourites/Favourites";
import { Players } from "./features/players/Players";
import { RacingHome, RacingNext } from "./features/racing/RacingHome";
import { RacePage } from "./features/racing/RacePage";
import { RacingForm } from "./features/racing/RacingForm";
import { RacingResults } from "./features/racing/RacingResults";
import { Settings } from "./features/settings/Settings";
import { Empty } from "./components/ui";
import { SoccerHome } from "./features/soccer/SoccerHome";
import { MatchPage } from "./features/soccer/MatchPage";
import { SoccerPlayer } from "./features/soccer/SoccerPlayer";
import { SoccerEdges } from "./features/soccer/SoccerEdges";
import { SoccerDvp } from "./features/soccer/SoccerDvp";
import { SoccerLive } from "./features/soccer/SoccerLive";
import { NhlHome } from "./features/nhl/NhlHome";
import { NhlMatch } from "./features/nhl/NhlMatch";
import { NhlPlayer } from "./features/nhl/NhlPlayer";
import { NhlEdges } from "./features/nhl/NhlEdges";
import { NhlDvp } from "./features/nhl/NhlDvp";
import { Saved } from "./features/saved/Saved";
import { NhlProps } from "./features/nhl/NhlProps";
import { useSettings } from "./store/settings";
import { DartsHome } from "./features/darts/DartsHome";
import { DartsMatch } from "./features/darts/DartsMatch";
import { DartsPlayer } from "./features/darts/DartsPlayer";
import { DartsProps } from "./features/darts/DartsProps";
import { DartsEdges } from "./features/darts/DartsEdges";

/** Home and Props follow the sport picked in the header. */
function SportHome() {
  const sport = useSettings((s) => s.sport);
  return sport === "soccer" ? <SoccerHome /> : sport === "nhl" ? <NhlHome /> : sport === "darts" ? <DartsHome /> : sport === "racing" ? <RacingHome /> : <Home />;
}
function SportProps() {
  const sport = useSettings((s) => s.sport);
  return sport === "soccer" ? <SoccerEdges /> : sport === "nhl" ? <NhlEdges /> : sport === "darts" ? <DartsEdges /> : sport === "racing" ? <RacingNext /> : <PropsFeed />;
}

// Embedded hosts (such as a sandboxed preview frame) use in-memory routing; the web build uses the URL hash.
const Router = import.meta.env.VITE_ROUTER === "memory" ? MemoryRouter : HashRouter;

export default function App() {
  return (
    <Router>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<SportHome />} />
          <Route path="props" element={<SportProps />} />
          <Route path="soccer/match/:id" element={<MatchPage />} />
          <Route path="soccer/player/:id" element={<SoccerPlayer />} />
          <Route path="nhl/match/:id" element={<NhlMatch />} />
          <Route path="nhl/player/:id" element={<NhlPlayer />} />
          <Route path="nhl/dvp" element={<NhlDvp />} />
          <Route path="darts/match/:id" element={<DartsMatch />} />
          <Route path="darts/player/:id" element={<DartsPlayer />} />
          <Route path="darts/props" element={<DartsProps />} />
          <Route path="saved" element={<Saved />} />
          <Route path="racing/race/:id" element={<RacePage />} />
          <Route path="racing/form" element={<RacingForm />} />
          <Route path="racing/results" element={<RacingResults />} />
          <Route path="nhl/props" element={<NhlProps />} />
          <Route path=":sport/player/:slug" element={<PlayerPage />} />
          <Route path="player/:id" element={<LegacyPlayerRedirect />} />
          <Route path="soccer/dvp" element={<SoccerDvp />} />
          <Route path="soccer/live" element={<SoccerLive />} />
          <Route path=":sport/dvp" element={<DvpPage />} />
          <Route path="favourites" element={<Favourites />} />
          <Route path="slip" element={<Navigate to="/saved" replace />} />
          <Route path="search" element={<Navigate to="/players" replace />} />
          <Route path="players" element={<Players />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found" />} />
        </Route>
      </Routes>
    </Router>
  );
}
