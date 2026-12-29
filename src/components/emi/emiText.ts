import type { EmiStatus } from "../../utils/billingCycle";
import { formatDate, formatINR } from "../ui/format";

const day = (date: number) => formatDate(date, { day: "numeric", month: "short" });

/** One line about where an EMI stands: "1 of 3 paid · Next ~₹8,408 on 20 Feb". */
export const emiSummary = (status: EmiStatus) => {
  if (status.leftToPay < 0.005) return status.closedEarly ? "Closed early · fully paid" : "Fully paid";
  if (status.closedEarly) return status.next ? `Closed early · rest on the ${day(status.next.date)} bill` : "Closed early · rest on your current bill";
  const head = `${status.paidCount} of ${status.of} paid`;
  return status.next ? `${head} · Next ~${formatINR(status.next.total, 0)} on ${day(status.next.date)}` : `${head} · Last EMI on your current bill`;
};
