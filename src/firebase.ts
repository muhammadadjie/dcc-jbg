import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const customDbId = (firebaseConfig as any).firestoreDatabaseId;
export const db = customDbId ? getFirestore(app, customDbId) : getFirestore(app);
export const auth = getAuth(app);

// Enforce browser local persistence so user session NEVER logs out unexpectedly
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Set auth persistence notice:', err);
});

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

// Connection test as required by Firebase integration guidelines
export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client is offline or starting up.');
    }
  }
}

// In-memory access token caching for Google Workspace APIs (Sheets, Drive, Tasks)
let cachedAccessToken: string | null = null;
type TokenListener = (token: string | null) => void;
const tokenListeners: TokenListener[] = [];

export function subscribeToAccessToken(listener: TokenListener): () => void {
  tokenListeners.push(listener);
  listener(cachedAccessToken);
  return () => {
    const idx = tokenListeners.indexOf(listener);
    if (idx !== -1) tokenListeners.splice(idx, 1);
  };
}

function setCachedAccessToken(token: string | null) {
  cachedAccessToken = token;
  tokenListeners.forEach((l) => l(token));
}

export async function getAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

// Clear token on auth state change to logged out
onAuthStateChanged(auth, (user) => {
  if (!user) {
    setCachedAccessToken(null);
  }
});

// Google Sign In with Workspace Scopes
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/tasks',
];

export async function signInWithGoogle(): Promise<{ user: User; accessToken: string | null } | null> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    
    // Add Google Workspace scopes for Sheets, Drive, and Tasks
    WORKSPACE_SCOPES.forEach((scope) => {
      provider.addScope(scope);
    });

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || null;
    setCachedAccessToken(token);

    return { user: result.user, accessToken: token };
  } catch (error: any) {
    const code = error?.code || '';
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return null;
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error('Domain ini belum masuk daftar Authorized Domains di Firebase Console.');
    }
    console.warn('Google Sign In notice:', code || error?.message || error);
    throw new Error(error?.message || 'Gagal masuk dengan Google.');
  }
}

// Sign Out
export async function signOutUser(): Promise<void> {
  setCachedAccessToken(null);
  await signOut(auth);
}

