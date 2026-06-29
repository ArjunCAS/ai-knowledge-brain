# AI Knowledge Brain — project context for Claude

> This file auto-loads when Claude Code starts in this folder, so a fresh chat
> here still knows the developer, the plan, and the conventions.

## Who I'm working with
**Arjun Shakthi** — SDE-I (~2.7 yrs), strong in Angular/Flutter + Python (FastAPI/Django). **Actively interviewing now.** Moving toward **AI engineering (build-first: RAG, agents, tool-use)**. DSA is rusty (refresher in progress).

**Work style:** *Teach as we go* — explain the "why" behind each step; build in small, shippable increments. He's motivated by streaks, variety, real output, and accountability.

## What this project is
A personal AI knowledge base: save a link/note → LLM summarizes + auto-tags → semantic search → RAG Q&A ("ask your brain"). It's both a real tool and a **deployable, GitHub-ready portfolio piece** for interviews.

## Stack & conventions
- **Backend:** Python + FastAPI (`backend/app/`). Config/secrets via `app/config.py` + `.env`.
- **LLM:** Google Gemini (free tier). Keep the LLM layer **swappable** (so local/paid models can drop in later).
- **Storage:** SQLite to start → graduate to a vector store (pgvector/Chroma) for embeddings.
- **Frontend:** Angular (later phases).
- Match existing code's style; explain new concepts as they're introduced.

## Current status & where to continue
See **PLAN.md** — the phase-by-phase tracker (tick boxes as you go). Phase 0 (setup) is done; the venv exists with deps installed.
**Next up: Phase 1** — save & store items (SQLite + `POST /items`).

## Run it
```powershell
.venv\Scripts\Activate.ps1
cd backend
uvicorn app.main:app --reload   # docs at http://127.0.0.1:8000/docs
```

## Note on the bigger picture
Full background/history and a daily-habit system (`/daily` brief + DSA + streak) live in the **`D:\Arjun`** Claude project (parent folder). This file is the local snapshot for focused build sessions.
