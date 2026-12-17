# Accept Paper Swarm Routing Rule

- **Trigger on match**: When `/swarm` is active AND the user names `accept-paper-swarm` or requests one of its five clean-room modes (Modes A-E), read `skills/accept-paper-swarm/SKILL.md` as coordinator (18 roles, 17 CLI subcommands):
  1. **Mode A (`full-paper`)**: turn exemplar PDFs (or `inputs/writing-standards/`), code, results and literature into a submission-ready LaTeX paper;
  2. **Mode B (`pdf-markdown`)**: convert PDFs 1:1 to Markdown (formulas, tables, refs) with `<=10`-page `pdf-checker-v` 300 DPI verification;
  3. **Mode C (`writing-standards`)**: distill PDFs/Markdown into a reusable per-chapter (`0-7` columns) writing-standard pack;
  4. **Mode D (`bib-audit`)**: verify authorship/retraction, check 1:1 citation context, and canonicalize `.bib`;
  5. **Mode E (`paper-revision`)**: Wave 0-4 scoped LaTeX revision (`review`: clean + pure-blue `RGB(0,0,255)` marked PDF + `.tex`/`.pdf`/`.md` response letter; or `normal`) under read-only source + dual-layer lock (`revision-init`, `revision-scope-audit`, `marked-manuscript`, `response-letter-lint`, `consistency-lock.json`).
- **Yield**: Yield to other swarms (`gstack-swarm`, `eureka-research-swarm`) or unrelated tasks (builds, GPU training, generic chat).
- **Workers**: `[swarm:accept-paper-swarm]` workers read their `SKILL.md`, obey zero-trust locks (`deai-checker` blind isolation, `pdf-checker-v` `<=10`p cap, `paper-reviser-k` dual-layer lock, read-only TCB `author-decisions.json`), escalate unplanned edits via `SCOPE_AMENDMENT_NEEDED`, and end with status codes. Non-`@coordinator` workers MUST NEVER call `swarm{action:"model"}`.
- **Never**: call `swarm{action:"model"}` or `revision-init` as a worker; write `author-decisions.json` as a worker; make unapproved unplanned edits; edit `src/`, `data/`, `inputs/`, `results/`, `*.cls/*.sty/*.bst` or source paper dirs; leak patch prose into `.tex`; translate exemplars; invent citations/numbers; or `@all` routinely.
