# Retrieval eval results

| Date | Change | Notes | Qs | hit@1 | hit@3 | MRR | What moved |
|---|---|---|---|---|---|---|---|
| 2026-12-03 | Baseline: whole-note embeddings, gemini-embedding-001, k=3 | 25 | 27 | 26/27 | 27/27 | 0.98 | "roll back a bad release" at rank 3, behind Git + migrations notes |
| 2026-12-04 | Task types: RETRIEVAL_QUERY for questions, RETRIEVAL_DOCUMENT for notes | 25 | 27 | 24/27 | 27/27 | 0.94 | Worse. Rollback 3→2, but E-RAIL-137 1→2 and "container killed on Railway" 1→2 (confirmed: Docker troubleshooting ranked first on both). Reverted; re-test after chunking. |