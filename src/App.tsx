import { HashRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./layout/AppShell";
import { Home } from "./features/home/Home";
import { PropsFeed } from "./features/feed/PropsFeed";
import { LegacyPlayerRedirect, PlayerPage } from "./features/player/PlayerPage";
import { DvpPage } from "./features/dvp/DvpPage";
import { Favourites } from "./features/favourites/Favourites";
import { Slip } from "./features/slip/Slip";
import { Search } from "./features/search/Search";
import { Settings } from "./features/settings/Settings";
import { Empty } from "./components/ui";

// Embedded hosts (such as a sandboxed preview frame) use in-memory routing; the web build uses the URL hash.
const Router = import.meta.env.VITE_ROUTER === "memory" ? MemoryRouter : HashRouter;

export default function App() {
  return (
    <Router>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="props" element={<PropsFeed />} />
          <Route path=":sport/player/:slug" element={<PlayerPage />} />
          <Route path="player/:id" element={<LegacyPlayerRedirect />} />
          <Route path=":sport/dvp" element={<DvpPage />} />
          <Route path="favourites" element={<Favourites />} />
          <Route path="slip" element={<Slip />} />
          <Route path="search" element={<Search />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found" />} />
        </Route>
      </Routes>
    </Router>
  );
}
