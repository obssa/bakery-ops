import { GuidePage } from "@/components/help/GuidePage";
import { enterLocale, titledBy, type LocaleProps } from "@/lib/page";

export const generateMetadata = titledBy("help", "guides.how_it_works.title");

export default async function Page(props: LocaleProps) {
  await enterLocale(props);
  return <GuidePage id="how-it-works" />;
}
