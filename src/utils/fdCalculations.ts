import type { FD } from "../db/db";

export type CompoundingFrequency = NonNullable<FD["compoundingFrequency"]>;

const periodsPerYear: Record<Exclude<CompoundingFrequency, "SIMPLE">, number> = {
  MONTHLY: 12,
  QUARTERLY: 4,
  YEARLY: 1,
};

export const calculateFDMaturityValue = (
  principal: number,
  annualRatePercent: number,
  startAt: number,
  endAt: number,
  frequency: CompoundingFrequency = "QUARTERLY",
) => {
  const years = Math.max(0, endAt - startAt) / (365.2425 * 24 * 60 * 60 * 1000);
  const rate = annualRatePercent / 100;
  if (frequency === "SIMPLE") return principal * (1 + rate * years);
  const periods = periodsPerYear[frequency];
  return principal * (1 + rate / periods) ** (periods * years);
};

export const estimateFDMaturityValue = (fd: FD) =>
  calculateFDMaturityValue(
    fd.amount,
    fd.annualInterestRate ?? 0,
    fd.createdAt,
    fd.maturityDate,
    fd.compoundingFrequency ?? "QUARTERLY",
  );
