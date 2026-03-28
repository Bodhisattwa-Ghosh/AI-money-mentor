"""
Lightweight HTTP server replacement for FastAPI when pip/network is unavailable.
Serves:
  GET  /health          -> {"status": "ok"}
  GET  /score/sample    -> sample payload JSON if present
  POST /score/run       -> runs the scoring logic and returns scores
"""
import json
import math
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from typing import Dict, Any, List


def clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def format_money(amount: float) -> str:
    if amount >= 1e7:
        return f"{amount/1e7:.1f}Cr"
    if amount >= 1e5:
        return f"{amount/1e5:.1f}L"
    if amount >= 1e3:
        return f"{amount/1e3:.1f}k"
    return f"{amount:.0f}"


def score_emergency(data: Dict[str, Any], cash_flow: Dict[str, Any]) -> Dict[str, Any]:
    expenses = max(cash_flow.get("monthly_expense", 0), 1)
    months = data.get("liquid_assets", 0) / expenses
    base = clamp((months / 6) * 80)
    sweep_bonus = 15 if data.get("sweep_fd") else 0
    score = clamp(base + sweep_bonus)
    actions: List[str] = []
    if months < 3:
        needed = 3 * expenses - data.get("liquid_assets", 0)
        actions.append(f"Move ₹{format_money(needed)} into a liquid/overnight fund to reach 3 months of expenses.")
    elif months < 6:
        needed = 6 * expenses - data.get("liquid_assets", 0)
        actions.append(f"Target ₹{format_money(needed)} more in emergency buffer over next 6 months.")
    if not data.get("sweep_fd"):
        actions.append("Enable sweep FD/auto‑sweep on salary account to keep idle cash productive.")
    rationale = f"{months:.1f} months of expenses covered."
    confidence = 0.85 if data.get("liquid_assets", 0) > 0 else 0.6
    return {"name": "Emergency Preparedness", "score": score, "rationale": rationale, "actions": actions, "confidence": confidence}


def score_insurance(insurance: List[Dict[str, Any]], cash_flow: Dict[str, Any]) -> Dict[str, Any]:
    annual_income = cash_flow.get("monthly_income", 0) * 12
    members = max(cash_flow.get("household_members", 1), 1)
    term_cover = sum(p.get("sum_assured", 0) for p in insurance if p.get("category", "").lower() == "term")
    health_cover = sum(p.get("sum_assured", 0) for p in insurance if p.get("category", "").lower() == "health")
    life_ratio = term_cover / max(annual_income * 10, 1)
    health_per_head = health_cover / members if members else 0
    life_score = clamp(life_ratio * 60)
    health_score = clamp((health_per_head / 500000) * 40)
    score = clamp(life_score + health_score)
    actions: List[str] = []
    if life_ratio < 1:
        shortfall = annual_income * 10 - term_cover
        actions.append(f"Add term cover of ~₹{format_money(shortfall)} to reach 10x annual income.")
    if health_per_head < 500000:
        add_cover = 500000 * members - health_cover
        actions.append(f"Top up family floater by ₹{format_money(add_cover)} to ₹5L per member.")
    rationale = f"Term cover {life_ratio*100:.0f}% of 10× income; health cover ~₹{format_money(health_per_head)} per member."
    confidence = 0.75 if term_cover or health_cover else 0.55
    return {"name": "Insurance Coverage", "score": score, "rationale": rationale, "actions": actions, "confidence": confidence}


def diversification_index(breakdown: Dict[str, float]) -> float:
    total = sum(breakdown.values())
    if total <= 0:
        return 0.0
    weights = [v / total for v in breakdown.values() if v > 0]
    hhi = sum(w * w for w in weights)
    max_classes = len(weights) if weights else 1
    ideal_hhi = 1 / max_classes if max_classes else 1
    normalized = 1 - (hhi - ideal_hhi) / (1 - ideal_hhi) if max_classes > 1 else 0
    return normalized


