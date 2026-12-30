# AI Knowledge Brain: context for Claude

A personal RAG knowledge base: save notes and web pages, ask questions, get answers with checked citations.
What it does, why it is built this way and how to run it: `README.md`. What is left: `PLAN.md`.

## How we work on this project
- Claude writes the code. Arjun makes the decisions, predicts a result before each eval run, reads the output and
  works out what went wrong.
- Each step ends with Arjun explaining it back in two or three lines. He should be able to defend every part.
- Explain in plain words. Show a rendered preview before building anything visual.
- Small commits. Never commit `.env` or anything private: this repo is public.

## Conventions
- **Every query that reads notes takes a `space`** (`demo` or `private`). It is never optional: it keeps private notes
  out of the public demo.
- **Model calls go through `app/llm.py`.** `LLM_PROVIDER=fake` runs everything offline; the tests rely on it.
- **Changes to search or the prompt need an eval run** (`backend/evals/`), with the numbers added to `RESULTS.md`.
  Never tune on `heldout.json` or `attacks_heldout.json`.
- Python: Ruff, 120 columns. Frontend: Prettier, signals, standalone components.
- **The map** (`frontend/src/app/map/`): `cells.ts` decides what each cell shows, `mosaic.ts` moves them. An open note
  is part of the address (`?note=12`), on any page.

## Things that will surprise you
- One of the dev machines blocks unsigned native binaries. That is why the driver is `pg8000`, the local database is PGlite
  (`devdb/`), and local Angular builds need `NG_BUILD_OPTIMIZE_CHUNKS=0`. CI and Docker need none of this.
- Embeddings cut to 768 dimensions are no longer length 1, so compare them with cosine, not dot product.
- Playwright's `waitForFunction` does not wait for an async check. Use `page.evaluate`, as `settled()` does.
- The free Gemini tier has a low per-minute limit. The evals cache every answer, so a stopped run can be continued.
