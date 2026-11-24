/**
 * Security Rules Specification Verification Matrix (Dirty Dozen Adversarial Suite)
 * Matches security_spec.md and firestore.rules invariants.
 * Run against Firebase Emulator Suite when @firebase/rules-unit-testing is configured.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Cross-User Profile Read',
    targetPath: 'users/userA',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    targetPath: 'users/userA',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { uid: 'userA', displayName: 'Rider', email: 'a@test.com', photoURL: '', themePreference: 'auto' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Profile Create',
    targetPath: 'users/userA',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { uid: 'userA', displayName: 'Rider', email: 'a@test.com', photoURL: '', themePreference: 'auto', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Client-Spoofed Timestamp on Ride Create',
    targetPath: 'users/userA/rides/ride1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'ride1', ownerId: 'userA', title: 'Test', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Ride Create',
    targetPath: 'users/userA/rides/ride1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'ride1', ownerId: 'userB', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphan Ride Without Profile',
    targetPath: 'users/userNoProfile/rides/ride1',
    operation: 'create',
    auth: { uid: 'userNoProfile', email_verified: true },
    payload: { id: 'ride1', ownerId: 'userNoProfile', title: 'Orphan' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning with Special Characters',
    targetPath: 'users/userA/rides/bad$id',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'bad$id', ownerId: 'userA', title: 'Bad ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'TrackPoints Array Overflow',
    targetPath: 'users/userA/rides/ride2',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      id: 'ride2',
      ownerId: 'userA',
      title: 'Overflow',
      trackPoints: Array.from({ length: 601 }, () => ({ lat: -34.6, lng: -58.3 })),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Distance Tampering on Update',
    targetPath: 'users/userA/rides/ride1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { distanceMeters: 999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning on Title Update',
    targetPath: 'users/userA/rides/ride1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { title: 'x'.repeat(200) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized Photo Payload',
    targetPath: 'users/userA/rides/ride1/photos/photo1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'photo1', ownerId: 'userA', rideId: 'ride1', dataUrl: 'a'.repeat(320001) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket Collection Scraping',
    targetPath: 'users/userA/rides',
    operation: 'list',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
