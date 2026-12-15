# Folio Firestore Security Specification

## 1. Data Invariants

1. **Private User Profile & Study Streak Isolation**: A document at `/users/{userId}` contains private PII (`email`) and personal study streak metrics (`streakDays`, `longestStreak`, `lastStudyDate`, `totalFocusMinutes`, `recentStudyDays`). Only the authenticated owner (`request.auth.uid == userId`) with a verified email may create or update it, and only the owner may `get` it. Collection `list` on `/users` is strictly denied.
2. **Project Ownership & Lifecycle**: A reading project at `/projects/{projectId}` belongs exclusively to `ownerId == request.auth.uid`. It must initialize in `status == 'reading'`, `completedPartsCount == 0`, `focusMinutes == 0`, and `overallScore == -1`. Once transitioned to terminal state `status == 'archived'`, no further updates are permitted on the project or its subcollections.
3. **Master Gate Relational Integrity**: Every document in `/projects/{projectId}/parts/{partId}`, `/projects/{projectId}/annotations/{annotationId}`, and `/projects/{projectId}/evaluations/{evaluationId}` must reference an existing parent `/projects/{projectId}` whose `ownerId == request.auth.uid`.
4. **Summary-Only Part Mutation**: Once an article part is created, its source article prose (`content`, `title`, `subtitle`, `index`, `focusPrompt`, `readingMinutes`, `projectId`, `ownerId`, `createdAt`) is immutable. Updates may only modify `summary`, `wordCount`, and `updatedAt`.
5. **Immutable Annotations & Evaluation Snapshots**: Documents in `/projects/{projectId}/annotations/{annotationId}` and `/projects/{projectId}/evaluations/{evaluationId}` are append-only (`allow update: if false`) and can only be created while the parent project is unlocked (`status != 'archived'`).
6. **Temporal & Volumetric Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`. All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string and array has an explicit upper size bound.

## 2. The "Dirty Dozen+" Adversarial Payloads

| # | Attack Vector | Target Path | Expected Result |
|---|---------------|-------------|-----------------|
| 1 | **Identity Spoofing on Create**: User A attempts to create a project with `ownerId: "user_b"`. | `/projects/proj_spoof` | `PERMISSION_DENIED` |
| 2 | **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create a project. | `/projects/proj_unverified` | `PERMISSION_DENIED` |
| 3 | **Shadow Field Injection**: Owner creates a project with an undeclared ghost key `isAdmin: true`. | `/projects/proj_ghost` | `PERMISSION_DENIED` |
| 4 | **PII Blanket Read**: User B attempts `get` on User A's profile `/users/user_a`. | `/users/user_a` | `PERMISSION_DENIED` |
| 5 | **User Collection Scraping**: Authenticated user attempts `list` on `/users`. | `/users` | `PERMISSION_DENIED` |
| 6 | **ID Poisoning**: Owner tries to create a document with an invalid 200-char / special-char ID. | `/projects/bad$id!...` | `PERMISSION_DENIED` |
| 7 | **Client Timestamp Forgery**: Owner sends a backdated `createdAt` instead of `request.time`. | `/projects/proj_time` | `PERMISSION_DENIED` |
| 8 | **State Shortcutting on Create**: Owner creates a project directly with `status: "evaluated"` and `overallScore: 100`. | `/projects/proj_shortcut` | `PERMISSION_DENIED` |
| 9 | **Terminal State Mutation**: Owner tries to edit `completedPartsCount` or `focusMinutes` after `status == "archived"`. | `/projects/proj_archived` | `PERMISSION_DENIED` |
| 10 | **Immutable Prose Tampering**: Owner tries to overwrite `content` on an existing part during summary update. | `/projects/proj_1/parts/part_01` | `PERMISSION_DENIED` |
| 11 | **Orphaned Subcollection Write**: User tries to create a part or annotation under a non-existent or unowned parent project. | `/projects/nonexistent/annotations/ann_01` | `PERMISSION_DENIED` |
| 12 | **Evaluation Tampering / Array Flooding**: Owner tries to update an evaluation snapshot or inject >10 strengths. | `/projects/proj_1/evaluations/eval_1` | `PERMISSION_DENIED` |
| 13 | **Annotation Tampering & Enum Poisoning**: Owner tries to update an annotation or create one with an invalid tint/kind. | `/projects/proj_1/annotations/ann_1` | `PERMISSION_DENIED` |

## 3. Automated Test Runner

All adversarial payloads are codified in `firestore.rules.test.ts`.
