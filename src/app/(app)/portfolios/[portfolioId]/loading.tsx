import { PortfolioSkeleton } from "@/components/portfolios/PortfoliosSkeleton";

/** Instant loading fallback for a portfolio. Static Server Component. */
export default function PortfolioLoading() {
  return <PortfolioSkeleton />;
}
