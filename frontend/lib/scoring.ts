export type PillarScore = {
  name: string;
  score: number;
  rationale: string;
  actions: string[];
  confidence: number;
};

export type ScoreResponse = {
  overall: number;
  pillars: PillarScore[];
  version: string;
  currency: string;
};

export type ScorePayload = any; // we keep loose typing for brevity in this mock

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const fmt = (n: number) => {
  if (n >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return `${n.toFixed(0)}`;
};

function scoreEmergency(payload: ScorePayload): PillarScore {
  const expenses = Math.max(payload.cash_flow.monthly_expense, 1);
  const months = payload.emergency.liquid_assets / expenses;
  const base = clamp((months / 6) * 80);
  const sweepBonus = payload.emergency.sweep_fd ? 15 : 0;
  const score = clamp(base + sweepBonus);
  const actions: string[] = [];
  if (months < 3) actions.push(`Move ₹${fmt(3 * expenses - payload.emergency.liquid_assets)} into liquid/overnight fund.`);
  else if (months < 6) actions.push(`Target ₹${fmt(6 * expenses - payload.emergency.liquid_assets)} more over next 6 months.`);
  if (!payload.emergency.sweep_fd) actions.push("Enable sweep FD/auto‑sweep on salary account.");
  return {
    name: "Emergency Preparedness",
    score,
    rationale: `${months.toFixed(1)} months of expenses covered.`,
    actions,
    confidence: payload.emergency.liquid_assets > 0 ? 0.85 : 0.6,
  };
}

function scoreInsurance(payload: ScorePayload): PillarScore {
  const annualIncome = payload.cash_flow.monthly_income * 12;
  const members = Math.max(payload.cash_flow.household_members, 1);
  const termCover = payload.insurance.filter((p: any) => p.category === "term").reduce((s: number, p: any) => s + p.sum_assured, 0);
  const healthCover = payload.insurance.filter((p: any) => p.category === "health").reduce((s: number, p: any) => s + p.sum_assured, 0);
  const lifeRatio = termCover / Math.max(annualIncome * 10, 1);
  const healthPerHead = healthCover / members;
  const score = clamp(lifeRatio * 60 + clamp((healthPerHead / 500000) * 40));
  const actions: string[] = [];
  if (lifeRatio < 1) actions.push(`Add term cover ~₹${fmt(annualIncome * 10 - termCover)} to reach 10x income.`);
  if (healthPerHead < 500000) actions.push(`Top up health by ₹${fmt(500000 * members - healthCover)} (₹5L/member).`);
  return {
    name: "Insurance Coverage",
    score,
    rationale: `Term cover ${(lifeRatio * 100).toFixed(0)}% of 10× income; health ~₹${fmt(healthPerHead)} per member.`,
    actions,
    confidence: termCover || healthCover ? 0.75 : 0.55,
  };
}

function diversificationIndex(breakdown: Record<string, number>) {
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  const weights = Object.values(breakdown).filter((v) => v > 0).map((v) => v / total);
  const hhi = weights.reduce((s, w) => s + w * w, 0);
  const maxClasses = weights.length || 1;
  const idealHhi = 1 / maxClasses;
  return maxClasses > 1 ? 1 - (hhi - idealHhi) / (1 - idealHhi) : 0;
}

function scoreDiversification(payload: ScorePayload): PillarScore {
  const breakdown: Record<string, number> = {};
  payload.investments.forEach((inv: any) => {
    breakdown[inv.asset_class] = (breakdown[inv.asset_class] || 0) + inv.value;
  });
  const norm = diversificationIndex(breakdown);
  const score = clamp(norm * 100);
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  const actions: string[] = [];
  if (total > 0) {
    const hhi = Object.values(breakdown).reduce((s, v) => s + (v / total) ** 2, 0);
    if ((breakdown["gold"] || 0) / total < 0.05) actions.push("Add 5–10% gold ETF.");
    if ((breakdown["international"] || 0) / total < 0.1) actions.push("Add 10–20% international equity.");
    if (hhi > 0.35) actions.push("Reduce single-asset concentration via staggered rebalancing.");
    return {
      name: "Investment Diversification",
      score,
      rationale: `Asset concentration index (HHI): ${hhi.toFixed(2)}. Diversity score ${score.toFixed(0)}.`,
      actions,
      confidence: 0.8,
    };
  }
  actions.push("Start with 60/20/10/10 across equity/debt/gold/international.");
  return {
    name: "Investment Diversification",
    score,
    rationale: "No investments yet.",
    actions,
    confidence: 0.6,
  };
}

function scoreDebt(payload: ScorePayload): PillarScore {
  const income = Math.max(payload.cash_flow.monthly_income, 1);
  const totalEmi = payload.debts.reduce((s: number, d: any) => s + d.monthly_emi, 0);
  const totalBal = payload.debts.reduce((s: number, d: any) => s + d.balance, 0);
  const unsecuredBal = payload.debts
    .filter((d: any) => !d.secured || ["personal", "credit_card"].includes(d.kind))
    .reduce((s: number, d: any) => s + d.balance, 0);
  const dti = totalEmi / income;
  const unsecuredRatio = totalBal ? unsecuredBal / totalBal : 0;
  const score = clamp(100 - Math.max(0, dti - 0.3) * 200 - unsecuredRatio * 30);
  const actions: string[] = [];
  if (dti > 0.4) actions.push("Keep EMIs under 40% of income; refinance or prepay high APR loans.");
  if (unsecuredRatio > 0.25) actions.push("Pay down unsecured debt to under 25% of total.");
  if (totalBal === 0) actions.push("No debt — maintain buffer for credit health.");
  return { name: "Debt Health", score, rationale: `DTI ${(dti * 100).toFixed(0)}% | unsecured ${(unsecuredRatio * 100).toFixed(0)}%.`, actions, confidence: totalBal ? 0.8 : 0.9 };
}

function taxOld(taxable: number) {
  const slabs: [number, number][] = [[250000, 0], [250000, 0.05], [500000, 0.2], [Infinity, 0.3]];
  let t = 0, rem = taxable;
  for (const [band, rate] of slabs) {
    if (rem <= 0) break;
    const portion = Math.min(rem, band);
    t += portion * rate;
    rem -= portion;
  }
  return t;
}
function taxNew(taxable: number) {
  const slabs: [number, number][] = [[300000, 0], [300000, 0.05], [300000, 0.1], [300000, 0.15], [300000, 0.2], [Infinity, 0.3]];
  let t = 0, rem = taxable;
  for (const [band, rate] of slabs) {
    if (rem <= 0) break;
    const portion = Math.min(rem, band);
    t += portion * rate;
    rem -= portion;
  }
  return t;
}

function scoreTax(payload: ScorePayload): PillarScore {
  const income = payload.cash_flow.monthly_income * 12;
  const t = payload.tax;
  const deductions = Math.min(t.section_80c, 150000) + Math.min(t.section_80d, 50000) + Math.min(t.home_loan_interest, 200000);
  const taxableOld = Math.max(income - deductions, 0);
  const taxableNew = income;
  const taxOldAmt = taxOld(taxableOld);
  const taxNewAmt = taxNew(taxableNew);
  const useOld = t.prefers_old_regime || taxOldAmt < taxNewAmt;
  const chosen = useOld ? taxOldAmt : taxNewAmt;
  const eff = income ? chosen / income : 0;
  const score = clamp(100 - eff * 250);
  const actions: string[] = [];
  if (!useOld && taxOldAmt + 5000 < taxNewAmt) actions.push("Switch to old regime; deductions save more.");
  if (useOld && t.section_80c < 150000) actions.push(`Use remaining 80C: ₹${fmt(150000 - t.section_80c)} via PPF/ELSS/EPF.`);
  if (t.section_80d < 25000) actions.push("Increase health premium to fully use 80D (₹25k).");
  return { name: "Tax Efficiency", score, rationale: `Effective tax ${(eff * 100).toFixed(1)}%; regime: ${useOld ? "old" : "new"}.`, actions, confidence: 0.75 };
}

function fv(p: number, r: number, years: number) {
  return p * (1 + r) ** years;
}
function fvSeries(pmt: number, rMonthly: number, months: number) {
  if (rMonthly === 0) return pmt * months;
  return pmt * (((1 + rMonthly) ** months - 1) / rMonthly);
}

function scoreRetirement(payload: ScorePayload): PillarScore {
  const ret = payload.retirement;
  const yrs = Math.max(ret.retirement_age - payload.profile.age, 0);
  const inflated = ret.post_retirement_monthly_expense * (1 + ret.inflation) ** yrs;
  const required = inflated * 12 / Math.max(ret.expected_return_post_retirement, 0.0001);
  const future = fv(ret.current_corpus, ret.expected_return_pre_retirement, yrs) + fvSeries(ret.monthly_contribution, ret.expected_return_pre_retirement / 12, yrs * 12);
  const coverage = required ? future / required : 1;
  const actions: string[] = [];
  if (coverage < 1) actions.push(`Increase retirement SIP by ₹${fmt((required - future) / (yrs * 12 || 1))} per month to close gap.`);
  else actions.push("Retirement plan on track; review yearly.");
  return { name: "Retirement Readiness", score: clamp(coverage * 100), rationale: `Coverage ${(coverage * 100).toFixed(0)}% of required corpus (~₹${fmt(required)} needed).`, actions, confidence: yrs > 0 ? 0.7 : 0.6 };
}

export function computeScore(payload: ScorePayload): ScoreResponse {
  const pillars = [
    scoreEmergency(payload),
    scoreInsurance(payload),
    scoreDiversification(payload),
    scoreDebt(payload),
    scoreTax(payload),
    scoreRetirement(payload),
  ];
  const overall = pillars.reduce((s, p) => s + p.score, 0) / pillars.length;
  return { overall: parseFloat(overall.toFixed(1)), pillars, version: "ts-mock-1.0.0", currency: "INR" };
}
