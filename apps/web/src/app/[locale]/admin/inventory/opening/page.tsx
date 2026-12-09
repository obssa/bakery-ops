import { RequireAuth } from "@/components/RequireAuth";
import { OpeningStockScreen } from "@/components/inventory/OpeningStockScreen";
import { enterLocale, titledBy, type LocaleProps } from "@/lib/page";
import { amharicTwin } from "@/lib/twin";

export const generateMetadata = titledBy("inventory", "nav.opening");

export default async function Page(props: LocaleProps) {
  const locale = await enterLocale(props);
  const titleAm = await amharicTwin(locale, "inventory", "opening.title");
  return (
    <RequireAuth permission="inventory.adjust">
      <OpeningStockScreen titleAm={titleAm} />
    </RequireAuth>
  );
}
