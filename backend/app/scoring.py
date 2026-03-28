import math
from typing import Dict, List, Tuple

from .schemas import PillarScore, ScoreRequest, ScoreResponse


def clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def format_money(amount: float) -> str:
    # Compact INR formatting without external deps
    if amount >= 1e7:
        return f"{amount/1e7:.1f}Cr"
    if amount >= 1e5:
        return f"{amount/1e5:.1f}L"
    if amount >= 1e3:
        return f"{amount/1e3:.1f}k"
    return f"{amount:.0f}"


def score_emergency(data: ScoreRequest) -> PillarScore:
    expenses = max(data.cash_flow.monthly_expense, 1)
    months = data.emergency.liquid_assets / expenses
    base = clamp((months / 6) * 80)
    sweep_bonus = 15 if data.emergency.sweep_fd else 0
    score = clamp(base + sweep_bonus)
    actions = []
    if months < 3:
        needed = 3 * expenses - data.emergency.liquid_assets
        actions.append(
            f"Move ₹{format_money(needed)} into a liquid/overnight fund to reach 3 months of expenses."
        )
    elif months < 6:
        needed = 6 * expenses - data.emergency.liquid_assets
        actions.append(f"Target ₹{format_money(needed)} more in emergency buffer over next 6 months.")
    if not data.emergency.sweep_fd:
        actions.append("Enable sweep FD/auto‑sweep on salary account to keep idle cash productive.")
    rationale = f"{months:.1f} months of expenses covered."
    confidence = 0.85 if data.emergency.liquid_assets > 0 else 0.6
    return PillarScore(name="Emergency Preparedness", score=score, rationale=rationale, actions=actions, confidence=confidence)


def score_insurance(data: ScoreRequest) -> PillarScore:
    annual_income = data.cash_flow.monthly_income * 12
    term_cover = sum(p.sum_assured for p in data.insurance if p.category.lower() == "term")
    health_cover = sum(p.sum_assured for p in data.insurance if p.category.lower() == "health")
    members = max(data.cash_flow.household_members, 1)
    life_ratio = term_cover / max(annual_income * 10, 1)
    health_per_head = health_cover / members if members else 0
    life_score = clamp(life_ratio * 60)
    health_score = clamp((health_per_head / 500000) * 40)
    score = clamp(life_score + health_score)
    actions = []
    if life_ratio < 1:
        shortfall = annual_income * 10 - term_cover
        actions.append(f"Add term cover of ~₹{format_money(shortfall)} to reach 10x annual income.")
    if health_per_head < 500000:
        add_cover = 500000 * members - health_cover
        actions.append(f"Top up family floater by ₹{format_money(add_cover)} to ₹5L per member.")
    rationale = (
        f"Term cover {life_ratio*100:.0f}% of 10× income; health cover ~₹{format_money(health_per_head)} per member."
    )
    confidence = 0.75 if term_cover or health_cover else 0.55
    return PillarScore(name="Insurance Coverage", score=score, rationale=rationale, actions=actions, confidence=confidence)


def diversification_index(breakdown: Dict[str, float]) -> Tuple[float, float]:
    total = sum(breakdown.values())
    if total <= 0:
        return 0.0, 0.0
    weights = [v / total for v in breakdown.values() if v > 0]
    hhi = sum(w * w for w in weights)  # Herfindahl
    max_classes = len(weights) if weights else 1
    ideal_hhi = 1 / max_classes if max_classes else 1
    normalized = 1 - (hhi - ideal_hhi) / (1 - ideal_hhi) if max_classes > 1 else 0
    return normalized, hhi


def score_diversification(data: ScoreRequest) -> PillarScore:
    breakdown: Dict[str, float] = {}
    for inv in data.investments:
        breakdown[inv.asset_class] = breakdown.get(inv.asset_class, 0) + inv.value
    normalized, hhi = diversification_index(breakdown)
    score = clamp(normalized * 100)
    actions = []
    total = sum(breakdown.values())
    rationale = "No investments yet."
    if total > 0:
        rationale = f"Asset concentration index (HHI): {hhi:.2f}. Diversity score {score:.0f}."
        # Suggest adding missing low-correlation assets
        if breakdown.get("gold", 0) / total < 0.05:
            actions.append("Add 5–10% gold ETF to hedge domestic equity.")
        if breakdown.get("international", 0) / total < 0.1:
            actions.append("Add 10–20% international equity for currency hedge.")
        if hhi > 0.35:
            actions.append("Reduce single-asset concentration via staggered rebalancing.")
    else:
        actions.append("Start with a 60/20/10/10 split across equity/debt/gold/international.")
    confidence = 0.8 if total > 0 else 0.6
    return PillarScore(name="Investment Diversification", score=score, rationale=rationale, actions=actions, confidence=confidence)


