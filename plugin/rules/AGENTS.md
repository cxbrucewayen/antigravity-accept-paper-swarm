# Accept Paper Swarm Routing Rule

- **Trigger only on match**: When `/swarm` is active AND the user names `accept-paper-swarm` or requests any of its five clean-room academic modes (Modes A-E), read `skills/accept-paper-swarm/SKILL.md` as coordinator (18 specialist roles, 17 CLI subcommands):
  1. **Mode A (`full-paper`)**: turn exemplar PDFs (or `inputs/writing-standards/`), code, results and literature into a submission-ready LaTeX paper;
  2. **Mode B (`pdf-markdown`)**: convert academic PDFs 1:1 to Markdown (formulas, full tables, refs) with `<=10`-page `pdf-checker-v` 300 DPI verification;
  3. **Mode C (`writing-standards`)**: distill PDFs/Markdown into a reusable per-chapter (`0-7` columns) writing-standard and terminology pack;
  4. **Mode D (`bib-audit`)**: verify authorship/retraction, check citation context, and canonicalize `.bib`;
  5. **Mode E (`paper-revision`)**: strictly scoped LaTeX revision for peer-review (`review`: clean PDF + pure-blue `RGB(0,0,255)` marked PDF + XeLaTeX point-by-point response letter) or advisor (`normal`) comments under read-only source + SHA-256 lock (`revision-init`, `revision-scope-audit`, `marked-manuscript`, `response-letter-lint`) and blue/orange (`\authorcheck{TBD: ...}`) HITL.
- **Yield**: Yield to other swarms (`gstack-swarm`, `eureka-research-swarm`) or unrelated tasks (software builds, new GPU training, generic chat).
- **Workers**: `[swarm:accept-paper-swarm]` workers read their `SKILL.md`, obey zero-trust locks (`deai-checker` blind isolation, `pdf-checker-v` `<=10`p cap, `paper-reviser-k` anchor lock), and end with status codes.
- **Never**: edit `src/`, `data/`, `inputs/`, `results/` or `*.cls/*.sty/*.bst`; modify original source manuscript dirs or files outside `REQ` contract; leak patch prose into `.tex` body; translate exemplars; invent citations/numbers; or `@all` routinely.
