import { kes, feeDay } from "./fees";

// Messages to one student, applicant or graduate (features/MessageModal.tsx). The server returns
// the person's details; the wording is written here and can be edited before sending.
export type SubjectType = "student" | "application" | "graduate";
export type Channel = "email" | "whatsapp";
export type MessageKind = "acknowledgement" | "admission" | "reminder" | "statement" | "receipt" | "custom";
export type Payment = {
  transactionId: string;
  number: string;
  amountMinor: string;
  paidOn: string;
  paymentMethod: string;
  reference: string;
};
export type Person = {
  name: string;
  firstName: string;
  email: string;
  phone: string;
  course: string;
  // Students and graduates
  admissionNumber?: string;
  feeMinor: string;
  paidMinor?: string;
  balanceMinor?: string;
  overdueMinor?: string;
  nextDueOn?: string | null;
  payments?: Payment[];
  // Applicants
  status?: string;
  reference?: string;
  depositMinor?: string;
  paymentInstructions?: string;
};
export type MessageContext = {
  subject: { type: "student" | "application"; id: string };
  // The student has an app login, so the message can also go to their app.
  appReady: boolean;
  institution: string;
  mailReady: boolean;
  person: Person;
  history: {
    id: string;
    channel: Channel;
    kind: MessageKind;
    recipient: string;
    title: string;
    status: "sent" | "failed" | "opened";
    createdAt: string;
    sentBy: string | null;
  }[];
};

export const KIND_LABELS: Record<MessageKind, string> = {
  acknowledgement: "Application acknowledgement",
  admission: "Admission confirmation",
  reminder: "Deposit or payment reminder",
  statement: "Fee statement or balance",
  receipt: "Payment receipt",
  custom: "Custom message",
};
// An applicant has no fees or receipts yet; acknowledgement is only for applicants.
export const kindsFor = (c: MessageContext): MessageKind[] =>
  c.subject.type === "application"
    ? ["acknowledgement", "reminder", "custom"]
    : ["admission", "reminder", "statement", ...(c.person.payments?.length ? (["receipt"] as const) : []), "custom"];

// The text of each kind. `receiptLink` is the public receipt address, once it has been made.
export function draft(kind: MessageKind, c: MessageContext, payment?: Payment, receiptLink?: string) {
  const p = c.person,
    school = c.institution,
    hello = `Dear ${p.firstName || p.name},`,
    signoff = `\n\nKind regards,\n${school}`;
  const balance = BigInt(p.balanceMinor ?? "0"),
    overdue = BigInt(p.overdueMinor ?? "0"),
    nextDue = p.nextDueOn ? ` Your next instalment is due on ${feeDay(p.nextDueOn)}.` : "";
  switch (kind) {
    case "acknowledgement": {
      const deposit = BigInt(p.depositMinor ?? "0");
      return {
        title: `Application received – ${school}`,
        body:
          `${hello}\n\nThank you for applying to study ${p.course} at ${school}. We have received your application and it is now being processed.\n\n` +
          `Please note that this message only confirms that we have received your application; you have not yet been admitted.` +
          (deposit > 0n
            ? `\n\nTo secure your place, please pay an admission deposit of ${kes(p.depositMinor!)}.` +
              (p.paymentInstructions ? `\n\n${p.paymentInstructions}` : "") +
              `\n\nOnce your deposit is received, we will confirm your admission.`
            : `\n\nOur admissions team will contact you about the next steps.`) +
          (p.reference ? `\n\nYour application reference: ${p.reference.slice(0, 8).toUpperCase()}` : "") +
          signoff,
      };
    }
    case "admission":
      return {
        title: `Admission confirmed – ${school}`,
        body:
          `${hello}\n\nCongratulations! We are pleased to confirm your admission to ${p.course} at ${school}.` +
          (p.admissionNumber ? ` Your admission number is ${p.admissionNumber}.` : "") +
          `\n\nWe look forward to welcoming you.` +
          signoff,
      };
    case "reminder":
      return {
        title: `Payment reminder – ${school}`,
        body:
          `${hello}\n\nThis is a friendly reminder ` +
          (c.subject.type === "application"
            ? `that your admission deposit of ${kes(p.depositMinor ?? "0")} for ${p.course} is still pending. Your place is confirmed once it is received.` +
              (p.paymentInstructions ? `\n\n${p.paymentInstructions}` : "")
            : overdue > 0n
              ? `that ${kes(p.overdueMinor!)} of your fees for ${p.course} is now due. Your total balance is ${kes(p.balanceMinor!)}.${nextDue}`
              : `that your fee balance for ${p.course} is ${kes(p.balanceMinor ?? "0")}.${nextDue}`) +
          `\n\nPlease make your payment at your earliest convenience. If you have already paid, please ignore this message.` +
          signoff,
      };
    case "statement":
      return {
        title: `Fee statement – ${school}`,
        body:
          `${hello}\n\nHere is a summary of your fees for ${p.course}:\n\n` +
          `Total fee: ${kes(p.feeMinor)}\nPaid so far: ${kes(p.paidMinor ?? "0")}\nBalance: ${kes(p.balanceMinor ?? "0")}` +
          (overdue > 0n ? `\nDue now: ${kes(p.overdueMinor!)}` : "") +
          (balance === 0n ? `\n\nYour fees are fully paid. Thank you.` : nextDue ? `\n${nextDue.trim()}` : "") +
          signoff,
      };
    case "receipt":
      return {
        title: `Payment received – ${school}`,
        body:
          `${hello}\n\nThank you. We have received your payment of ${kes(payment?.amountMinor ?? "0")}` +
          (payment ? ` on ${feeDay(payment.paidOn)} (receipt ${payment.number})` : "") +
          `.\n\n` +
          (balance === 0n ? `Your fees are now fully paid.` : `Your balance is now ${kes(p.balanceMinor ?? "0")}.`) +
          (receiptLink ? `\n\nView or download your receipt:\n${receiptLink}` : "") +
          signoff,
      };
    default:
      return { title: `Message from ${school}`, body: `${hello}\n\n\n${signoff.trimStart()}` };
  }
}

// WhatsApp wants the number in international form without "+": 0712 345 678 → 254712345678.
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (/^0[17]\d{8}$/.test(digits)) return "254" + digits.slice(1);
  if (/^[17]\d{8}$/.test(digits)) return "254" + digits;
  return digits;
}
export const validWhatsapp = (n: string) => /^\d{9,15}$/.test(n);
