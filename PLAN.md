# Plan

| Phase | What | Status |
|---|---|---|
| 0–4 | Backend: save, summarise, tag, embed, search, ask | Done |
| 5 | Angular app: ask, notes, add, usage | Done, 28 Dec 2026 |
| 6 | Postgres + pgvector, chunking, hybrid search | Done, 28 Dec 2026 |
| 7 | Evals for search, answers and prompt injection | Done, 28 Dec 2026 |
| 8 | Private space, rate limits, safe page fetching, MCP server | Done, 28 Dec 2026 |
| 9 | Dockerfile and README | Done. The image has not been built yet: CI does that first |
| 9b | Browser tests with Playwright, and the bugs they found | Done, 30 Dec 2026 |
| 9c | New design: the map of notes is part of every page | Done, 30 Dec 2026 |
| 10 | CI on GitHub Actions | Written, not pushed: the GitHub login needs the `workflow` permission |
| 11 | Deploy: database, host, secrets | To do |
| 12 | Short "what I learned" post | To do |

## Ideas for later
- A second model grades the answers. Pattern matching missed two flawed ones (see `backend/evals/RESULTS.md`).
- Rerank the merged results before picking five.
- Follow-up questions that remember the last answer.
