import { HashRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./layout/AppShell";
import { Home } from "./features/home/Home";
import { PropsFeed } from "./features/feed/PropsFeed";
import { PlayerPage } from "./features/player/PlayerPage";
import { Favourites } from "./features/favourites/Favourites";
import { Slip } from "./features/slip/Slip";
import { Search } from "./features/search/Search";
import { Settings } from "./features/settings/Settings";
import { Empty } from "./components/ui";

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="props" element={<PropsFeed />} />
          <Route path="player/:id" element={<PlayerPage />} />
          <Route path="favourites" element={<Favourites />} />
          <Route path="slip" element={<Slip />} />
          <Route path="search" element={<Search />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found" />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
