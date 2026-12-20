import { motion } from "framer-motion";
import { ShieldCheck, AlertTriangle } from "lucide-react";
import { calculateAvailableLimit, calculateRecommendedLimit, calculateCreditUtilization } from "../../utils/creditCalculations";
import CardFace from "./CardFace";
import TiltCard from "../ui/TiltCard";
import { Progress, rise } from "../ui/primitives";
import { formatCompactINR, formatINR } from "../ui/format";

export default function CreditCardItem({
  id,
  name,
  totalLimit,
  used,
  sharedLimit,
  sharedUsed,
  poolName,
}: {
  id?: string;
  name: string;
  totalLimit: number;
  used: number;
  sharedLimit?: number;
  sharedUsed?: number;
  poolName?: string;
}) {
  const shared = sharedLimit !== undefined;
  const available = shared ? calculateAvailableLimit(sharedLimit, sharedUsed ?? used) : calculateAvailableLimit(totalLimit, used);
  const effectiveLimit = sharedLimit ?? totalLimit;
  const effectiveUsed = shared ? sharedUsed ?? used : used;
  const recommended = calculateRecommendedLimit(effectiveLimit);
  const utilization = calculateCreditUtilization(effectiveUsed, effectiveLimit);
  const isOverLimit = utilization > 30;

  return (
    <motion.div variants={rise} className="space-y-3">
      <TiltCard intensity={10} className="rounded-[1.4rem]">
        <CardFace
          name={name}
          seed={id ?? name}
          footer={
            <>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">Outstanding</p>
                <p className="num mt-0.5 text-2xl font-semibold tracking-tight">{formatINR(used)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">{shared ? "Pool limit" : "Limit"}</p>
                <p className="num mt-0.5 text-sm font-semibold">{formatCompactINR(effectiveLimit)}</p>
              </div>
            </>
          }
        />
      </TiltCard>

      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-zinc-400">{shared ? `Shared available${poolName ? ` · ${poolName}` : ""}` : "Available"}</span>
          <span className={`num font-semibold ${available < 0 ? "text-rose-300" : "text-white"}`}>{formatINR(available)}</span>
        </div>
        <Progress value={utilization} tone="auto" className="mt-3" />
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className={`flex items-center gap-1.5 ${isOverLimit ? "text-rose-300" : "text-emerald-300"}`}>
            {isOverLimit ? <AlertTriangle size={13} /> : <ShieldCheck size={13} />}
            {utilization.toFixed(1)}% {shared ? "pool " : ""}utilization
          </span>
          <span className="num text-zinc-500">Safe ≤ {formatCompactINR(recommended)}</span>
        </div>
      </div>
    </motion.div>
  );
}
