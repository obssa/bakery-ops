import { GuidePage } from "@/components/help/GuidePage";
import { enterLocale, titledBy, type LocaleProps } from "@/lib/page";

export const generateMetadata = titledBy("help", "guides.kitchen_bar.title");

export default async function Page(props: LocaleProps) {
  await enterLocale(props);
  return <GuidePage id="kitchen-bar" />;
}
