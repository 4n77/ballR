import { useEffect, useMemo } from "react";
import { Settings2 } from "lucide-react";
import { UnderlineTabs } from "@/components/Tabs";
import { IconButton } from "@/components/ui";
import { useMarkets } from "@/data/hooks";
import { useFeed } from "@/store/feed";
import { useUi } from "@/store/ui";

/** Tab text: the market name, with the long fantasy names cut down. */
const tabText = (label: string) => label.replace("Fantasy Score (PrizePicks)", "Fantasy PP").replace("Fantasy Score (Underdog)", "Fantasy UD");

/** One bar of stats: Show all, then points, rebounds, assists and every other market. Shared by Home and Props. */
export function MarketTabs() {
  const { visible } = useMarkets();
  const market = useFeed((s) => s.market);
  const setMarket = useFeed((s) => s.setMarket);
  const open = useUi((s) => s.open);
  useEffect(() => {
    if (market !== "multi" && !visible.some((m) => m.id === market)) setMarket("multi");
  }, [visible, market, setMarket]);
  const items = useMemo(
    () => [{ value: "multi", label: "Show all" }, ...visible.map((m) => ({ value: m.id, label: tabText(m.label) }))],
    [visible],
  );
  return (
    <UnderlineTabs
      value={market}
      onChange={setMarket}
      items={items}
      trailing={
        <IconButton label="Customise markets" onClick={() => open("markets")}>
          <Settings2 size={18} />
        </IconButton>
      }
    />
  );
}
