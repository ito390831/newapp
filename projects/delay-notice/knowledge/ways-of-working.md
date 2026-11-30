---
name: ways-of-working
description: Design decisions, established patterns, and the working process for the 遅延連絡システム codebase
sources: [backfill]
aliases: []
---

## Working process

- [stated] The user uses a structured pre-implementation confirmation step before implementation, including multiple-choice options for ambiguous specs; this should be maintained for future feature additions
- [stated] All backend logic lives in コード.gs; index.html is modified only when UI changes are needed
- [stated] Syntax is verified via `node --check` before deployment
- [stated] When working with uploaded zip files, the effective pattern is: unzip to /tmp/check_zip/, then use targeted grep with both English variable names and Japanese UI strings in a single pass to locate relevant code sections before applying edits
- [stated] GAS execution logs (via screenshots) are used to distinguish doGet vs. processForm calls and identify version numbers — essential for diagnosing deployment and duplicate-send issues

## Design decisions & patterns

- [stated] Self-healing sheet migration pattern: new columns are added with headers both on new sheet creation and on existing sheet migration (established with the ID column, replicated for 挽回予定)
- [stated] ID generation uses UUID-based IDs (`M` + Date.now() + `_` + 8-char UUID), chosen over short random suffixes to ensure uniqueness
- [stated] The ID column (row[6]) is intentionally excluded from Excel output despite being stored in the sheet
- [stated] Deployment hygiene: keeping only one active named GAS deployment prevents duplicate execution confusion
