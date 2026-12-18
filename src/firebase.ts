import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDJYb8Bk_pIMOjmFOjtKPYETitN9QAttZY',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'clickhank-6cab1.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'clickhank-6cab1',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'clickhank-6cab1.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '861009956776',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:861009956776:web:8b847cbc101b076d2d579d',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-DDGF9R5F24',
};

const app = initializeApp(firebaseConfig);
const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID?.trim();

export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  databaseId || undefined,
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn(
        'Firestore indisponível no momento (offline ou bloqueio de rede/restrição de domínio).',
      );
    }
  }
}

void testConnection();
