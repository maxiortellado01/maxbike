# Security Specification — PedalSur Firestore Rules

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: A `UserProfile` document at `/users/{userId}` contains private PII (`email`) and may only be read, created, updated, or deleted by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Listing `/users` is forbidden.
2. **Master Gate Relational Integrity**: A `Ride` at `/users/{userId}/rides/{rideId}` requires an existing parent profile `/users/{userId}` and `ownerId == request.auth.uid`. A `RidePhoto` at `/users/{userId}/rides/{rideId}/photos/{photoId}` requires an existing parent `Ride` owned by `request.auth.uid`.
3. **Immutable Identity & Server Timestamps**: `uid`, `ownerId`, `rideId`, `id`, and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
4. **Volumetric & Type Bounds**: Every string has a strict `.size()` ceiling matching `firebase-blueprint.json` (e.g., `title <= 160`, `dataUrl <= 320000`), and `trackPoints` is strictly bounded (`<= 600` points) with element structure validation.
5. **No Shadow Fields**: `keys().hasAll(...) && keys().hasOnly(...)` on `create`, and `affectedKeys().hasOnly(...)` on every `update` action branch.
6. **Private Settings & SOS PII Isolation**: `UserSettings` at `/users/{userId}/settings/preferences` stores emergency contact PII (`sosContactName`, `sosPhone`, `sosMessage`), bike maintenance components (bounded `<= 30`), and odometer layout. Only the verified owner can read/write it; `list` is strictly denied (`allow list: if false;`), and parent `/users/{userId}` must exist.
7. **Planned Routes Ownership & Array Bounds**: `PlannedRoute` at `/users/{userId}/plannedRoutes/{routeId}` requires parent `/users/{userId}` existence, `ownerId == request.auth.uid`, strict list bounds (`waypoints <= 50`, `points <= 600`, `turns <= 80`), and `list` restricted by `resource.data.ownerId == request.auth.uid`.
8. **Personal Map Markers & Multi-Bike Integrity**: `CustomMapMarker` at `/users/{userId}/customMarkers/{markerId}` requires parent `/users/{userId}` existence, verified ownership, valid lat/lng bounds, category enum, and strict string ceilings (`name <= 80`, `note <= 240`). `UserSettings.bikeGarage.bikes` is bounded to `<= 10` bikes. `Ride` optional metadata (`terrainTag`, `notes <= 500`, `bikeId`, `bikeName <= 50`) is type/size validated on both create and update.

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
12. **Blanket Collection Scraping**: User B runs a `list` query on `/users/userA/rides`, `/users/userA/settings`, `/users/userA/plannedRoutes`, or `/users/userA/customMarkers`. Expected: `PERMISSION_DENIED`.
13. **Cross-User SOS PII Read**: User B reads `/users/userA/settings/preferences` to steal SOS phone number. Expected: `PERMISSION_DENIED`.
14. **Settings Component Array Overflow & Shadow Keys**: User A writes `bikeGarage.components` with 31 entries or injects an arbitrary settings document ID != `preferences`. Expected: `PERMISSION_DENIED`.
15. **PlannedRoute Waypoints Overflow & Spoofed Owner**: User A creates `/users/userA/plannedRoutes/plan1` with 51 waypoints or `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
16. **Settings Goal / Hydration Out-of-Range Poisoning**: User A updates `/users/userA/settings/preferences` with `weeklyGoalKm: -50` or `hydrationIntervalMin: 999`. Expected: `PERMISSION_DENIED`.
17. **CustomMapMarker Spoofed Owner & Coordinate Poisoning**: User A creates `/users/userA/customMarkers/m1` with `lat: 120` or `category: "hacked"` or `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
18. **Ride Notes Overflow & Invalid Terrain Tag**: User A updates `/users/userA/rides/ride1` with `terrainTag: "flying"` or a 600-char `notes` string. Expected: `PERMISSION_DENIED`.
19. **Multi-Bike Garage Array Overflow**: User A updates `/users/userA/settings/preferences` with 11 entries in `bikeGarage.bikes`. Expected: `PERMISSION_DENIED`.
