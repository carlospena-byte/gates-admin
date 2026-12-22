import type { MessageKey } from "@/i18n/messages";

/**
 * The finance RPCs and triggers raise plain-English exceptions. Maps the ones
 * a user can trigger from the UI to translated messages; anything else is
 * returned untouched so the cause is never hidden.
 */
const KNOWN: [needle: string, key: MessageKey][] = [
  ["before the account opening date", "finance.error.beforeOpening"],
  ["different currencies", "finance.error.currencyMismatch"],
  ["source and destination must differ", "finance.error.sameAccount"],
  ["amount must be positive", "finance.error.amountPositive"],
  ["a reason is required", "finance.error.reasonRequired"],
  ["account is inactive", "finance.error.accountInactive"],
  ["currency cannot change", "finance.error.currencyLocked"],
  ["opening date is after existing movements", "finance.error.openingAfterMovements"],
  ["custodian must be a member", "finance.error.custodianNotMember"],
  ["comes from a payment", "finance.error.fromPayment"],
  ["insufficient funds", "finance.error.insufficientFunds"],
  ["negative balance", "finance.error.voidOverdraw"],
  ["exceeds the petty cash limit", "finance.error.pettyLimit"],
  ["invalid expense category", "finance.error.categoryInvalid"],
  ["category is inactive", "finance.error.categoryInactive"],
  ["invalid supplier", "finance.error.payeeInvalid"],
  ["supplier is inactive", "finance.error.payeeInvalid"],
  ["system categories cannot be renamed", "finance.error.systemCategory"],
  ["system categories cannot be deleted", "finance.error.systemCategoryDelete"],
  ["category is in use", "finance.error.categoryInUse"],
  ["supplier is in use", "finance.error.payeeInUse"],
  ["category kind cannot change", "finance.error.categoryKindLocked"],
  ["cash counts are only for cash accounts", "finance.error.cashOnly"],
  ["cash count adjustment cannot be voided", "finance.error.countAdjustment"],
  ["receipt too large", "finance.error.receiptTooLarge"],
  ["receipt type not allowed", "finance.error.receiptType"],
  ["bill is not open", "finance.error.billNotOpen"],
  ["paid bill cannot be voided", "finance.error.billPaidVoid"],
  ["only open bills can be edited", "finance.error.billNotEditable"],
  ["account currency does not match the bill", "finance.error.billCurrency"],
  ["is closed; reopen it", "finance.error.periodClosed"],
  ["only months that have ended", "finance.error.periodNotEnded"],
  ["the period is already closed", "finance.error.periodAlreadyClosed"],
  ["the period is not closed", "finance.error.periodNotClosed"],
  ["already decided on this request", "finance.error.alreadyVoted"],
  ["needs approval first", "finance.error.needsApproval"],
  ["approval does not cover", "finance.error.approvalMismatch"],
  ["a description is required", "finance.error.descriptionRequired"],
  ["already awaiting approval", "finance.error.awaitingApproval"],
  ["cannot approve your own request", "finance.error.ownRequest"],
  ["request is not pending", "finance.error.requestNotPending"],
  ["the bill changed", "finance.error.billChanged"],
  ["only the owner can change the approval limit", "finance.error.limitOwnerOnly"],
  ["not authorized", "finance.error.notAuthorized"],
  ["duplicate key value", "finance.error.duplicateName"],
];

export function financeErrorMessage(message: string, t: (key: MessageKey) => string): string {
  const lower = message.toLowerCase();
  const hit = KNOWN.find(([needle]) => lower.includes(needle));
  return hit ? t(hit[1]) : message;
}