def score_diversification(investments: List[Dict[str, Any]]) -> Dict[str, Any]:
    breakdown: Dict[str, float] = {}
    for inv in investments:
        asset = inv.get("asset_class", "").lower()
        breakdown[asset] = breakdown.get(asset, 0) + inv.get("value", 0)
    normalized = diversification_index(breakdown)
    score = clamp(normalized * 100)
    actions: List[str] = []
    total = sum(breakdown.values())
    rationale = "No investments yet."
    if total > 0:
        hhi = sum((v / total) ** 2 for v in breakdown.values() if v > 0)
        rationale = f"Asset concentration index (HHI): {hhi:.2f}. Diversity score {score:.0f}."
        if breakdown.get("gold", 0) / total < 0.05:
            actions.append("Add 5–10% gold ETF to hedge domestic equity.")
        if breakdown.get("international", 0) / total < 0.1:
            actions.append("Add 10–20% international equity for currency hedge.")
        if hhi > 0.35:
            actions.append("Reduce single-asset concentration via staggered rebalancing.")
    else:
        actions.append("Start with a 60/20/10/10 split across equity/debt/gold/international.")
    confidence = 0.8 if total > 0 else 0.6
    return {"name": "Investment Diversification", "score": score, "rationale": rationale, "actions": actions, "confidence": confidence}


def score_debt(debts: List[Dict[str, Any]], cash_flow: Dict[str, Any]) -> Dict[str, Any]:
    income = max(cash_flow.get("monthly_income", 0), 1)
    total_emi = sum(d.get("monthly_emi", 0) for d in debts)
    total_balance = sum(d.get("balance", 0) for d in debts)
    unsecured_balance = sum(d.get("balance", 0) for d in debts if (not d.get("secured", True)) or d.get("kind") in {"personal", "credit_card"})
    dti = total_emi / income
    unsecured_ratio = unsecured_balance / total_balance if total_balance else 0
    score = clamp(100 - max(0, dti - 0.3) * 200 - unsecured_ratio * 30)
    actions: List[str] = []
    if dti > 0.4:
        actions.append("Keep EMIs under 40% of net income; consider refinancing or prepaying high APR loans.")
    if unsecured_ratio > 0.25:
        actions.append("Pay down personal/credit card balances to under 25% of total debt.")
    if total_balance == 0:
        actions.append("No debt outstanding — maintain this buffer for credit score health.")
    rationale = f"DTI {dti*100:.0f}% | unsecured {unsecured_ratio*100:.0f}%."
    confidence = 0.8 if total_balance else 0.9
    return {"name": "Debt Health", "score": score, "rationale": rationale, "actions": actions, "confidence": confidence}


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


def score_tax(tax_info: Dict[str, Any], cash_flow: Dict[str, Any]) -> Dict[str, Any]:
    income = cash_flow.get("monthly_income", 0) * 12
    deductions = min(tax_info.get("section_80c", 0), 150000) + min(tax_info.get("section_80d", 0), 50000) + min(
        tax_info.get("home_loan_interest", 0), 200000
    )
    taxable_old = max(income - deductions, 0)
    taxable_new = income
    tax_old = compute_tax_old_regime(taxable_old)
    tax_new = compute_tax_new_regime(taxable_new)
    chosen_old = tax_info.get("prefers_old_regime", False) or tax_old < tax_new
    chosen_tax = tax_old if chosen_old else tax_new
    effective_rate = chosen_tax / income if income else 0
    score = clamp(100 - effective_rate * 250)
    actions: List[str] = []
    if not chosen_old and tax_old + 5000 < tax_new:
        actions.append("Switch to old regime; you save more with deductions.")
    if chosen_old and tax_info.get("section_80c", 0) < 150000:
        actions.append(f"Utilize remaining 80C limit of ₹{format_money(150000 - tax_info.get('section_80c', 0))} via PPF/ELSS/EPF.")
    if tax_info.get("section_80d", 0) < 25000:
        actions.append("Increase health insurance premium to fully use 80D (₹25k for non-seniors).")
    rationale = f"Effective tax rate {effective_rate*100:.1f}%; chosen regime: {'old' if chosen_old else 'new'}."
    confidence = 0.75
    return {"name": "Tax Efficiency", "score": score, "rationale": rationale, "actions": actions, "confidence": confidence}


def future_value(principal: float, rate: float, years: int) -> float:
    return principal * (1 + rate) ** years


