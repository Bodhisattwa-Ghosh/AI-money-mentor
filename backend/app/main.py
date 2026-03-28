from datetime import datetime
from pathlib import Path
from typing import Any, Dict
import json

from fastapi import Body, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware

from .schemas import ScoreRequest, ScoreResponse
from .scoring import run_score
from .openrouter_client import summarize_score, OpenRouterError

app = FastAPI(
    title="Money Health Score API",
    version="1.0.0",
    description="Compute holistic financial wellness scores for Indian consumers.",
)

# Simple CORS for local dev; tighten in production
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> Dict[str, Any]:
    return {"status": "ok", "ts": datetime.utcnow().isoformat() + "Z"}


@app.get("/")
async def root() -> Dict[str, Any]:
    """
    Simple index to help discover available endpoints.
    """
    return {
        "name": "Money Health Score API",
        "version": app.version,
        "endpoints": {
            "GET /health": "Basic uptime check",
            "POST /score/run": "Compute scores from ScoreRequest payload",
            "POST /score/explain": "Compute scores and get brief explanation",
            "POST /api/gemini": "Alias for /score/run used by the frontend",
            "GET /score/sample": "Return sample request payload if present",
        },
    }


@app.get("/favicon.ico")
async def favicon() -> Response:
    """Avoid noisy 404s in logs when browsers request a favicon."""
    return Response(status_code=204)


@app.post("/score/run", response_model=ScoreResponse)
async def score_run(payload: ScoreRequest = Body(...)) -> ScoreResponse:
    return run_score(payload)


@app.post("/score/explain")
async def score_explain(
    payload: ScoreRequest = Body(...),
    focus: str | None = Query(default=None, description="Optional area to emphasize"),
) -> dict[str, Any]:
    """
    Compute the score, then request a short explanation from OpenRouter.
    Requires OPENROUTER_API_KEY in the environment.
    """
    score = run_score(payload)
    try:
        summary = summarize_score(score.dict(), explanation_focus=focus)
    except OpenRouterError as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    return {"score": score, "summary": summary}


@app.post("/api/gemini", response_model=ScoreResponse)
async def score_run_alias(payload: ScoreRequest = Body(...)) -> ScoreResponse:
    """
    Alias for clients expecting a /api/gemini endpoint; delegates to /score/run.
    """
    return run_score(payload)


@app.get("/api/gemini")
async def score_run_alias_get() -> Dict[str, str]:
    return {
        "detail": "Use POST /api/gemini with a ScoreRequest JSON body. See GET /score/sample for a sample payload."
    }


def load_sample() -> Dict[str, Any]:
    sample_path = Path(__file__).parent / "sample_payload.json"
    if sample_path.exists():
        return json.loads(sample_path.read_text())
    return {}


@app.get("/score/sample")
async def sample_request() -> Any:
    payload = load_sample()
    if payload:
        return payload
    return {"detail": "sample not found"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
