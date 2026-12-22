import type { ReactNode } from "react";
import { PublicLogo } from "@/components/brand/public-header";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="prism-entry bg-background flex min-h-svh flex-col items-center justify-center gap-6 px-4 py-10">
      <PublicLogo className="[&_svg]:h-7" />
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
