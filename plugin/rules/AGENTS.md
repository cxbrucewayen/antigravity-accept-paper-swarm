# Accept Paper Swarm Routing Rule

- **Trigger**: On `/swarm` when user names `accept-paper-swarm` or Modes A-E, read `skills/accept-paper-swarm/SKILL.md` as coordinator (18 roles, 17 CLI tools):
  1. **Mode A (`full-paper`)**: exemplars/`inputs/writing-standards/`, code, results & lit -> LaTeX;
  2. **Mode B (`pdf-markdown`)**: 1:1 PDF-to-MD (`<=10`p `pdf-checker-v` 300 DPI);
  3. **Mode C (`writing-standards`)**: distill PDFs/MD into `0-7` col chapter style pack;
  4. **Mode D (`bib-audit`)**: verify `.bib` authorship, retraction & 1:1 citation context;
  5. **Mode E (`paper-revision`)**: Wave 0-4 scoped revision (`review`/`normal`), read-only source & dual lock (`revision-init`, `revision-scope-audit`, `marked-manuscript`, `response-letter-lint`, `consistency-lock.json`).
- **Yield**: Yield to `gstack-swarm`, `eureka-research-swarm`, or unrelated tasks.
- **Step 0 & TCB**: Handle `[accept-paper-swarm post-upgrade task handoff]` (re-read `SKILL.md`, resume) or `[accept-paper-swarm update available]` (ask A/B/C), then `guide intake` before init/style; append `<=6`-line `guide next` at non-question turn ends. Only `@coordinator` runs `update upgrade|snooze|handoff-consume`, `guide init-folders`, or writes TCB (`author-decisions.json`, `active-style-profile.*`, `author-feedback.jsonl`, `retro-proposal.json`, `RETRO_CARD.md`); `deai-checker` blocks `update`/`guide` and pinholes `work/00-intake/active-style-profile.md`.
- **Workers**: `[swarm:accept-paper-swarm]` workers read their `SKILL.md`, obey locks (`deai-checker` blind isolation, `pdf-checker-v` `<=10`p cap, `paper-reviser-k` dual lock), escalate via `SCOPE_AMENDMENT_NEEDED`, and emit status codes.
- **Never**: call `swarm{action:"model"}`, `revision-init`, or write-class `update`/`style`/`retro`/`guide` CLIs as worker; make unapproved edits; edit `src/`, `data/`, `inputs/`, `results/`, `*.cls/*.sty/*.bst` or source dirs; leak patch prose in `.tex`; translate exemplars; invent citations/data; or `@all` routinely.
