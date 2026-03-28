# Money Health Score

A 5‑minute onboarding and scoring experience that returns a comprehensive Money Health Score across six dimensions for Indian consumers: emergency preparedness, insurance coverage, investment diversification, debt health, tax efficiency, and retirement readiness.

## What’s inside
- **backend/** – FastAPI microservice with scoring engine (`/score/run`).
- **frontend/** – Next.js app (App Router) with a guided multi‑step form and score visualisation.

## Quick start (local dev)
1) Backend
```bash
cd backend
python -m venv .venv
source .venv/Scripts/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Open http://127.0.0.1:8000/docs for interactive API.

2) Frontend
```bash
cd frontend
npm install
npm run dev
```
The app defaults to `NEXT_PUBLIC_API_BASE=http://localhost:8000`.

## API
- `POST /score/run` – body follows `backend/app/sample_payload.json`.
- `GET /score/sample` – returns the sample payload.

## Architecture notes
- Scoring logic lives in `backend/app/scoring.py` and is stateless/pure for easy versioning.
- Pillar scores provide rationales + actionable next steps in rupees.
- Frontend uses a simple stepper with a JSON preview before submission; load the prefilled sample for a 1‑click demo.

## Demo script
1) Run backend + frontend.
2) Open `http://localhost:3000`, click “Load Sample”, then “Score me”.
3) Review pillar cards and actions; tweak inputs (e.g., reduce emergency cash) to see live impact.
