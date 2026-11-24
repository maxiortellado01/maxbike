# Security Specification — PedalSur Firestore Rules

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: A `UserProfile` document at `/users/{userId}` contains private PII (`email`) and may only be read, created, updated, or deleted by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Listing `/users` is forbidden.
2. **Master Gate Relational Integrity**: A `Ride` at `/users/{userId}/rides/{rideId}` requires an existing parent profile `/users/{userId}` and `ownerId == request.auth.uid`. A `RidePhoto` at `/users/{userId}/rides/{rideId}/photos/{photoId}` requires an existing parent `Ride` owned by `request.auth.uid`.
3. **Immutable Identity & Server Timestamps**: `uid`, `ownerId`, `rideId`, `id`, and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
4. **Volumetric & Type Bounds**: Every string has a strict `.size()` ceiling matching `firebase-blueprint.json` (e.g., `title <= 160`, `dataUrl <= 320000`), and `trackPoints` is strictly bounded (`<= 600` points) with element structure validation.
5. **No Shadow Fields**: `keys().hasAll(...) && keys().hasOnly(...)` on `create`, and `affectedKeys().hasOnly(...)` on every `update` action branch.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read**: Authenticated User B reads `/users/userA`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated User A with `email_verified: false` creates `/users/userA`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on Profile Create**: User A includes `"isAdmin": true` in `/users/userA`. Expected: `PERMISSION_DENIED`.
4. **Client-Spoofed Timestamp on Ride Create**: User A sets `createdAt` to a past timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
5. **Identity Spoofing on Ride Create**: User A creates `/users/userA/rides/ride1` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
6. **Orphan Ride Without Profile**: User A creates `/users/userA/rides/ride1` before `/users/userA` exists. Expected: `PERMISSION_DENIED`.
7. **ID Poisoning**: User A writes to `/users/userA/rides/invalid$id!with/spaces` or a >128 char ID. Expected: `PERMISSION_DENIED`.
8. **TrackPoints Array Overflow (Denial of Wallet)**: User A sends 601 points in `trackPoints`. Expected: `PERMISSION_DENIED`.
9. **Immutable Field Tampering on Update**: User A updates `/users/userA/rides/ride1` attempting to mutate `distanceMeters` or `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
10. **Value Poisoning on Update**: User A updates `title` with a boolean `true` or a 200-char string (`> 160`). Expected: `PERMISSION_DENIED`.
11. **Oversized Photo Payload**: User A creates a `RidePhoto` with `dataUrl.size() > 320000`. Expected: `PERMISSION_DENIED`.
12. **Blanket Collection Scraping**: User B runs a `list` query on `/users/userA/rides`. Expected: `PERMISSION_DENIED`.
