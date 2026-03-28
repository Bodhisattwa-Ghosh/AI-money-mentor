"use client";

import { useMemo, useState } from "react";
import { computeScore, ScoreResponse } from "../lib/scoring";

type FormState = {
  profile: {
    name: string;
    age: number;
    city: string;
    dependents: number;
    risk_profile: string;
  };
  cash_flow: {
    monthly_income: number;
    monthly_expense: number;
    household_members: number;
  };
  emergency: {
    liquid_assets: number;
    sweep_fd: boolean;
  };
  insurance: {
    term_cover: number;
    health_cover: number;
    health_members: number;
  };
  investments: {
    equity: number;
    debt: number;
    gold: number;
    international: number;
  };
  debts: {
    home_balance: number;
    home_emi: number;
    credit_balance: number;
    credit_emi: number;
  };
  tax: {
    prefers_old_regime: boolean;
    section_80c: number;
    section_80d: number;
    home_loan_interest: number;
  };
  retirement: {
    current_corpus: number;
    monthly_contribution: number;
    retirement_age: number;
    post_retirement_monthly_expense: number;
  };
};

const sample: FormState = {
  profile: { name: "Asha", age: 32, city: "Bengaluru", dependents: 2, risk_profile: "moderate" },
  cash_flow: { monthly_income: 150000, monthly_expense: 90000, household_members: 4 },
  emergency: { liquid_assets: 250000, sweep_fd: true },
  insurance: { term_cover: 10000000, health_cover: 1000000, health_members: 4 },
  investments: { equity: 1200000, debt: 400000, gold: 150000, international: 200000 },
  debts: { home_balance: 3500000, home_emi: 28000, credit_balance: 50000, credit_emi: 5000 },
  tax: { prefers_old_regime: false, section_80c: 120000, section_80d: 18000, home_loan_interest: 180000 },
  retirement: {
    current_corpus: 850000,
    monthly_contribution: 25000,
    retirement_age: 60,
    post_retirement_monthly_expense: 70000,
  },
};

const steps = [
  "Profile",
  "Income & Emergency",
  "Insurance & Assets",
  "Debt, Tax & Retirement",
  "Review & Score",
];

