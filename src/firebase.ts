import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithRedirect,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { getRedirectResult, signInWithRedirect };

export function formatAuthError(error: unknown): {
  code: string;
  message: string;
  canTryNewTab: boolean;
} {
  const errObj = error as { code?: string; message?: string };
  const code = errObj?.code || 'auth/unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Jendela login Google diblokir oleh browser atau iframe. Izinkan pop-up pada browser atau buka aplikasi di tab baru.',
        canTryNewTab: true,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Jendela login Google ditutup sebelum proses masuk selesai. Silakan coba lagi.',
        canTryNewTab: true,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Domain "${host}" belum terdaftar di Authorized Domains Firebase Authentication. Tambahkan domain ini di Firebase Console > Authentication > Settings > Authorized domains.`,
        canTryNewTab: false,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Provider Google Sign-In belum diaktifkan di Firebase Console > Authentication > Sign-in method.',
        canTryNewTab: false,
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Koneksi jaringan bermasalah saat menghubungi server autentikasi Google.',
        canTryNewTab: false,
      };
    default:
      return {
        code,
        message: `Login Google gagal (${code}): ${errObj?.message || 'Periksa izin pop-up, cookie pihak ketiga, atau buka di tab baru.'}`,
        canTryNewTab: true,
      };
  }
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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
      return false;
    }
    return true;
  }
}

testConnection();
