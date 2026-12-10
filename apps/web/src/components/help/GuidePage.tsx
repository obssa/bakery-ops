import { notFound } from "next/navigation";
import { guideOf, type GuideId } from "@/lib/help/guides";
import { GuideView } from "./GuideView";

/** A guide's page (ADR 0034): the guide of the registry, or not found when the registry has none of that name yet. */
export function GuidePage({ id }: { id: GuideId }) {
  const guide = guideOf(id);
  if (!guide) notFound();
  return <GuideView guide={guide} />;
}
