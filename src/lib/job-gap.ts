/**
 * How much of the gap between AppFolio's unit-turn total and the job's bills is covered by work orders with no bill.
 * Works in cents so that float error never reports a difference that isn't there.
 */
export function jobGap(billTotal: number, reportedBilled: number, unbilled: { amount: number }[]) {
  const cents = (v: number) => Math.round(v * 100);
  const gap = cents(reportedBilled) - cents(billTotal);
  const listed = unbilled.reduce((sum, w) => sum + cents(w.amount), 0);
  return { gap: gap / 100, listed: listed / 100, unexplained: (gap - listed) / 100 };
}
