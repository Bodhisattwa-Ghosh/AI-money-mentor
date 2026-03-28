const p = require("./backend/app/sample_payload.json");
const clamp = (v, l = 0, h = 100) => Math.max(l, Math.min(h, v));
const fmt = (n) => {
  if (n >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return `${n.toFixed(0)}`;
};

function emerg() {
  const e = p.emergency, cf = p.cash_flow;
  const expenses = Math.max(cf.monthly_expense, 1);
  const months = e.liquid_assets / expenses;
  const base = clamp((months / 6) * 80);
  const sweep = e.sweep_fd ? 15 : 0;
  const score = clamp(base + sweep);
  const actions = [];
  if (months < 3) actions.push(`Move ₹${fmt(3 * expenses - e.liquid_assets)} into a liquid/overnight fund to reach 3 months of expenses.`);
  else if (months < 6) actions.push(`Target ₹${fmt(6 * expenses - e.liquid_assets)} more in emergency buffer over next 6 months.`);
  if (!e.sweep_fd) actions.push("Enable sweep FD/auto‑sweep on salary account to keep idle cash productive.");
  return { name: "Emergency Preparedness", score, rationale: `${months.toFixed(1)} months of expenses covered.`, actions, confidence: e.liquid_assets > 0 ? 0.85 : 0.6 };
}

function insurance() {
  const cf = p.cash_flow;
  const inc = cf.monthly_income * 12;
  const members = Math.max(cf.household_members, 1);
  const term = p.insurance.filter((x) => x.category === "term").reduce((s, x) => s + x.sum_assured, 0);
  const health = p.insurance.filter((x) => x.category === "health").reduce((s, x) => s + x.sum_assured, 0);
  const lr = term / Math.max(inc * 10, 1);
  const hp = health / members;
  const score = clamp(lr * 60 + clamp((hp / 500000) * 40));
  const actions = [];
  if (lr < 1) actions.push(`Add term cover of ~₹${fmt(inc * 10 - term)} to reach 10x annual income.`);
  if (hp < 500000) actions.push(`Top up family floater by ₹${fmt(500000 * members - health)} to ₹5L per member.`);
  return { name: "Insurance Coverage", score, rationale: `Term cover ${(lr * 100).toFixed(0)}% of 10× income; health cover ~₹${fmt(hp)} per member.`, actions, confidence: term || health ? 0.75 : 0.55 };
}

function diversify() {
  const bd = {};
  p.investments.forEach((i) => { bd[i.asset_class] = (bd[i.asset_class] || 0) + i.value; });
  const total = Object.values(bd).reduce((a, b) => a + b, 0);
  if (total <= 0) return { name: "Investment Diversification", score: 0, rationale: "No investments yet.", actions: ["Start with a 60/20/10/10 split across equity/debt/gold/international."], confidence: 0.6 };
  const weights = Object.values(bd).map((v) => v / total);
  const hhi = weights.reduce((s, w) => s + w * w, 0);
  const maxC = weights.length || 1;
  const ideal = 1 / maxC;
  const norm = maxC > 1 ? 1 - (hhi - ideal) / (1 - ideal) : 0;
  const score = clamp(norm * 100);
  const actions = [];
  if ((bd.gold || 0) / total < 0.05) actions.push("Add 5–10% gold ETF to hedge domestic equity.");
  if ((bd.international || 0) / total < 0.1) actions.push("Add 10–20% international equity for currency hedge.");
  if (hhi > 0.35) actions.push("Reduce single-asset concentration via staggered rebalancing.");
  return { name: "Investment Diversification", score, rationale: `Asset concentration index (HHI): ${hhi.toFixed(2)}. Diversity score ${score.toFixed(0)}.`, actions, confidence: 0.8 };
}

function debt() {
  const cf = p.cash_flow;
  const income = Math.max(cf.monthly_income, 1);
  const totalEmi = p.debts.reduce((s, d) => s + d.monthly_emi, 0);
  const totalBal = p.debts.reduce((s, d) => s + d.balance, 0);
  const unsecured = p.debts.filter((d) => !d.secured || ["personal", "credit_card"].includes(d.kind)).reduce((s, d) => s + d.balance, 0);
  const dti = totalEmi / income;
  const ur = totalBal ? unsecured / totalBal : 0;
  const score = clamp(100 - Math.max(0, dti - 0.3) * 200 - ur * 30);
  const actions = [];
  if (dti > 0.4) actions.push("Keep EMIs under 40% of net income; consider refinancing or prepaying high APR loans.");
  if (ur > 0.25) actions.push("Pay down personal/credit card balances to under 25% of total debt.");
  if (totalBal === 0) actions.push("No debt outstanding — maintain this buffer for credit score health.");
  return { name: "Debt Health", score, rationale: `DTI ${(dti * 100).toFixed(0)}% | unsecured ${(ur * 100).toFixed(0)}%.`, actions, confidence: totalBal ? 0.8 : 0.9 };
}

function taxOld(taxable) {
  const slabs = [[250000, 0], [250000, 0.05], [500000, 0.2], [Infinity, 0.3]];
  let rem = taxable, tax = 0;
  for (const [band, rate] of slabs) {
    if (rem <= 0) break;
    const portion = Math.min(rem, band);
    tax += portion * rate;
    rem -= portion;
  }
  return tax;
}

function taxNew(taxable) {
  const slabs = [[300000, 0], [300000, 0.05], [300000, 0.1], [300000, 0.15], [300000, 0.2], [Infinity, 0.3]];
  let rem = taxable, tax = 0;
  for (const [band, rate] of slabs) {
    if (rem <= 0) break;
    const portion = Math.min(rem, band);
    tax += portion * rate;
    rem -= portion;
  }
  return tax;
}

function tax() {
  const income = p.cash_flow.monthly_income * 12;
  const t = p.tax;
  const deductions = Math.min(t.section_80c, 150000) + Math.min(t.section_80d, 50000) + Math.min(t.home_loan_interest, 200000);
  const taxableOld = Math.max(income - deductions, 0);
  const taxableNew = income;
  const old = taxOld(taxableOld);
  const nu = taxNew(taxableNew);
  const useOld = t.prefers_old_regime || old < nu;
  const chosen = useOld ? old : nu;
  const eff = income ? chosen / income : 0;
  const score = clamp(100 - eff * 250);
  const actions = [];
  if (!useOld && old + 5000 < nu) actions.push("Switch to old regime; you save more with deductions.");
  if (useOld && t.section_80c < 150000) actions.push(`Utilize remaining 80C limit of ₹${fmt(150000 - t.section_80c)} via PPF/ELSS/EPF.`);
  if (t.section_80d < 25000) actions.push("Increase health insurance premium to fully use 80D (₹25k for non-seniors).");
  return { name: "Tax Efficiency", score, rationale: `Effective tax rate ${(eff * 100).toFixed(1)}%; chosen regime: ${useOld ? "old" : "new"}.`, actions, confidence: 0.75 };
}

function fv(pv, r, y) { return pv * (1 + r) ** y; }
function fvSeries(pmt, r, y) { return r === 0 ? pmt * y : pmt * (((1 + r) ** y - 1) / r); }

function retire() {
  const ret = p.retirement;
  const yrs = Math.max(ret.retirement_age - p.profile.age, 0);
  const inflated = ret.post_retirement_monthly_expense * (1 + ret.inflation) ** yrs;
  const required = inflated * 12 / Math.max(ret.expected_return_post_retirement, 0.0001);
  const future = fv(ret.current_corpus, ret.expected_return_pre_retirement, yrs) + fvSeries(ret.monthly_contribution, ret.expected_return_pre_retirement / 12, yrs * 12);
  const coverage = required ? future / required : 1;
  const actions = [];
  if (coverage < 1) actions.push(`Increase retirement SIP by ₹${fmt((required - future) / (yrs * 12 || 1))} per month to close gap.`);
  else actions.push("Retirement plan on track; review yearly to reflect salary and inflation.");
  return { name: "Retirement Readiness", score: clamp(coverage * 100), rationale: `Coverage ${(coverage * 100).toFixed(0)}% of required corpus (~₹${fmt(required)} needed).`, actions, confidence: yrs > 0 ? 0.7 : 0.6 };
}

const pillars = [emerg(), insurance(), diversify(), debt(), tax(), retire()];
const overall = pillars.reduce((s, p) => s + p.score, 0) / pillars.length;

console.log(JSON.stringify({ overall: +overall.toFixed(1), pillars, version: "cli", currency: "INR" }, null, 2));