def future_value_series(payment: float, rate: float, years: int) -> float:
    if rate == 0:
        return payment * years
    return payment * (((1 + rate) ** years - 1) / rate)


def score_retirement(ret: Dict[str, Any], profile: Dict[str, Any]) -> Dict[str, Any]:
    yrs = max(ret.get("retirement_age", 0) - profile.get("age", 0), 0)
    inflated_expense = ret.get("post_retirement_monthly_expense", 0) * (1 + ret.get("inflation", 0.05)) ** yrs
    required_corpus = inflated_expense * 12 / max(ret.get("expected_return_post_retirement", 0.04), 0.0001)
    future_corpus = future_value(
        ret.get("current_corpus", 0), ret.get("expected_return_pre_retirement", 0.1), yrs
    ) + future_value_series(
        ret.get("monthly_contribution", 0), ret.get("expected_return_pre_retirement", 0.1) / 12, yrs * 12
    )
    coverage = future_corpus / required_corpus if required_corpus else 1
    score = clamp(coverage * 100)
    actions: List[str] = []
    if coverage < 1:
        gap = required_corpus - future_corpus
        monthly_needed = gap / (yrs * 12 or 1)
        actions.append(f"Increase retirement SIP by ₹{format_money(monthly_needed)} per month to close gap.")
    else:
        actions.append("Retirement plan on track; review yearly to reflect salary and inflation.")
    rationale = f"Coverage {coverage*100:.0f}% of required corpus (~₹{format_money(required_corpus)} needed)."
    confidence = 0.7 if yrs > 0 else 0.6
    return {"name": "Retirement Readiness", "score": score, "rationale": rationale, "actions": actions, "confidence": confidence}


def run_score(payload: Dict[str, Any]) -> Dict[str, Any]:
    profile = payload.get("profile", {})
    cash_flow = payload.get("cash_flow", {})
    emergency = payload.get("emergency", {})
    insurance = payload.get("insurance", [])
    investments = payload.get("investments", [])
    debts = payload.get("debts", [])
    tax_info = payload.get("tax", {})
    retirement = payload.get("retirement", {})

    pillars = [
        score_emergency(emergency, cash_flow),
        score_insurance(insurance, cash_flow),
        score_diversification(investments),
        score_debt(debts, cash_flow),
        score_tax(tax_info, cash_flow),
        score_retirement(retirement, profile),
    ]
    overall = sum(p["score"] for p in pillars) / len(pillars) if pillars else 0
    return {"overall": round(overall, 1), "pillars": pillars, "version": "mock-1.0.0", "currency": "INR"}


class Handler(BaseHTTPRequestHandler):
    def _set_headers(self, status=200, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_OPTIONS(self):
        self._set_headers()

    def do_GET(self):
        if self.path == "/health":
            self._set_headers()
            self.wfile.write(json.dumps({"status": "ok"}).encode())
            return
        if self.path == "/score/sample":
            sample_path = Path(__file__).parent / "app" / "sample_payload.json"
            if sample_path.exists():
                self._set_headers()
                self.wfile.write(sample_path.read_bytes())
            else:
                self._set_headers(404)
                self.wfile.write(b'{"detail": "sample not found"}')
            return
        self._set_headers(404)
        self.wfile.write(b'{"detail": "not found"}')

    def do_POST(self):
        if self.path != "/score/run":
            self._set_headers(404)
            self.wfile.write(b'{"detail": "not found"}')
            return
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(body.decode() or "{}")
            result = run_score(payload)
            self._set_headers()
            self.wfile.write(json.dumps(result).encode())
        except Exception as exc:  # noqa: BLE001
            self._set_headers(500)
            msg = {"detail": f"error: {exc}"}
            self.wfile.write(json.dumps(msg).encode())


def main():
    server = ThreadingHTTPServer(("0.0.0.0", 8000), Handler)
    log_path = Path(__file__).parent / "mock_server.runtime.log"
    log_path.write_text("mock server starting\n")
    print("Mock server running on http://0.0.0.0:8000")
    try:
        server.serve_forever()
    except Exception as exc:  # noqa: BLE001
        log_path.write_text(f"server crashed: {exc}\n")
        raise


if __name__ == "__main__":
    main()
