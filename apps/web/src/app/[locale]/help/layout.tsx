import type { ReactNode } from "react";
import { HelpHeader } from "@/components/help/HelpHeader";

// The Help pages (ADR 0034): their own header over a page of reading width; the shell draws no station bar here (lib/screens.ts frameOf).
export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-ground">
      <HelpHeader />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-6 sm:px-6">
        {children}
      </div>
    </div>
  );
}