export default function Page() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(sample);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ScoreResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (path: string, value: string | number | boolean) => {
    setForm((prev) => {
      const next: any = { ...prev };
      const keys = path.split(".");
      let cursor = next;
      for (let i = 0; i < keys.length - 1; i++) {
        cursor[keys[i]] = { ...cursor[keys[i]] };
        cursor = cursor[keys[i]];
      }
      cursor[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const buildPayload = (): any => ({
    profile: form.profile,
    cash_flow: form.cash_flow,
    emergency: form.emergency,
    insurance: [
      {
        category: "term",
        sum_assured: form.insurance.term_cover,
        annual_premium: 0,
        members_covered: 1,
        insurer_claim_ratio: 0.96,
      },
      {
        category: "health",
        sum_assured: form.insurance.health_cover,
        annual_premium: 0,
        members_covered: form.insurance.health_members,
        insurer_claim_ratio: 0.93,
      },
    ],
    investments: [
      { asset_class: "equity", value: form.investments.equity },
      { asset_class: "debt", value: form.investments.debt },
      { asset_class: "gold", value: form.investments.gold },
      { asset_class: "international", value: form.investments.international },
    ],
    debts: [
      { kind: "home", balance: form.debts.home_balance, monthly_emi: form.debts.home_emi, interest_rate: 0.085, secured: true },
      {
        kind: "credit_card",
        balance: form.debts.credit_balance,
        monthly_emi: form.debts.credit_emi,
        interest_rate: 0.36,
        secured: false,
      },
    ],
    tax: form.tax,
    retirement: {
      current_corpus: form.retirement.current_corpus,
      monthly_contribution: form.retirement.monthly_contribution,
      current_age: form.profile.age,
      retirement_age: form.retirement.retirement_age,
      post_retirement_monthly_expense: form.retirement.post_retirement_monthly_expense,
      expected_return_pre_retirement: 0.1,
      expected_return_post_retirement: 0.04,
      inflation: 0.05,
    },
  });

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? (typeof window !== "undefined" ? window.location.origin : undefined);

  const submit = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    const payload = buildPayload();

    const useLocal = () => {
      const data = computeScore(payload);
      setResult(data);
      setStep(steps.length - 1);
      setError(null);
    };

    if (!API_BASE) {
      useLocal();
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/score/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`API error ${res.status}`);
      const data = (await res.json()) as ScoreResponse;
      setResult(data);
      setStep(steps.length - 1);
    } catch (err: any) {
      useLocal();
    } finally {
      setLoading(false);
    }
  };

  const totalInvested = useMemo(
    () => form.investments.equity + form.investments.debt + form.investments.gold + form.investments.international,
    [form.investments],
  );

  return (
    <div className="container">
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, marginBottom: 12 }}>
        <div>
          <div className="pill">Money Health Score · India</div>
          <h1 style={{ margin: "8px 0 6px", fontSize: 32 }}>5-minute financial check-up</h1>
          <p style={{ color: "var(--muted)", maxWidth: 620 }}>
            Securely gather essentials, score across six pillars, and get rupee-priced actions you can do today.
          </p>
        </div>
        <div className="score-ring">
          <div className="score-badge">{result ? result.overall : "—"}</div>
        </div>
      </header>

      <div className="stepper">
        {steps.map((label, idx) => (
          <div key={label} className={`step ${idx === step ? "active" : ""}`}>
            {idx + 1}. {label}
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        {step === 0 && (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
            <Field label="Name" value={form.profile.name} onChange={(v) => handleChange("profile.name", v)} />
            <Field type="number" label="Age" value={form.profile.age} onChange={(v) => handleChange("profile.age", Number(v))} />
            <Field label="City" value={form.profile.city} onChange={(v) => handleChange("profile.city", v)} />
            <Field
              type="number"
              label="Dependents"
              value={form.profile.dependents}
              onChange={(v) => handleChange("profile.dependents", Number(v))}
            />
            <Select
              label="Risk Profile"
              value={form.profile.risk_profile}
              onChange={(v) => handleChange("profile.risk_profile", v)}
              options={["conservative", "moderate", "aggressive"]}
            />
          </div>
        )}

        {step === 1 && (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
            <Field
              type="number"
              label="Monthly Income (₹)"
              value={form.cash_flow.monthly_income}
              onChange={(v) => handleChange("cash_flow.monthly_income", Number(v))}
            />
            <Field
              type="number"
              label="Monthly Expense (₹)"
              value={form.cash_flow.monthly_expense}
              onChange={(v) => handleChange("cash_flow.monthly_expense", Number(v))}
            />
            <Field
              type="number"
              label="Household Members"
              value={form.cash_flow.household_members}
              onChange={(v) => handleChange("cash_flow.household_members", Number(v))}
            />
            <Field
              type="number"
              label="Liquid Assets (₹) (cash + savings + liquid MF)"
              value={form.emergency.liquid_assets}
              onChange={(v) => handleChange("emergency.liquid_assets", Number(v))}
            />
            <Toggle
              label="Sweep FD enabled on salary account"
              value={form.emergency.sweep_fd}
              onChange={(v) => handleChange("emergency.sweep_fd", v)}
            />
          </div>
        )}

        {step === 2 && (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
            <Field
              type="number"
              label="Term Insurance Cover (₹)"
              value={form.insurance.term_cover}
              onChange={(v) => handleChange("insurance.term_cover", Number(v))}
            />
            <Field
              type="number"
              label="Health Cover (₹ total)"
              value={form.insurance.health_cover}
              onChange={(v) => handleChange("insurance.health_cover", Number(v))}
            />
            <Field
              type="number"
              label="Members Covered (health)"
              value={form.insurance.health_members}
              onChange={(v) => handleChange("insurance.health_members", Number(v))}
            />
            <Field
              type="number"
              label="Equity Investments (₹)"
              value={form.investments.equity}
              onChange={(v) => handleChange("investments.equity", Number(v))}
            />
            <Field
              type="number"
              label="Debt / Fixed Income (₹)"
              value={form.investments.debt}
              onChange={(v) => handleChange("investments.debt", Number(v))}
            />
            <Field
              type="number"
              label="Gold (₹)"
              value={form.investments.gold}
              onChange={(v) => handleChange("investments.gold", Number(v))}
            />
            <Field
              type="number"
              label="International Equity (₹)"
              value={form.investments.international}
              onChange={(v) => handleChange("investments.international", Number(v))}
            />
            <div className="pill" style={{ marginTop: 10 }}>
              Total invested: ₹{totalInvested.toLocaleString("en-IN")}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
            <Field
              type="number"
              label="Home Loan Balance (₹)"
              value={form.debts.home_balance}
              onChange={(v) => handleChange("debts.home_balance", Number(v))}
            />
            <Field
              type="number"
              label="Home Loan EMI (₹)"
              value={form.debts.home_emi}
              onChange={(v) => handleChange("debts.home_emi", Number(v))}
            />
            <Field
              type="number"
              label="Credit/Personal Balance (₹)"
              value={form.debts.credit_balance}
              onChange={(v) => handleChange("debts.credit_balance", Number(v))}
            />
            <Field
              type="number"
              label="Credit/Personal EMI (₹)"
              value={form.debts.credit_emi}
              onChange={(v) => handleChange("debts.credit_emi", Number(v))}
            />
            <Toggle
              label="Prefer Old Tax Regime"
              value={form.tax.prefers_old_regime}
              onChange={(v) => handleChange("tax.prefers_old_regime", v)}
            />
            <Field
              type="number"
              label="Section 80C used (₹)"
              value={form.tax.section_80c}
              onChange={(v) => handleChange("tax.section_80c", Number(v))}
            />
            <Field
              type="number"
              label="Section 80D (₹)"
              value={form.tax.section_80d}
              onChange={(v) => handleChange("tax.section_80d", Number(v))}
            />
            <Field
              type="number"
              label="Home Loan Interest (₹)"
              value={form.tax.home_loan_interest}
              onChange={(v) => handleChange("tax.home_loan_interest", Number(v))}
            />
            <Field
              type="number"
              label="Current Retirement Corpus (₹)"
              value={form.retirement.current_corpus}
              onChange={(v) => handleChange("retirement.current_corpus", Number(v))}
            />
            <Field
              type="number"
              label="Monthly Retirement Contribution (₹)"
              value={form.retirement.monthly_contribution}
              onChange={(v) => handleChange("retirement.monthly_contribution", Number(v))}
            />
            <Field
              type="number"
              label="Retirement Age"
              value={form.retirement.retirement_age}
              onChange={(v) => handleChange("retirement.retirement_age", Number(v))}
            />
            <Field
              type="number"
              label="Post-retirement Monthly Expense (₹)"
              value={form.retirement.post_retirement_monthly_expense}
              onChange={(v) => handleChange("retirement.post_retirement_monthly_expense", Number(v))}
            />
          </div>
        )}

        {step === 4 && (
          <div className="grid" style={{ gap: 12 }}>
            <div className="pill">Ready to score</div>
            <div className="card" style={{ background: "rgba(255,255,255,0.03)" }}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Quick checklist</div>
              <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.5 }}>
                • Profile, income, insurance, assets, debt, tax, and retirement inputs are captured.<br />
                • Click “Score me” to compute your Money Health Score.<br />
                • You can go back to adjust any step before scoring.
              </div>
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 12, marginTop: 18, justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
              ← Back
            </button>
            <button disabled={step >= steps.length - 1} onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}>
              Next →
            </button>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setForm(sample)}>Load Sample</button>
            <button onClick={submit} disabled={loading}>
              {loading ? "Scoring..." : "Score me"}
            </button>
          </div>
        </div>
        {error && <div style={{ color: "#f87171", marginTop: 10 }}>{error}</div>}
      </div>

      {result && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div>
              <div className="pill">Composite Score</div>
              <div style={{ fontSize: 52, fontWeight: 800 }}>{result.overall}</div>
              <p style={{ color: "var(--muted)" }}>Weighted average across 6 pillars with confidence bands.</p>
            </div>
            <div className="score-ring" style={{ width: 150, height: 150 }}>
              <div className="score-badge" style={{ fontSize: 40 }}>{result.overall}</div>
            </div>
          </div>

          <div className="pillars" style={{ marginTop: 18 }}>
            {result.pillars.map((p) => (
              <div key={p.name} className="card" style={{ background: "rgba(255,255,255,0.02)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 18 }}>{p.name}</div>
                    <div style={{ color: "var(--muted)", fontSize: 13 }}>{p.rationale}</div>
                  </div>
                  <div style={{ fontSize: 32, fontWeight: 800 }}>{p.score.toFixed(0)}</div>
                </div>
                <div className="actions">
                  {p.actions.length === 0 ? "No immediate actions" : p.actions.map((a) => <div key={a}>• {a}</div>)}
                </div>
                <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 8 }}>Confidence: {(p.confidence * 100).toFixed(0)}%</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type FieldProps = {
  label: string;
  value: string | number;
  type?: "text" | "number";
  onChange: (value: string) => void;
};

function Field({ label, value, onChange, type = "text" }: FieldProps) {
  return (
    <div>
      <label>{label}</label>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

type SelectProps = { label: string; value: string; options: string[]; onChange: (value: string) => void };
function Select({ label, value, options, onChange }: SelectProps) {
  return (
    <div>
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

type ToggleProps = { label: string; value: boolean; onChange: (value: boolean) => void };
function Toggle({ label, value, onChange }: ToggleProps) {
  return (
    <div>
      <label>{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <button
          type="button"
          style={{
            background: value ? "linear-gradient(120deg, var(--accent), #22d3ee)" : "rgba(255,255,255,0.06)",
            color: value ? "#0f172a" : "var(--muted)",
          }}
          onClick={() => onChange(!value)}
        >
          {value ? "Yes" : "No"}
        </button>
      </div>
    </div>
  );
}
