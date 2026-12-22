import { PortfoliosSkeleton } from "@/components/portfolios/PortfoliosSkeleton";

/** Instant loading fallback for the portfolios index. Static Server Component. */
export default function PortfoliosLoading() {
  return <PortfoliosSkeleton />;
}
