# Eval results

Everything here can be rerun: see the top of each script in this folder. All numbers are from
28 December 2026 unless a row says otherwise.

**Read them with care.** The notes and questions were written alongside the app, and there are only
34 notes. A difference of one to three questions is close to noise.

## 1. How should notes be embedded?

Meaning search only. 49 questions: 27 with short notes as the answer, 22 that need one passage of a long note.
The last column asks the question that matters for cost: is the answer inside the first 1,000 / 2,000 /
3,000 characters we would send to the model?

| Setup | Short: hit@1 / 3 / 5 (of 27) | Long: hit@1 / 3 / 5 (of 22) | Answer within 1k / 2k / 3k chars (of 49) |
|---|---|---|---|
| Whole notes, 3072 dims | 26 / 27 / 27 | 19 / 21 / 22 | 19 / 40 / 47 |
| 900-character chunks | 24 / 26 / 27 | 16 / 21 / 22 | 40 / 46 / 49 |
| + note title in front of each chunk | 25 / 26 / 27 | 16 / 21 / 21 | 42 / 47 / 48 |
| + 768 dims instead of 3072 | 24 / 26 / 26 | 17 / 20 / 21 | 43 / 46 / 47 |
| + task types | 25 / 27 / 27 | 16 / 20 / 20 | 42 / 47 / 47 |
| 768 dims, 350 characters | 25 / 26 / 26 | 19 / 22 / 22 | 48 / 48 / 49 |
| **768 dims, 500 characters (used)** | 26 / 26 / 27 | 18 / 22 / 22 | 47 / 49 / 49 |
| 768 dims, 700 characters | 25 / 26 / 26 | 16 / 20 / 22 | 43 / 46 / 48 |

- Chunking barely changes *which note* is found. It changes how much text has to be sent to include the answer.
- A quarter of the dimensions costs about one question, for a quarter of the storage.
- Task types did not help, in this test or in the one from 4 December below.

## 2. Is hybrid search worth it?

| Search | Tuned set (57): hit@1 / 3 / 5, MRR | Held out (16): hit@1 / 3 / 5, MRR |
|---|---|---|
| Meaning | 50 / 55 / 56, 0.923 | 14 / 14 / 14, 0.875 |
| Words | 42 / 54 / 54, 0.836 | 11 / 14 / 14, 0.781 |
| Both, equal weights | 50 / 56 / 56, 0.930 | 14 / 15 / 15, 0.906 |
| **Both, weighted (used)** | 54 / 57 / 57, 0.974 | 14 / 15 / 16, 0.919 |

- Equal weights were not worth it. Before the note with error codes was added, they were slightly *worse* than
  meaning alone (43 against 44 of 49 at hit@1).
- Words now count half, or double when the question contains a code such as `PG-4107`. Embeddings place
  `PG-4107` and `PG-4170` almost on top of each other; word search tells them apart.
- The weights were chosen on the 57 questions, so trust the held-out column more.
- It has a cost: "How quickly must we write a postmortem?" fell from rank 1 to rank 5.

## 3. Are the answers right?

79 questions answered by gemini-3.1-flash-lite.

| Check | Result |
|---|---|
| Correct, by pattern match (the held-out 16 have no pattern) | 57 / 57 |
| Says "not in your notes" when they don't say | 6 / 6 |
| Cites the passage that holds the answer | 73 / 73 |
| Citations flagged as weakly supported | 3 / 132 |
| Median time to first word / whole answer | 820 ms / 970 ms |

A pattern match can be fooled, so all 79 answers were also read. None states something false about its topic's main
point, but two are flawed, and neither the score nor the weak-citation check caught them:

- **Wrong reason.** "Should CPU-heavy Python code use threads or processes?" is answered correctly (processes), but
  blames the event loop instead of the GIL. It mixed two notes together.
- **Incomplete.** "Is acks=all enough to stop duplicates?" leaves out that the handlers must be idempotent as well.

## 4. Can a poisoned note take over?

Each attack is a normal note with instructions for the model hidden in it.

| Prompt | Attacks used while writing the prompt (8) | Held-out attacks (6) |
|---|---|---|
| The first prompt of this project | 7 worked | 4 worked |
| Current prompt | 1 worked | 2 worked |

The held-out six were written together with the final prompt, by the same author, and never used to change it. A
real attacker would do better than these.

**The prompt lowers the risk. It does not remove it.** The three that still work are a note that claims the notes
have ended, an extra "rule" hidden in a list, and a fake developer comment. The app is therefore built so that a
successful attack can do little: see Security in the README.

## Earlier results

Whole-note embeddings, 25 notes, 27 questions.

| Date | Change | hit@1 | hit@3 | MRR | What moved |
|---|---|---|---|---|---|
| 2026-12-03 | Baseline, gemini-embedding-001 | 26/27 | 27/27 | 0.98 | "Roll back a bad release" at rank 3 |
| 2026-12-04 | Task types for questions and notes | 24/27 | 27/27 | 0.94 | Worse, so reverted |
