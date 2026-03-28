import os
import requests
from typing import Optional, List, Dict, Any


OPENROUTER_BASE_URL = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "openrouter/auto")


class OpenRouterError(Exception):
    pass


def summarize_score(score_payload: Dict[str, Any], explanation_focus: Optional[str] = None) -> str:
    """
    Call OpenRouter chat completions to turn the numeric score into a concise, human-friendly summary.
    """
    if not OPENROUTER_API_KEY:
        raise OpenRouterError("OPENROUTER_API_KEY not set")

    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "Content-Type": "application/json",
        "HTTP-Referer": os.getenv("OPENROUTER_REFERER", "http://localhost"),
        "X-Title": os.getenv("OPENROUTER_TITLE", "Money Health Score"),
    }

    prompt = (
        "You are a financial planner for Indian consumers. "
        "Given a Money Health Score JSON with overall and pillar scores, write a 4-line summary: "
        "1) overall level and confidence, 2) top 2 strengths, 3) top 2 fixes with rupee amounts if present, "
        "4) one call-to-action. Be concise, no bullet symbols, no markdown."
    )
    if explanation_focus:
        prompt += f" Focus especially on: {explanation_focus}."

    data = {
        "model": OPENROUTER_MODEL,
        "messages": [
            {"role": "system", "content": prompt},
            {"role": "user", "content": f"Score JSON: {score_payload}"},
        ],
    }

    resp = requests.post(f"{OPENROUTER_BASE_URL}/chat/completions", headers=headers, json=data, timeout=30)
    if resp.status_code >= 300:
        raise OpenRouterError(f"OpenRouter API error {resp.status_code}: {resp.text}")
    content = resp.json()["choices"][0]["message"]["content"]
    return content.strip()
