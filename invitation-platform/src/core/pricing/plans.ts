export interface PlanPopularityCandidate {
  id: string;
  priceIdr: number;
  durationMonths: number;
  isActive: number | boolean;
  paidCount: number;
}

/**
 * Resolves the single most popular active plan based on confirmed (`paid`) orders.
 * - Ignores inactive plans and plans with `paidCount <= 0`.
 * - Breaks ties deterministically by higher `priceIdr`, then higher `durationMonths`.
 * - Returns `null` when no active plan has any paid orders.
 */
export function resolveMostPopularPlanId(
  plansWithPaidCounts: readonly PlanPopularityCandidate[],
): string | null {
  let winner: PlanPopularityCandidate | null = null;

  for (const candidate of plansWithPaidCounts) {
    const active =
      typeof candidate.isActive === "boolean"
        ? candidate.isActive
        : candidate.isActive === 1;
    if (!active || candidate.paidCount <= 0) {
      continue;
    }

    if (!winner) {
      winner = candidate;
      continue;
    }

    if (candidate.paidCount > winner.paidCount) {
      winner = candidate;
    } else if (candidate.paidCount === winner.paidCount) {
      if (candidate.priceIdr > winner.priceIdr) {
        winner = candidate;
      } else if (
        candidate.priceIdr === winner.priceIdr &&
        candidate.durationMonths > winner.durationMonths
      ) {
        winner = candidate;
      }
    }
  }

  return winner?.id ?? null;
}
