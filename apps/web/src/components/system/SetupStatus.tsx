"use client";

import { SetupCard, useSetsUp, useSetupSteps } from "../today/SetupChecklist";

// Admin > System, "Set up your bakery" (ADR 0034): the same steps as Today's checklist, always shown here (also once every step is done), so
// the admin can come back to them after Today stops showing the card, for a second branch or after a change.
export function SetupStatus() {
  const setsUp = useSetsUp();
  const { steps } = useSetupSteps(setsUp);
  if (!setsUp || !steps) return null;
  return <SetupCard steps={steps} foldable={false} />;
}
