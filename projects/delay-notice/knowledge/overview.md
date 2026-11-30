---
name: overview
description: Purpose, architecture, and current state of the GAS-based delay notification system (遅延連絡システム) at the user's factory (伏せ字)
sources: [backfill]
aliases: [遅延連絡システム, 未納管理, delay notification system]
---

## Purpose & context

- [stated] (伏せ字：氏名・所属)
- [stated] Building and maintaining a delivery delay notification system ("遅延連絡システム") using Google Apps Script (GAS) as a Web App, backed by Google Sheets
- [stated] The system manages undelivered/delayed items (未納管理), sends formatted email reports with Excel attachments, and integrates with Power Automate Desktop (PAD) and Microsoft Outlook
- [stated] Key collaborators and stakeholders are internal to the factory; email distribution is managed via CC lists in the GAS backend

## Data model (current state)

- [stated] 未納管理 sheet tracks delayed delivery items with an auto-generated UUID-based row ID (column G)
- [stated] 未納管理 now includes a 挽回予定 column (column H) capturing the recovery scheduled date from form input at the time of delay registration, always overwriting with the latest value
- [stated] 挽回履歴 sheet (14 columns) auto-creates on first recovery submission and records full recovery history, linked to 未納管理 rows via row ID reference

## Excel output (attached to delay emails)

- [stated] Tab 1: 未納残件 section, with the 挽回予定 column added (free-text, left-aligned); the row ID column is excluded from output
- [stated] Tab 2: 挽回履歴 sheet — full history, newest-first, included only when recovery items exist in the current submission — with styled headers, alternating rows, color-coded 完了フラグ, and right-aligned date columns

## Surrounding automation

- [stated] PAD flow monitors the Outlook inbox for the 【遅延連絡】 subject, saves Excel attachments to the NAS path \\(伏せ字：社内NASの共有パス), marks emails as read, and runs on a Task Scheduler repeat interval

## Resolved issues

- [stated] Duplicate email caused by two CC addresses routing to the same mailbox — one address removed
- [stated] Stale GAS deployment archived
- [stated] 納品先 blank bug fixed for the two no-delivery-destination customer sections (取引先名は伏せ字)

## Open items

- [stated] Post-deployment verification still recommended after the 挽回予定 column addition: run getOrCreateMininSheet() once in the GAS editor to confirm H column migration on the live sheet, then do an end-to-end test send
- [stated] Outlook Japanese folder name display restoration was an open item as of a prior session — status unknown
- [stated] 2026-11時点、このシステム一式をGitHubへ移行中

## Tools & resources

- [stated] Google Apps Script (GAS) Web App — primary system backend
- [stated] Google Sheets — data storage (未納管理, 挽回履歴 sheets)
- [stated] Microsoft Outlook + Power Automate Desktop (PAD) — email monitoring and attachment archiving
- [stated] NAS (\\(伏せ字：社内NASの共有パス)) — Excel file storage
- [stated] Windows Task Scheduler — PAD flow scheduling
