import { HelpHome } from "@/components/help/HelpHome";
import { enterLocale, titledBy, type LocaleProps } from "@/lib/page";

export const generateMetadata = titledBy("help", "title");

// Help (ADR 0034): open to anyone, signed in or not; no guard (e2e/p6/screens-role-navigation-logic.spec.ts OPEN).
export default async function HelpPage(props: LocaleProps) {
  await enterLocale(props);
  return <HelpHome />;
}
