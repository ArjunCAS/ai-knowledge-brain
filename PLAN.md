# 🧠 AI Knowledge Brain — Build Plan & Tracker

Daily, shippable steps. Each phase teaches one AI-engineering concept. Tick boxes as you go — this is your progress + accountability record.

**Goal:** a deployable, portfolio-ready AI app that proves you can build with LLMs (RAG).
**Stack:** Python/FastAPI · Google Gemini (free) · SQLite→vector store · Angular.

---

## Phase 0 — Foundations & setup  ⏳ *in progress*
| Step | Task | Status |
|------|------|--------|
| 0.1 | Scaffold repo (backend skeleton, README, .gitignore, env template) | ✅ done |
| 0.2 | Create Python venv + install deps | ⏳ |
| 0.3 | Run FastAPI, hit `/health` and `/docs` | ⏳ |
| 0.4 | Get free Gemini API key → paste into `.env` | ⏳ (your action) |
| 0.5 | `git init` + first commit | ⏳ |

**Concept:** project structure, FastAPI basics, environment/secret handling.

## Phase 1 — Save & store knowledge
| Step | Task | Status |
|------|------|--------|
| 1.1 | SQLite `documents` table (id, type, source, title, content, created_at) | ☐ |
| 1.2 | `POST /items` — save a note or URL | ☐ |
| 1.3 | `GET /items` — list saved items | ☐ |
| 1.4 | Fetch + clean web page text when a URL is saved | ☐ |

**Concept:** clean API design, data modeling, HTML parsing.

## Phase 2 — AI enrichment (your first real LLM calls)
| Step | Task | Status |
|------|------|--------|
| 2.1 | Wire Gemini client (swappable LLM layer) | ☐ |
| 2.2 | On save: generate a 2–3 line **summary** | ☐ |
| 2.3 | On save: generate **auto-tags** (structured output) | ☐ |

**Concept:** LLM API calls, prompt design, getting structured/JSON output reliably.

## Phase 3 — Embeddings + semantic search (RAG core)
| Step | Task | Status |
|------|------|--------|
| 3.1 | Generate embeddings for each item (Gemini embeddings) | ☐ |
| 3.2 | Store vectors; implement cosine-similarity search | ☐ |
| 3.3 | `GET /search?q=` — return items ranked by meaning | ☐ |

**Concept:** what embeddings are, vector similarity, why semantic > keyword search.

## Phase 4 — Ask your brain (RAG Q&A)
| Step | Task | Status |
|------|------|--------|
| 4.1 | `POST /ask` — retrieve top-k relevant items | ☐ |
| 4.2 | Feed context + question to Gemini → grounded answer + sources | ☐ |

**Concept:** the full RAG loop — the headline AI-engineering skill.

## Phase 5 — Angular frontend
| Step | Task | Status |
|------|------|--------|
| 5.1 | Angular app: add item, list items | ☐ |
| 5.2 | Search UI | ☐ |
| 5.3 | "Ask your brain" chat UI | ☐ |

**Concept:** wiring a real frontend to an AI backend (your strength).

## Phase 6 — Polish & deploy (portfolio)
| Step | Task | Status |
|------|------|--------|
| 6.1 | Dockerize backend | ☐ |
| 6.2 | Deploy (Render/Railway/Fly + static host for Angular) | ☐ |
| 6.3 | Strong README with screenshots + architecture | ☐ |
| 6.4 | Write a short "what I learned" post (interview talking point) | ☐ |

**Concept:** shipping + storytelling — turns the project into an interview asset.

---

### Progress
- [x] Phase 0 complete (setup)
- [x] Phase 1 complete (save & list items — SQLModel + SQLite)
- [x] Phase 2 complete (auto-summary + auto-tags on save — Gemini, structured output)
- [x] Phase 3 complete (embeddings on save + GET /search via cosine similarity)
- [x] Phase 4 complete (RAG Q&A — GET /ask retrieves top-k + generates grounded answer + sources)
- [x] Hardening: call_with_retry (exponential backoff on transient 429/503)
- [ ] Phase 5 (Angular UI) · [ ] Phase 6 (deploy + README)

**Last updated:** 2026-06-25 — 🎉 BACKEND RAG PIPELINE COMPLETE. /ask = full RAG loop (embed query → cosine top-k → generate grounded answer with sources). Models: gemini-2.5-flash (gen), gemini-embedding-001 (embed). Next: git commit, then Angular frontend (Phase 5), then deploy + README (Phase 6). Arjun writes the code; Claude instructs + reviews.
