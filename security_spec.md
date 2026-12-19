# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths are denied by default.
2. **PII Isolation (`users/{userId}`)**: User emails and private profile metadata may only be read or written by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Collection listing on `/users` is strictly disabled.
3. **Deterministic Record Ownership (`records/{recordId}`)**: Every score record ID must match `${uid}_${mode}_${duration}`, `uid` must equal `request.auth.uid`, and `records` contains zero PII (no email/phone). Signed-in leaderboard reads are strictly bounded (`request.query.limit <= 50`, valid `mode`/`duration`, `bestScore > 0`).
4. **Monotonic Best Score & Strict Bounds**: Scores, hits, accuracy (`0..100`), and CPS (`0..100`) are strictly bounded numeric types; updates cannot decrease `bestScore`, cannot alter `uid`, `mode`, `duration`, or `createdAt`, and must use server `request.time` for `updatedAt`.
5. **No Ghost Fields**: Both `create` and `update` reject any unexpected keys via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. Unauthenticated read/write on `/users/alice` or `/records/alice_period_short`.
2. Unverified email (`email_verified: false`) writing `/users/alice`.
3. Cross-user read (`get /users/bob` as `alice`).
4. Blanket list (`list /users`, unauthenticated `list /records`, or `list /records` with `limit > 50` / missing `bestScore > 0` without `where('uid', '==', uid)`).
5. Identity spoofing (`create /records/bob_period_short` with `uid: "bob"` while signed in as `alice`).
6. Deterministic ID mismatch (`create /records/arbitrary_id` with `uid: "alice"`).
7. Ghost field injection (`isAdmin: true` or `role: "admin"` on `/users/alice` or `/records/...`).
8. Invalid string size / DoS payload (`displayName` > 60 chars or `recordId` > 128 chars).
9. Type/range poisoning (`bestScore: -5`, `bestScore: 999999`, `bestAccuracy: 150`, or `bestScore: "999"`).
10. Score downgrade or key tamper (`update /records/alice_period_short` lowering `bestScore` or changing `mode`).
11. Client-forged timestamp (`createdAt` or `updatedAt` != `request.time`).
12. Immutable field overwrite (`update /users/alice` changing `uid` or `createdAt`).
