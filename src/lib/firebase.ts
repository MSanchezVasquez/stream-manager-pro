import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getFirestore,
  collection,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
} from "firebase/firestore";
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  setPersistence,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  EmailAuthProvider,
  linkWithCredential,
  updatePassword,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  confirmPasswordReset,
  verifyPasswordResetCode,
  User,
} from "firebase/auth";

// 2. Configuración apuntando a las variables de entorno de Firebase
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDZrZkyCnHiP2GpN9t1nfow_a2ZnyX7Q2E",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "gestor-streaming-ea667.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "gestor-streaming-ea667",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "gestor-streaming-ea667.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "37136935425",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:37136935425:web:5b8f074a44386a93cfee00",
};

// Initialize Firebase App lazily
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firestore
export const db = getFirestore(app);

// Initialize Auth with explicit persistent storage (IndexedDB -> localStorage fallback)
function initFirebaseAuth() {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = initFirebaseAuth();

/**
 * Ensures Firebase Auth uses durable local persistence (IndexedDB or localStorage fallback)
 * so user sessions survive browser restarts, tab suspends, and PWA updates.
 */
export async function ensureLocalPersistence(): Promise<void> {
  try {
    await setPersistence(auth, indexedDBLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch (err) {
      console.warn("No se pudo establecer persistencia local de Auth:", err);
    }
  }
}

// Collection Names
export const COLLECTIONS = {
  CLIENTS: "clients",
  SUPPLIERS: "suppliers",
  FREE_PROFILES: "free_profiles",
  QUICK_LINKS: "quick_links",
  TRANSACTIONS: "transactions",
  COMBOS: "combos",
};

/**
 * Helper error handler according to Firebase standards
 */
export function handleFirestoreError(
  error: unknown,
  operationType: string,
  path: string | null,
) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    userId: auth.currentUser?.uid || null,
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
}

/**
 * Seed initial data for a specific authenticated user (Only if explicitly requested by user)
 */
export async function seedInitialUserDataToFirestore(userId: string) {
  // Do not auto-seed fake data automatically
  return;
}

/**
 * Clear all documents in a user collection in Firestore
 */
export async function clearUserCollection(
  userId: string,
  collectionName: string,
) {
  if (!userId) return;
  try {
    const colRef = collection(db, "users", userId, collectionName);
    const snap = await getDocs(colRef);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } catch (err) {
    handleFirestoreError(err, "clear", `users/${userId}/${collectionName}`);
  }
}

/**
 * Clear all documents in a root collection in Firestore
 */
export async function clearCollection(collectionName: string) {
  try {
    const colRef = collection(db, collectionName);
    const snap = await getDocs(colRef);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } catch (err) {
    handleFirestoreError(err, "clear", collectionName);
  }
}

/**
 * Real-time listener for root Firestore collection
 */
export function subscribeCollection<T>(
  collectionName: string,
  onData: (data: T[]) => void,
) {
  try {
    const colRef = collection(db, collectionName);
    return onSnapshot(
      colRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const items = snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as T[];
          onData(items);
        } else {
          onData([]);
        }
      },
      (error) => {
        handleFirestoreError(error, "list", collectionName);
        onData([]);
      },
    );
  } catch (e) {
    handleFirestoreError(e, "subscribe", collectionName);
    onData([]);
    return () => {};
  }
}

/**
 * Recursively cleans an object by removing all keys that have an undefined value.
 * Firestore throws a fatal error if any field in an object or array is `undefined`.
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof data === "object") {
    if (data instanceof Date) return data;
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

/**
 * Save or update document in a root collection
 */
export async function saveDocument<T extends { id: string }>(
  collectionName: string,
  docData: T,
) {
  try {
    const cleanDoc = sanitizeForFirestore(docData);
    const docRef = doc(db, collectionName, cleanDoc.id);
    await setDoc(docRef, cleanDoc, { merge: true });
    return true;
  } catch (error) {
    handleFirestoreError(error, "write", `${collectionName}/${docData.id}`);
    return false;
  }
}

/**
 * Delete document from a root collection
 */
export async function deleteDocument(collectionName: string, docId: string) {
  try {
    const docRef = doc(db, collectionName, docId);
    await deleteDoc(docRef);
    return true;
  } catch (error) {
    handleFirestoreError(error, "delete", `${collectionName}/${docId}`);
    return false;
  }
}

/**
 * Real-time listener for a specific user's Firestore collection
 */
export function subscribeUserCollection<T>(
  userId: string,
  collectionName: string,
  onData: (data: T[]) => void,
  fallbackData: T[],
) {
  if (!userId) {
    onData(fallbackData);
    return () => {};
  }

  try {
    const colRef = collection(db, "users", userId, collectionName);
    return onSnapshot(
      colRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const items = snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          })) as T[];
          onData(items);
        } else {
          onData([]);
        }
      },
      (error) => {
        handleFirestoreError(
          error,
          "list",
          `users/${userId}/${collectionName}`,
        );
        onData(fallbackData);
      },
    );
  } catch (e) {
    handleFirestoreError(e, "subscribe", `users/${userId}/${collectionName}`);
    onData(fallbackData);
    return () => {};
  }
}

/**
 * Save or update document in a user's collection
 */
export async function saveUserDocument<T extends { id: string }>(
  userId: string,
  collectionName: string,
  docData: T,
) {
  if (!userId) return false;
  try {
    const cleanDoc = sanitizeForFirestore(docData);
    const docRef = doc(db, "users", userId, collectionName, cleanDoc.id);
    await setDoc(docRef, cleanDoc, { merge: true });
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      "write",
      `users/${userId}/${collectionName}/${docData.id}`,
    );
    return false;
  }
}

/**
 * Delete document from a user's collection
 */
export async function deleteUserDocument(
  userId: string,
  collectionName: string,
  docId: string,
) {
  if (!userId) return false;
  try {
    const docRef = doc(db, "users", userId, collectionName, docId);
    await deleteDoc(docRef);
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      "delete",
      `users/${userId}/${collectionName}/${docId}`,
    );
    return false;
  }
}

export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInAnonymously,
  EmailAuthProvider,
  linkWithCredential,
  updatePassword,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  confirmPasswordReset,
  verifyPasswordResetCode,
};
export type { User };
