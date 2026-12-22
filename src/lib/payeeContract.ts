/** Contract validity of a supplier, for the "expires in 30 days" notice. */

import { fromIso } from "@/lib/date-iso";

export const CONTRACT_WARNING_DAYS = 30;

export type ContractStatus =
  | { state: "expired"; days: number }
  | { state: "expiring"; days: number }
  | null;

/**
 * `end` and `today` are ISO dates (YYYY-MM-DD). The contract is valid through
 * its end date, so on that day it is still "expiring" with 0 days left.
 */
export function contractStatus(
  end: string | null,
  today: string,
): ContractStatus {
  if (!end) return null;
  const endDate = fromIso(end);
  const todayDate = fromIso(today);
  if (!endDate || !todayDate) return null;
  const days = Math.round(
    (endDate.getTime() - todayDate.getTime()) / 86_400_000,
  );
  if (days < 0) return { state: "expired", days: -days };
  if (days <= CONTRACT_WARNING_DAYS) return { state: "expiring", days };
  return null;
}
