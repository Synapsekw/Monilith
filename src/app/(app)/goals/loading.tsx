import { GoalsSkeleton } from "@/components/goals/GoalsSkeleton";

/** Instant loading fallback for the goals page. Static Server Component. */
export default function GoalsLoading() {
  return <GoalsSkeleton />;
}
