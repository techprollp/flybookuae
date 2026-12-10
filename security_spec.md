# FlyBook Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Identity & RBAC**: Every operation requires an authenticated, email-verified Firebase user (`request.auth.token.email_verified == true`). Non-admin users cannot self-assign `isAdmin: true`, `isActive: true`, or page permissions (`permissions`).
2. **PII Isolation**: `appUsers` (containing `email`) is readable only by the document owner (`uid == request.auth.uid`) or an admin (`isAdmin()`). `members` (containing `phone`) is accessible only to verified active staff with `members` permission or admins. `settings` (containing day-control passcode salt/hash) is strictly admin-only.
3. **Day-Control State Machine**: Daily operational writes (`transactions`, `memberCoins`, `dailyNotes`, `dailyRemainders`, `dailyDenominations`, `dayCouriers`) require the target date document in `dayStatuses/{date}` to have `status == 'open'`. Closed days reject creates, updates, and deletes (except admin-only branch rename cascades on historical records).
4. **Immutable Audit & Temporal Integrity**: `createdBy` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must match `request.time`.
5. **Path Variable & Payload Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars); all strings enforce `.size()` bounds; every `create` validates exact `keys().hasAll(...) && keys().hasOnly(...)`; every `update` uses action-branched `diff().affectedKeys().hasOnly(...)` wrapped by `isValid[Entity]()`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unverified Email Admin Spoof**: Sign-in token claims `email: "craftsnap2026@gmail.com"` with `email_verified: false` attempting to read `settings/security`. -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Escalation**: Non-admin creates `appUsers/{uid}` with `isAdmin: true, isActive: true`. -> `PERMISSION_DENIED`.
3. **Self-Granted Permission Matrix**: Non-admin updates own `appUsers/{uid}` modifying `permissions.users.edit = true`. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Transaction**: Staff creates `transactions/{id}` with extra ghost field `isVerified: true`. -> `PERMISSION_DENIED`.
5. **Closed Day Bill Tampering**: Staff creates or updates a `transactions` entry for a `transactionDate` whose `dayStatuses/{date}` is `'closed'`. -> `PERMISSION_DENIED`.
6. **Immutable Creator Spoofing**: Staff updates `transactions/{id}` attempting to change `createdBy` or `createdAt`. -> `PERMISSION_DENIED`.
7. **Client-Forged Timestamp**: Staff submits `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time`. -> `PERMISSION_DENIED`.
8. **ID Poisoning / Oversized Doc ID**: Caller attempts `setDoc` on `branches` with a 500-char ID or invalid characters `../admin`. -> `PERMISSION_DENIED`.
9. **Value Type Poisoning**: Staff updates `transactions/{id}` `amount` to `"1000"` (string) or a 10KB `billName`. -> `PERMISSION_DENIED`.
10. **Non-Admin Day Close / Open**: Non-admin without `dayopen` permission attempts to write `dayStatuses/2026-12-10`. -> `PERMISSION_DENIED`.
11. **PII Scraping**: Unapproved/inactive user attempts `list` on `appUsers` or `members`. -> `PERMISSION_DENIED`.
12. **Admin Self-Delete Lockout**: Admin attempts to delete their own `appUsers/{uid}` or `admins/{uid}` record. -> `PERMISSION_DENIED`.
