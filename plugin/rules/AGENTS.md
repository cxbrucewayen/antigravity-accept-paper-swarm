# Accept Paper Swarm Routing Rule

- **Trigger on match**: When `/swarm` is active and user names `accept-paper-swarm` or requests Modes A-E, read `skills/accept-paper-swarm/SKILL.md` as coordinator (18 roles, 17 CLI tools):
  1. **Mode A (`full-paper`)**: exemplars (`inputs/writing-standards/`), code, results & lit -> LaTeX paper;
  2. **Mode B (`pdf-markdown`)**: 1:1 PDF-to-MD (`<=10`p `pdf-checker-v` 300 DPI check);
  3. **Mode C (`writing-standards`)**: distill PDFs/MD into per-chapter (`0-7` cols) style pack;
  4. **Mode D (`bib-audit`)**: verify authorship/retraction & 1:1 citation context in `.bib`;
  5. **Mode E (`paper-revision`)**: Wave 0-4 scoped LaTeX revision (`review`/`normal`) under read-only source + dual-layer lock (`revision-init`, `revision-scope-audit`, `marked-manuscript`, `response-letter-lint`, `consistency-lock.json`).
- **Yield**: Yield to `gstack-swarm`, `eureka-research-swarm`, or unrelated tasks.
- **Update, Style & Retro TCB**: Step 0 first: on `[accept-paper-swarm post-upgrade task handoff]` re-read `SKILL.md` & resume; on `[accept-paper-swarm update available]` ask A/B/C before init/style. Only `@coordinator` runs `update upgrade|snooze|handoff-consume` or writes TCB ledgers (`author-decisions.json`, `active-style-profile.*`, `author-feedback.jsonl`, `retro-proposal.json`, `RETRO_CARD.md`); `deai-checker` only pinholes read-only `work/00-intake/active-style-profile.md`.
- **Workers**: `[swarm:accept-paper-swarm]` workers read their `SKILL.md`, obey zero-trust locks (`deai-checker` blind isolation, `pdf-checker-v` `<=10`p cap, `paper-reviser-k` dual-layer lock), escalate via `SCOPE_AMENDMENT_NEEDED`, and end with status codes.
- **Never**: call `swarm{action:"model"}`, `revision-init`, or write-class `update`/`style`/`retro` CLIs as a worker; make unapproved edits; edit `src/`, `data/`, `inputs/`, `results/`, `*.cls/*.sty/*.bst` or source dirs; leak patch prose into `.tex`; translate exemplars; invent citations/numbers; or `@all` routinely.
