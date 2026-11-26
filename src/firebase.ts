import { Capacitor } from '@capacitor/core';
import { SocialLogin, type GoogleLoginResponseOnline } from '@capgo/capacitor-social-login';
import { initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const WORKSPACE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
const googleWebClientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId || '';
export const db = firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

// In-memory OAuth access token cache only (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedDriveAccessToken: string | null = null;
let nativeSocialLoginInitPromise: Promise<void> | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

async function ensureNativeSocialLoginInitialized(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (!googleWebClientId) {
    throw new Error('Falta oAuthClientId (Web Client ID) en firebase-applet-config.json');
  }
  if (!nativeSocialLoginInitPromise) {
    nativeSocialLoginInitPromise = SocialLogin.initialize({
      google: {
        webClientId: googleWebClientId,
        mode: 'online',
      },
    }).catch((err) => {
      nativeSocialLoginInitPromise = null;
      throw err;
    });
  }
  await nativeSocialLoginInitPromise;
}

function notifyTokenListeners() {
  for (const listener of tokenListeners) {
    listener(cachedDriveAccessToken);
  }
}

export function subscribeDriveToken(listener: (token: string | null) => void): () => void {
  tokenListeners.add(listener);
  listener(cachedDriveAccessToken);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  notifyTokenListeners();
}

export function initAuth(
  onAuthChange: (user: User | null, driveAccessToken: string | null) => void
): () => void {
  if (!Capacitor.isNativePlatform()) {
    void getRedirectResult(auth, browserPopupRedirectResolver)
      .then((res) => {
        if (res) {
          const cred = GoogleAuthProvider.credentialFromResult(res);
          if (cred?.accessToken) {
            cachedDriveAccessToken = cred.accessToken;
            notifyTokenListeners();
          }
        }
      })
      .catch(() => {
        // Ignore empty/expired redirect result
      });
  }

  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
      notifyTokenListeners();
      onAuthChange(null, null);
      return;
    }
    if (!isSigningIn) {
      onAuthChange(user, cachedDriveAccessToken);
    } else {
      onAuthChange(user, cachedDriveAccessToken);
    }
  });
}

async function nativeAndroidGoogleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  await ensureNativeSocialLoginInitialized();

  let loginResponse: { provider: 'google'; result: GoogleLoginResponseOnline | { responseType: 'offline' } };
  try {
    loginResponse = await SocialLogin.login({
      provider: 'google',
      options: {
        scopes: [...WORKSPACE_SCOPES],
      },
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err ?? '');
    const isScopeOrAuthzIssue =
      /authoriz|scope|drive|consent|ModifiedMainActivity/i.test(rawMsg) &&
      !/USER_CANCELLED|28444|Developer console/i.test(rawMsg);
    if (!isScopeOrAuthzIssue) {
      throw err;
    }
    // Fallback without extra Drive scope so Firebase Auth sign-in still succeeds
    loginResponse = await SocialLogin.login({
      provider: 'google',
      options: {},
    });
  }

  const onlineResult =
    loginResponse.result && loginResponse.result.responseType === 'online'
      ? (loginResponse.result as GoogleLoginResponseOnline)
      : null;

  const idToken = onlineResult?.idToken || null;
  const accessToken = onlineResult?.accessToken?.token || null;

  if (!idToken) {
    throw new Error('Google no devolvió un token de identidad (idToken) válido.');
  }

  const credential = GoogleAuthProvider.credential(idToken, accessToken ?? undefined);
  const firebaseResult = await signInWithCredential(auth, credential);

  if (accessToken) {
    cachedDriveAccessToken = accessToken;
    notifyTokenListeners();
  }

  return {
    user: firebaseResult.user,
    accessToken: cachedDriveAccessToken,
  };
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  isSigningIn = true;
  try {
    if (Capacitor.isNativePlatform()) {
      return await nativeAndroidGoogleSignIn();
    }

    const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedDriveAccessToken = credential.accessToken;
      notifyTokenListeners();
    }
    return {
      user: result.user,
      accessToken: cachedDriveAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function formatAuthErrorEs(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message || '')
        : String(err ?? '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (Capacitor.isNativePlatform()) {
    if (/USER_CANCELLED|cancel/i.test(code) || /USER_CANCELLED|cancelled|canceled/i.test(message)) {
      return 'Se canceló el inicio de sesión con Google.';
    }
    if (/28444|Developer console|DEVELOPER_ERROR|10:|signature|SHA-?1/i.test(message)) {
      return 'Falta autorizar el APK en Firebase Console: agregá la app Android "app.pedalsur.odometro" con la huella SHA-1 de MaxBike y reintentá en unos minutos.';
    }
    if (/NoCredentialException|No credential|no account/i.test(message)) {
      return 'No se encontró una cuenta de Google lista en el teléfono (o todavía no se propagó la huella SHA-1 del APK en Firebase Console).';
    }
    if (/\[16\]|reauth/i.test(message)) {
      return 'Google pidió volver a verificar tu cuenta en el teléfono. Intentá de nuevo o revisá que tu cuenta esté en "Test users" de Google Cloud.';
    }
    return message
      ? `No se pudo iniciar sesión con Google en Android: ${message}`
      : 'No se pudo completar el inicio de sesión nativo con Google.';
  }

  if (code === 'auth/unauthorized-domain' || code === 'auth/bad-request') {
    return `Dominio "${host}" no autorizado en Firebase Auth. Agregalo en Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'El navegador bloqueó la ventana emergente de Google. Permití popups para este sitio e intentá de nuevo.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Se cerró la ventana de inicio de sesión antes de terminar.';
  }
  return 'No se pudo completar el inicio de sesión con Google.';
}

export async function googleLogout(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNativeSocialLoginInitialized();
      await SocialLogin.logout({ provider: 'google' });
    } catch {
      // Ignore native logout errors if already signed out
    }
  }
  await signOut(auth);
  cachedDriveAccessToken = null;
  notifyTokenListeners();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Por favor verificá la configuración de Firebase.');
    }
  }
}

void testConnection();
