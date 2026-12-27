// An institution's payment method (System → Payment methods). Fee forms list the active ones.
export type PaymentMethod = {
  id: string;
  name: string;
  referenceRequired: boolean;
  codeLabel: string;
  code: string;
  secondaryLabel: string;
  secondaryCode: string;
  // The Finance account the money lands in when a fee is paid this way.
  financeAccount: "cash" | "bank" | "mobile_money";
  active: boolean;
  sortOrder: number;
  version: number;
};
export const FINANCE_ACCOUNTS = { cash: "Cash", bank: "Bank", mobile_money: "Mobile money" } as const;
// "Paybill no.: 283123098 · A/C no.: 272883109", for showing where to pay.
export function methodDetails(m: Pick<PaymentMethod, "codeLabel" | "code" | "secondaryLabel" | "secondaryCode">) {
  return [
    [m.codeLabel, m.code],
    [m.secondaryLabel, m.secondaryCode],
  ]
    .filter(([, value]) => value.trim())
    .map(([label, value]) => (label.trim() ? `${label.trim()}: ${value.trim()}` : value.trim()))
    .join(" · ");
}
