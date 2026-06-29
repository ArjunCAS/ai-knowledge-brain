# 🧠 AI Knowledge Brain

Save any link or note → an LLM **summarizes** and **auto-tags** it → later, **search by meaning** ("that article about agents") and even **ask questions** across everything you've saved.

A personal, AI-powered knowledge base that demonstrates the core skills of modern **AI engineering**: LLM calls, prompting, embeddings, vector search, and Retrieval-Augmented Generation (RAG).

> Built by Arjun Shakthi as a learning + portfolio project. Stack chosen to play to backend (Python/FastAPI) and frontend (Angular) strengths.

---

## ✨ Features (roadmap)
- [ ] Save a URL or a free-text note
- [ ] Auto-fetch & clean web page content
- [ ] AI summary + auto-tags on save
- [ ] Semantic search (find by meaning, not keywords)
- [ ] "Ask your brain" — RAG Q&A over everything you saved
- [ ] Angular web UI
- [ ] Deployed live + clean README (portfolio-ready)

## 🏗️ Architecture
```
                    ┌──────────────────────────────────────────┐
   Angular UI  ───► │  FastAPI backend (Python)                │
   (later)          │                                          │
                    │   INGEST:  url/text                       │
                    │     → fetch & clean (if URL)              │
                    │     → Gemini: summarize + tag             │
                    │     → Gemini: embed → vector              │
                    │     → store (SQLite + vectors)            │
                    │                                          │
                    │   SEARCH:  query → embed → cosine top-k   │
                    │                                          │
                    │   ASK:     query → retrieve top-k         │
                    │     → Gemini: answer using context (RAG)  │
                    └──────────────────────────────────────────┘
```

## 🧰 Tech Stack
| Layer | Choice | Why |
|-------|--------|-----|
| Backend | **Python + FastAPI** | Your strength; where AI-engineering happens |
| LLM | **Google Gemini (free tier)** | Free, real cloud LLM; does generation **and** embeddings |
| Storage | **SQLite → (later) pgvector/Chroma** | Start simple, graduate to a real vector store |
| Frontend | **Angular** | Your strength |
| Infra | Docker (optional), deploy later | Portfolio polish |

## 🚀 Run the backend (Windows / PowerShell)
```powershell
# from this folder
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# copy env template and add your key
copy .env.example .env      # then paste your GEMINI_API_KEY into .env

# start the API (from the backend folder)
cd backend
uvicorn app.main:app --reload
```
Then open http://127.0.0.1:8000/docs — interactive API docs.

## 🔑 Getting a free Gemini API key
1. Go to **https://aistudio.google.com/app/apikey**
2. Sign in with Google → **Create API key**
3. Copy it into `.env` as `GEMINI_API_KEY=...`  (`.env` is git-ignored — never commit it)

## 📚 What this project teaches
LLM API calls · prompt design · structured output · embeddings · vector similarity search · RAG · clean API design · (later) deployment.

See **PLAN.md** for the phase-by-phase build tracker.
