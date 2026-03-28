from typing import List, Optional

from pydantic import BaseModel, Field, validator


class UserProfile(BaseModel):
    name: str
    age: int
    city: Optional[str] = None
    dependents: int = Field(ge=0, default=0)
    risk_profile: str = Field(default="moderate", description="conservative | moderate | aggressive")


class IncomeExpense(BaseModel):
    monthly_income: float = Field(..., ge=0)
    monthly_expense: float = Field(..., ge=0)
    household_members: int = Field(default=1, ge=1)


class EmergencyInfo(BaseModel):
    liquid_assets: float = Field(..., ge=0, description="Cash, savings, liquid MF")
    sweep_fd: bool = False


class InsurancePolicy(BaseModel):
    category: str = Field(..., description="term | health | motor | other")
    sum_assured: float = Field(..., ge=0)
    annual_premium: float = Field(..., ge=0)
    members_covered: int = Field(default=1, ge=1)
    insurer_claim_ratio: Optional[float] = Field(
        default=None, description="If provided, expected claim settlement ratio between 0-1"
    )


class Investment(BaseModel):
    asset_class: str = Field(
        ...,
        description="equity | debt | gold | real_estate | cash | international | crypto",
    )
    value: float = Field(..., ge=0)

    @validator("asset_class")
    def normalize_class(cls, v: str) -> str:
        return v.lower()


class Debt(BaseModel):
    kind: str = Field(..., description="home | auto | personal | credit_card | education | other")
    balance: float = Field(..., ge=0)
    interest_rate: float = Field(..., ge=0)
    monthly_emi: float = Field(..., ge=0)
    secured: bool = True


class TaxInfo(BaseModel):
    prefers_old_regime: bool = False
    section_80c: float = Field(default=0, ge=0)
    section_80d: float = Field(default=0, ge=0)
    home_loan_interest: float = Field(default=0, ge=0)  # Section 24(b)
    capital_gains: float = Field(default=0)


class RetirementInfo(BaseModel):
    current_corpus: float = Field(..., ge=0)
    monthly_contribution: float = Field(default=0, ge=0)
    current_age: int = Field(..., ge=18)
    retirement_age: int = Field(..., ge=25)
    post_retirement_monthly_expense: float = Field(..., ge=0)
    expected_return_pre_retirement: float = Field(default=0.10, ge=0)
    expected_return_post_retirement: float = Field(default=0.04, ge=0)
    inflation: float = Field(default=0.05, ge=0)


class ScoreRequest(BaseModel):
    profile: UserProfile
    cash_flow: IncomeExpense
    emergency: EmergencyInfo
    insurance: List[InsurancePolicy] = []
    investments: List[Investment] = []
    debts: List[Debt] = []
    tax: TaxInfo
    retirement: RetirementInfo


class PillarScore(BaseModel):
    name: str
    score: float
    rationale: str
    actions: List[str] = []
    confidence: float = 0.7


class ScoreResponse(BaseModel):
    overall: float
    pillars: List[PillarScore]
    version: str = "v1.0.0"
    currency: str = "INR"
