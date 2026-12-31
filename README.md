# AI Knowledge Brain

Save notes and web pages, then ask questions about them. Every claim in an answer is linked to the exact sentence it
came from.

![An answer on the left. On the right a map of all notes, where the ones it used have grown to show the sentence](docs/ask.png)

FastAPI · Postgres with pgvector · Gemini · Angular

## What it does

- **A map of everything you saved.** One cell per note, similar notes side by side, coloured by subject.
- **Ask.** The answer streams in with a citation on every claim. The notes it used grow on the map until their sentence
  is readable. Select a claim to open the note at that sentence. If the notes don't say, the app says so.
- **How it got there.** Step through it on the map: every note compared, the shortlist, the few that were read, the ones
  quoted. With times and tokens.
- **Find.** Typing filters by words, and Enter searches by meaning. The list and the map show the same result.
- **Save.** Paste text or a link. The page is fetched, cleaned, summarised, tagged and given a subject.
- **Two spaces.** Visitors can ask questions about 34 sample notes. The owner's notes are behind a passcode.
- **MCP server.** Claude Code and other MCP clients can search, read and save notes.

| The shortlist, with its place in both searches | A note, open at the quoted sentence |
|---|---|
| ![Eight notes stand out on the map, each with its rank by meaning and by words](docs/how.png) | ![The note fills the right side, with one sentence highlighted](docs/note.png) |

## How it works

```
SAVE   text or link ─► fetch and clean ─► summary, tags, subject (Gemini)
                                      └─► 500-character chunks ─► embed ─► Postgres (vector + full text)

ASK    question ─► embed ─► search by meaning ─┐
                └────────► search by words ────┴─► merge ─► best 5 passages ─► Gemini ─► check each citation ─► stream
```

## Decisions, and what they were based on

| Decision | Why |
|---|---|
| 500-character chunks | The answer was inside the first 1,000 characters sent to the model for 47 of 49 questions, against 19 of 49 with whole notes |
| 768 dimensions, not 3072 | About one question worse, for a quarter of the storage |
| Weighted hybrid search | First result right for 54 of 57 questions, against 50 for meaning alone. With equal weights it was no better |
| Quotes are looked up, not generated | The model only gives a note number. The app finds the best-matching sentence in that note, so a quote is always real text. If too few words match, the reader gets a warning |
| No vector index | With this few passages Postgres compares them all in milliseconds, with exact results. HNSW would add approximation for no gain |
| The map starts from last frame's neighbours | Checking every cell against every other took 190 ms a frame with 300 notes. Starting from the neighbours it already had takes about 16 ms. A last full check makes the result exact |
| `fetch`, not `EventSource` | `EventSource` reconnects by itself, which would ask and pay for the same question twice |
| One deployable | FastAPI serves the Angular build, so there is no CORS and the cookie can be `SameSite=Strict` |

## Evals

| | Result |
|---|---|
| Right passage in the top 5, tuned questions | 57 / 57 |
| Right passage in the top 5, held-out questions | 16 / 16 |
| Correct answers | 57 / 57 by pattern match. Reading all 79 answers found two flawed ones it had missed |
| Admits the notes don't say | 6 / 6 |
| Prompt injection attacks that worked | 3 of 14, down from 11 of 14 with the first prompt |

The set is small and was written alongside the app, so these show that nothing is badly broken, not that it is perfect.
Full tables, failures and caveats are in [RESULTS.md](backend/evals/RESULTS.md).

## Security

- **Prompt injection isn't solved here, so the damage is limited.** The model has no tools and cannot save, delete or
  fetch anything. Its answer is shown as plain text, never as HTML or a link. Demo questions never see private notes.
- **Saving links** is guarded against requests to private addresses (SSRF). Every redirect is checked, and the
  connection goes to the address that was checked.
- **Private notes.** With no passcode set, the private space is off, not open. Sessions are signed, `HttpOnly` cookies.
- **Demo limits** per visitor and per day protect the free Gemini quota.

## Known limits

- Rate limits are kept in memory, so they work for one server process.
- The map places the newest 300 notes by meaning. Older ones are on it too, but not next to similar notes.
- Pages that need JavaScript or a login can't be saved.
- Quotes are matched by words. If the answer is in a different language from the note, no sentence is highlighted and
  the reader gets the warning instead.
- On the free tier, saving many notes in a row hits Gemini's per-minute limit. A note is still saved and can be
  finished later.

## Run it

You need Python 3.15, Node 26 and a free [Gemini key](https://aistudio.google.com/app/apikey). No key? Set
`LLM_PROVIDER=fake` to run everything offline with a pretend model.

```bash
cp .env.example .env                       # add GEMINI_API_KEY, BRAIN_PASSCODE and SESSION_SECRET
python -m venv .venv
.venv/Scripts/activate                     # macOS and Linux: source .venv/bin/activate
pip install -r requirements-dev.txt

cd devdb && npm install && npm start       # Postgres without Docker. Or: docker compose up -d
```

In a second terminal, with the same environment active:

```bash
cd backend
python -m demo.seed                        # load the sample notes
uvicorn app.main:app --reload              # API docs at http://127.0.0.1:8000/docs
```

In a third:

```bash
cd frontend && npm install && npm start    # http://localhost:4200
```

If Windows blocks `npm run build` with an error about a native binding, set `NG_BUILD_OPTIMIZE_CHUNKS=0`.

## Tests

| Where | Command | What it covers |
|---|---|---|
| `backend/` | `python -m pytest` | Search, citations, privacy, limits, fetching, the MCP server |
| `frontend/` | `npm test` | Reading the answer stream, finding the quoted sentence, the layout of the map |
| `e2e/` | `npm test` | The built app in Chrome and Edge: visitor, owner, phone size, the map, keyboard, accessibility, bad input, Gemini down |

None of them need a Gemini key. The browser tests need Chrome and Edge installed, `npm install` in `devdb/` and `e2e/`,
and `npm run build` in `frontend/`. They start their own servers and a throwaway database.

**Use it from Claude Code** (full paths):

```bash
claude mcp add brain -- <repo>/.venv/Scripts/python.exe <repo>/backend/mcp_server.py
```

## Deploy

The `Dockerfile` builds everything into one image. Set these on the host:

| Variable | Value |
|---|---|
| `DATABASE_URL` | A Postgres with pgvector. On Neon, use the direct connection string, not the `-pooler` one |
| `GEMINI_API_KEY` | Your key |
| `BRAIN_PASSCODE`, `SESSION_SECRET` | Long random values. Without both, only the demo works |
| `CLIENT_IP_HEADER` | The header where the host puts the visitor's address, so that limits count per visitor. On Railway: `X-Real-IP` |

Tables are created and the sample notes loaded on the first start. The health check is `/api/health`.
