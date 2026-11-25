import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Ride, RidePhoto, ThemePreference, TrackPoint } from '../types/ride';
import { downsampleTrack } from './geoMath';
import { getPhotosForRideLocal, savePhotoLocal, saveRideLocal } from './offlineDb';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureUserProfile(
  user: User,
  themePreference: ThemePreference
): Promise<ThemePreference> {
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: (user.displayName || 'Ciclista MaxBike').slice(0, 120),
        email: (user.email || 'usuario@maxbike.app').slice(0, 160),
        photoURL: (user.photoURL || '').slice(0, 500),
        themePreference,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return themePreference;
    } else {
      const data = snap.data();
      const remotePref = data.themePreference as ThemePreference | undefined;
      return remotePref && ['auto', 'light', 'dark'].includes(remotePref) ? remotePref : themePreference;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateUserThemePreference(user: User, themePreference: ThemePreference): Promise<void> {
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      themePreference,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function syncRideToCloud(user: User, ride: Ride, photos: RidePhoto[]): Promise<Ride> {
  const uid = sanitizeId(user.uid);
  const rideId = sanitizeId(ride.id);
  const ridePath = `users/${uid}/rides/${rideId}`;

  await ensureUserProfile(user, 'auto');

  const sampledTrack = downsampleTrack(ride.trackPoints, 550).map((pt) => ({
    lat: pt.lat,
    lng: pt.lng,
    ele: Math.round(pt.ele),
    ts: pt.ts,
    spd: Number((pt.spd || 0).toFixed(1)),
  }));

  try {
    const rideRef = doc(db, 'users', uid, 'rides', rideId);
    const existingSnap = await getDoc(rideRef);

    if (!existingSnap.exists()) {
      await setDoc(rideRef, {
        id: rideId,
        ownerId: uid,
        title: (ride.title || 'Recorrido en bicicleta').slice(0, 160),
        region: (ride.region || 'Argentina').slice(0, 120),
        startedAt: ride.startedAt,
        endedAt: Math.max(ride.startedAt, ride.endedAt),
        distanceMeters: Math.max(0, Math.round(ride.distanceMeters)),
        elapsedSeconds: Math.max(0, Math.round(ride.elapsedSeconds)),
        movingSeconds: Math.max(0, Math.round(ride.movingSeconds)),
        avgSpeedKmh: Math.max(0, Number(ride.avgSpeedKmh.toFixed(1))),
        maxSpeedKmh: Math.max(0, Number(ride.maxSpeedKmh.toFixed(1))),
        elevationGainM: Math.max(0, Math.round(ride.elevationGainM)),
        elevationLossM: Math.max(0, Math.round(ride.elevationLossM)),
        minAltitudeM: Math.round(ride.minAltitudeM),
        maxAltitudeM: Math.round(ride.maxAltitudeM),
        photoCount: Math.min(100, photos.length),
        weatherSummary: (ride.weatherSummary || '').slice(0, 200),
        trackPoints: sampledTrack,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(rideRef, {
        photoCount: Math.min(100, photos.length),
        updatedAt: serverTimestamp(),
      });
    }

    for (const photo of photos.filter((p) => p.mediaType !== 'video').slice(0, 100)) {
      const photoId = sanitizeId(photo.id);
      const photoPath = `${ridePath}/photos/${photoId}`;
      const photoRef = doc(db, 'users', uid, 'rides', rideId, 'photos', photoId);
      const photoSnap = await getDoc(photoRef);
      if (!photoSnap.exists()) {
        const safeDataUrl = photo.dataUrl.slice(0, 319000);
        if (safeDataUrl.length >= 10) {
          try {
            await setDoc(photoRef, {
              id: photoId,
              ownerId: uid,
              rideId,
              lat: photo.lat,
              lng: photo.lng,
              altitudeM: Math.round(photo.altitudeM),
              caption: (photo.caption || '').slice(0, 240),
              dataUrl: safeDataUrl,
              capturedAt: photo.capturedAt,
              createdAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, photoPath);
          }
        }
      }
    }

    const syncedRide: Ride = { ...ride, ownerId: uid, synced: true };
    await saveRideLocal(syncedRide);
    return syncedRide;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ridePath);
  }
}

export async function syncAllPendingRides(user: User, localRides: Ride[]): Promise<number> {
  let syncedCount = 0;
  for (const ride of localRides) {
    if (!ride.synced) {
      const photos = await getPhotosForRideLocal(ride.id);
      await syncRideToCloud(user, ride, photos);
      syncedCount++;
    }
  }
  return syncedCount;
}

export async function pullCloudRidesToLocal(user: User): Promise<Ride[]> {
  const uid = sanitizeId(user.uid);
  const ridesPath = `users/${uid}/rides`;
  try {
    const q = query(
      collection(db, 'users', uid, 'rides'),
      where('ownerId', '==', uid),
      orderBy('startedAt', 'desc')
    );
    const snap = await getDocs(q);
    const pulled: Ride[] = [];
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const ride: Ride = {
        id: String(d.id || docSnap.id),
        ownerId: uid,
        title: String(d.title || 'Recorrido'),
        region: String(d.region || 'Argentina'),
        startedAt: Number(d.startedAt || 0),
        endedAt: Number(d.endedAt || 0),
        distanceMeters: Number(d.distanceMeters || 0),
        elapsedSeconds: Number(d.elapsedSeconds || 0),
        movingSeconds: Number(d.movingSeconds || 0),
        avgSpeedKmh: Number(d.avgSpeedKmh || 0),
        maxSpeedKmh: Number(d.maxSpeedKmh || 0),
        elevationGainM: Number(d.elevationGainM || 0),
        elevationLossM: Number(d.elevationLossM || 0),
        minAltitudeM: Number(d.minAltitudeM || 0),
        maxAltitudeM: Number(d.maxAltitudeM || 0),
        photoCount: Number(d.photoCount || 0),
        weatherSummary: String(d.weatherSummary || ''),
        trackPoints: Array.isArray(d.trackPoints) ? (d.trackPoints as TrackPoint[]) : [],
        synced: true,
        createdAtMs: Number(d.startedAt || Date.now()),
      };
      await saveRideLocal(ride);
      pulled.push(ride);

      // Also pull photos if any and not yet cached locally
      if (ride.photoCount > 0) {
        const localPhotos = await getPhotosForRideLocal(ride.id);
        if (localPhotos.length < ride.photoCount) {
          const photosPath = `${ridesPath}/${ride.id}/photos`;
          try {
            const pQuery = query(
              collection(db, 'users', uid, 'rides', ride.id, 'photos'),
              where('ownerId', '==', uid)
            );
            const pSnap = await getDocs(pQuery);
            for (const pDoc of pSnap.docs) {
              const pd = pDoc.data();
              await savePhotoLocal({
                id: String(pd.id || pDoc.id),
                ownerId: uid,
                rideId: ride.id,
                lat: Number(pd.lat || 0),
                lng: Number(pd.lng || 0),
                altitudeM: Number(pd.altitudeM || 0),
                caption: String(pd.caption || ''),
                dataUrl: String(pd.dataUrl || ''),
                capturedAt: Number(pd.capturedAt || Date.now()),
              });
            }
          } catch (pErr) {
            handleFirestoreError(pErr, OperationType.LIST, photosPath);
          }
        }
      }
    }
    return pulled;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ridesPath);
  }
}

export async function updateRideMetadataInCloud(
  user: User,
  rideId: string,
  title: string,
  region: string
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(rideId);
  const path = `users/${uid}/rides/${cleanId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'rides', cleanId), {
      title: title.slice(0, 160),
      region: region.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRideFromCloud(user: User, rideId: string): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(rideId);
  const path = `users/${uid}/rides/${cleanId}`;
  try {
    const pQuery = query(
      collection(db, 'users', uid, 'rides', cleanId, 'photos'),
      where('ownerId', '==', uid)
    );
    const pSnap = await getDocs(pQuery);
    for (const pDoc of pSnap.docs) {
      await deleteDoc(doc(db, 'users', uid, 'rides', cleanId, 'photos', pDoc.id));
    }
    await deleteDoc(doc(db, 'users', uid, 'rides', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