def score_debt(data: ScoreRequest) -> PillarScore:
    income = max(data.cash_flow.monthly_income, 1)
    total_emi = sum(d.monthly_emi for d in data.debts)
    total_balance = sum(d.balance for d in data.debts)
    unsecured_balance = sum(d.balance for d in data.debts if not d.secured or d.kind in {"personal", "credit_card"})
    dti = total_emi / income
    unsecured_ratio = unsecured_balance / total_balance if total_balance else 0
    score = clamp(100 - max(0, dti - 0.3) * 200 - unsecured_ratio * 30)
    actions = []
    if dti > 0.4:
        actions.append("Keep EMIs under 40% of net income; consider refinancing or prepaying high APR loans.")
    if unsecured_ratio > 0.25:
        actions.append("Pay down personal/credit card balances to under 25% of total debt.")
    if total_balance == 0:
        actions.append("No debt outstanding — maintain this buffer for credit score health.")
    rationale = f"DTI {dti*100:.0f}% | unsecured {unsecured_ratio*100:.0f}%."
    confidence = 0.8 if total_balance else 0.9
    return PillarScore(name="Debt Health", score=score, rationale=rationale, actions=actions, confidence=confidence)


def compute_tax_old_regime(taxable: float) -> float:
    slabs = [(250000, 0.0), (250000, 0.05), (500000, 0.20), (math.inf, 0.30)]
    remaining = taxable
    tax = 0.0
    for band, rate in slabs:
        if remaining <= 0:
            break
        portion = min(remaining, band)
        tax += portion * rate
        remaining -= portion
    return tax


def compute_tax_new_regime(taxable: float) -> float:
    slabs = [(300000, 0.0), (300000, 0.05), (300000, 0.10), (300000, 0.15), (300000, 0.20), (math.inf, 0.30)]
    remaining = taxable
    tax = 0.0
    for band, rate in slabs:
        if remaining <= 0:
            break
        portion = min(remaining, band)
        tax += portion * rate
        remaining -= portion
    return tax


def score_tax(data: ScoreRequest) -> PillarScore:
    income = data.cash_flow.monthly_income * 12
    deductions = min(data.tax.section_80c, 150000) + min(data.tax.section_80d, 50000) + min(
        data.tax.home_loan_interest, 200000
    )
    taxable_old = max(income - deductions, 0)
    taxable_new = income  # new regime mostly ignores deductions
    tax_old = compute_tax_old_regime(taxable_old)
    tax_new = compute_tax_new_regime(taxable_new)
    chosen_old = data.tax.prefers_old_regime or tax_old < tax_new
    chosen_tax = tax_old if chosen_old else tax_new
    effective_rate = chosen_tax / income if income else 0
    score = clamp(100 - effective_rate * 250)  # heuristic scaling
    actions = []
    if not chosen_old and tax_old + 5000 < tax_new:
        actions.append("Switch to old regime; you save more with deductions.")
    if chosen_old and data.tax.section_80c < 150000:
        actions.append(f"Utilize remaining 80C limit of ₹{format_money(150000 - data.tax.section_80c)} via PPF/ELSS/EPF.")
    if data.tax.section_80d < 25000:
        actions.append("Increase health insurance premium to fully use 80D (₹25k for non-seniors).")
    rationale = f"Effective tax rate {effective_rate*100:.1f}%; chosen regime: {'old' if chosen_old else 'new'}."
    confidence = 0.75
    return PillarScore(name="Tax Efficiency", score=score, rationale=rationale, actions=actions, confidence=confidence)


def future_value(principal: float, rate: float, years: int) -> float:
    return principal * (1 + rate) ** years


def future_value_series(payment: float, rate: float, years: int) -> float:
    if rate == 0:
        return payment * years
    return payment * (((1 + rate) ** years - 1) / rate)


def score_retirement(data: ScoreRequest) -> PillarScore:
    yrs = max(data.retirement.retirement_age - data.retirement.current_age, 0)
    inflated_expense = data.retirement.post_retirement_monthly_expense * (1 + data.retirement.inflation) ** yrs
    required_corpus = inflated_expense * 12 / max(data.retirement.expected_return_post_retirement, 0.0001)
    future_corpus = future_value(
        data.retirement.current_corpus, data.retirement.expected_return_pre_retirement, yrs
    ) + future_value_series(
        data.retirement.monthly_contribution, data.retirement.expected_return_pre_retirement / 12, yrs * 12
    )
    coverage = future_corpus / required_corpus if required_corpus else 1
    score = clamp(coverage * 100)
    actions = []
    if coverage < 1:
        gap = required_corpus - future_corpus
        actions.append(f"Increase retirement SIP by ₹{format_money(gap/ (yrs*12 or 1))} per month to close gap.")
    else:
        actions.append("Retirement plan on track; review yearly to reflect salary and inflation.")
    rationale = f"Coverage {coverage*100:.0f}% of required corpus (~₹{format_money(required_corpus)} needed)."
    confidence = 0.7 if yrs > 0 else 0.6
    return PillarScore(name="Retirement Readiness", score=score, rationale=rationale, actions=actions, confidence=confidence)


def run_score(request: ScoreRequest) -> ScoreResponse:
    pillars = [
        score_emergency(request),
        score_insurance(request),
        score_diversification(request),
        score_debt(request),
        score_tax(request),
        score_retirement(request),
    ]
    overall = sum(p.score for p in pillars) / len(pillars)
    return ScoreResponse(overall=round(overall, 1), pillars=pillars)
