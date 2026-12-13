import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  onSnapshot,
} from "firebase/firestore";
import {
  Client,
  ClientSubscription,
  PublicClientPortalData,
  PublicClientPortalSub,
} from "../types";
import { db, handleFirestoreError, sanitizeForFirestore } from "../lib/firebase";
import { isEncryptedPayload } from "../lib/crypto";

export const CLIENT_PORTALS_COLLECTION = "client_portals";

const LOCKED_SENTINELS = new Set([
  "🔒 Bloqueado",
  "⚠️ No se pudo descifrar",
]);

const PORTAL_TOKEN_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

const LOCAL_PORTAL_CACHE_PREFIX = "sm_portal_cache_";

export function isValidPortalToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== "string") return false;
  return /^[a-zA-Z0-9_-]{10,64}$/.test(token);
}

/**
 * Generates a short, unguessable cryptographically random URL-safe token (14 base62 chars).
 */
export function generateShortPortalToken(length = 14): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    out += PORTAL_TOKEN_ALPHABET[bytes[i] % PORTAL_TOKEN_ALPHABET.length];
  }
  return out;
}

export function getClientPortalUrl(token: string): string {
  if (typeof window === "undefined") return `/c/${token}`;
  return `${window.location.origin}/c/${token}`;
}

export function extractPortalTokenFromLocation(): string | null {
  if (typeof window === "undefined") return null;

  // 1. Clean path format: /c/<token>
  const pathMatch = window.location.pathname.match(
    /^\/c\/([a-zA-Z0-9_-]{10,64})\/?$/,
  );
  if (pathMatch && isValidPortalToken(pathMatch[1])) {
    return pathMatch[1];
  }

  // 2. Query param fallback: ?c=<token> or ?portal=<token>
  const params = new URLSearchParams(window.location.search);
  const paramToken = params.get("c") || params.get("portal");
  if (isValidPortalToken(paramToken)) {
    return paramToken;
  }

  return null;
}

export function hasLockedVaultFields(client: Client): boolean {
  return (client.subscriptions || []).some(
    (s) =>
      LOCKED_SENTINELS.has(s.password || "") ||
      LOCKED_SENTINELS.has(s.pin || "") ||
      isEncryptedPayload(s.password || "") ||
      isEncryptedPayload(s.pin || ""),
  );
}

function sanitizeSubForPortal(
  sub: ClientSubscription,
  showPassword: boolean,
): PublicClientPortalSub {
  const cleanPass =
    showPassword &&
    sub.password &&
    !LOCKED_SENTINELS.has(sub.password) &&
    !isEncryptedPayload(sub.password)
      ? sub.password.slice(0, 128)
      : undefined;

  const cleanPin =
    sub.pin &&
    !LOCKED_SENTINELS.has(sub.pin) &&
    !isEncryptedPayload(sub.pin)
      ? sub.pin.slice(0, 32)
      : undefined;

  return {
    id: String(sub.id).slice(0, 128),
    serviceName: sub.serviceName,
    hireDate: (sub.hireDate || "").slice(0, 32),
    cutDate: (sub.cutDate || "").slice(0, 32),
    ...(sub.periodUnit ? { periodUnit: sub.periodUnit } : {}),
    ...(typeof sub.periodValue === "number"
      ? { periodValue: sub.periodValue }
      : {}),
    ...(typeof sub.periodDays === "number" ? { periodDays: sub.periodDays } : {}),
    ...(sub.email ? { email: sub.email.slice(0, 180) } : {}),
    ...(cleanPass ? { password: cleanPass } : {}),
    ...(sub.profileName ? { profileName: sub.profileName.slice(0, 120) } : {}),
    ...(cleanPin ? { pin: cleanPin } : {}),
    status: sub.status,
    ...(typeof sub.price === "number" ? { price: sub.price } : {}),
    ...(sub.paymentStatus ? { paymentStatus: sub.paymentStatus } : {}),
    ...(typeof sub.amountPaid === "number"
      ? { amountPaid: sub.amountPaid }
      : {}),
    ...(sub.paymentMethod ? { paymentMethod: sub.paymentMethod } : {}),
    ...(sub.comboGroupId ? { comboGroupId: sub.comboGroupId.slice(0, 128) } : {}),
    ...(sub.comboName ? { comboName: sub.comboName.slice(0, 120) } : {}),
    ...(typeof sub.comboTotalPrice === "number"
      ? { comboTotalPrice: sub.comboTotalPrice }
      : {}),
  };
}

export function buildPublicPortalPayload(params: {
  client: Client;
  ownerId: string;
  businessName: string;
  supportPhone?: string;
}): PublicClientPortalData | null {
  const { client, ownerId, businessName, supportPhone } = params;
  if (!client.portalToken || !isValidPortalToken(client.portalToken) || !ownerId) {
    return null;
  }

  const showPassword = client.portalShowPassword !== false;
  const enabled = client.portalEnabled !== false;
  const subs = (client.subscriptions || [])
    .slice(0, 50)
    .map((s) => sanitizeSubForPortal(s, showPassword));

  return {
    token: client.portalToken,
    ownerId,
    clientId: client.id.slice(0, 128),
    clientName: (client.name || "Cliente").trim().slice(0, 120),
    clientStatus: client.status === "inactive" ? "inactive" : "active",
    businessName: (businessName || "StreamManager Pro").trim().slice(0, 120),
    ...(supportPhone?.trim()
      ? { supportPhone: supportPhone.trim().slice(0, 40) }
      : {}),
    enabled,
    showPassword,
    updatedAt: new Date().toISOString(),
    subscriptions: subs,
  };
}

function writeLocalPortalCache(payload: PublicClientPortalData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${LOCAL_PORTAL_CACHE_PREFIX}${payload.token}`,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore quota errors
  }
}

function readLocalPortalCache(token: string): PublicClientPortalData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      `${LOCAL_PORTAL_CACHE_PREFIX}${token}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicClientPortalData;
    return parsed?.enabled ? parsed : null;
  } catch {
    return null;
  }
}

function removeLocalPortalCache(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${LOCAL_PORTAL_CACHE_PREFIX}${token}`);
  } catch {
    // Ignore
  }
}

export function isPermissionDeniedError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err || "");
  const code = (err as { code?: string })?.code || "";
  return (
    code === "permission-denied" ||
    msg.toLowerCase().includes("permission-denied") ||
    msg.toLowerCase().includes("missing or insufficient permissions")
  );
}

export interface PortalSyncResult {
  ok: boolean;
  permissionDenied?: boolean;
}

export async function syncClientPortalDocument(
  payload: PublicClientPortalData,
): Promise<PortalSyncResult> {
  if (!isValidPortalToken(payload.token)) return { ok: false };

  try {
    const ref = doc(db, CLIENT_PORTALS_COLLECTION, payload.token);
    const clean = sanitizeForFirestore(payload);
    await setDoc(ref, clean);
    removeLocalPortalCache(payload.token);
    return { ok: true };
  } catch (error) {
    handleFirestoreError(
      error,
      "write",
      `${CLIENT_PORTALS_COLLECTION}/${payload.token}`,
    );
    const denied = isPermissionDeniedError(error);
    if (denied) {
      writeLocalPortalCache(payload);
    }
    return {
      ok: false,
      permissionDenied: denied,
    };
  }
}

export async function deleteClientPortalDocument(
  token: string,
): Promise<boolean> {
  if (!isValidPortalToken(token)) return false;
  removeLocalPortalCache(token);

  try {
    await deleteDoc(doc(db, CLIENT_PORTALS_COLLECTION, token));
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      "delete",
      `${CLIENT_PORTALS_COLLECTION}/${token}`,
    );
    return false;
  }
}

export type PublicPortalStatus =
  | "loading"
  | "ready"
  | "not_found"
  | "permission_denied"
  | "error";

export async function fetchPublicPortalByToken(token: string): Promise<{
  status: PublicPortalStatus;
  data: PublicClientPortalData | null;
}> {
  if (!isValidPortalToken(token)) {
    return { status: "not_found", data: null };
  }

  try {
    const snap = await getDoc(doc(db, CLIENT_PORTALS_COLLECTION, token));
    if (!snap.exists()) {
      const cached = readLocalPortalCache(token);
      if (cached) return { status: "ready", data: cached };
      return { status: "not_found", data: null };
    }
    const data = snap.data() as PublicClientPortalData;
    if (!data.enabled) {
      return { status: "not_found", data: null };
    }
    writeLocalPortalCache(data);
    return { status: "ready", data };
  } catch (error) {
    handleFirestoreError(
      error,
      "get",
      `${CLIENT_PORTALS_COLLECTION}/${token}`,
    );
    const cached = readLocalPortalCache(token);
    if (cached) {
      return { status: "ready", data: cached };
    }
    return {
      status: isPermissionDeniedError(error) ? "permission_denied" : "error",
      data: null,
    };
  }
}

export function subscribePublicPortalByToken(
  token: string,
  onUpdate: (state: {
    status: PublicPortalStatus;
    data: PublicClientPortalData | null;
  }) => void,
): () => void {
  if (!isValidPortalToken(token)) {
    onUpdate({ status: "not_found", data: null });
    return () => {};
  }

  const ref = doc(db, CLIENT_PORTALS_COLLECTION, token);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        const cached = readLocalPortalCache(token);
        if (cached) {
          onUpdate({ status: "ready", data: cached });
        } else {
          onUpdate({ status: "not_found", data: null });
        }
        return;
      }
      const data = snap.data() as PublicClientPortalData;
      if (!data.enabled) {
        removeLocalPortalCache(token);
        onUpdate({ status: "not_found", data: null });
        return;
      }
      writeLocalPortalCache(data);
      onUpdate({ status: "ready", data });
    },
    (error) => {
      handleFirestoreError(
        error,
        "get",
        `${CLIENT_PORTALS_COLLECTION}/${token}`,
      );
      const cached = readLocalPortalCache(token);
      if (cached) {
        onUpdate({ status: "ready", data: cached });
        return;
      }
      onUpdate({
        status: isPermissionDeniedError(error) ? "permission_denied" : "error",
        data: null,
      });
    },
  );
}

export function buildSafeSupportWhatsAppUrl(
  supportPhone?: string,
  clientName?: string,
): string | null {
  const digits = (supportPhone || "").replace(/[^0-9]/g, "");
  if (!digits || digits.length < 6) return null;
  const msg = clientName
    ? `Hola, soy ${clientName}. Consulto sobre mi enlace de suscripciones.`
    : "Hola, consulto sobre mi suscripción.";
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

export const PUBLIC_PORTAL_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isValidPortalId(id) {
      return id is string && id.size() >= 10 && id.size() <= 64 && id.matches('^[a-zA-Z0-9_\\\\-]+$');
    }

    function isValidPortalDoc(data) {
      return data.keys().hasAll(['token', 'ownerId', 'clientId', 'clientName', 'clientStatus', 'businessName', 'enabled', 'showPassword', 'updatedAt', 'subscriptions'])
        && data.keys().hasOnly(['token', 'ownerId', 'clientId', 'clientName', 'clientStatus', 'businessName', 'supportPhone', 'enabled', 'showPassword', 'updatedAt', 'subscriptions'])
        && data.ownerId is string && data.ownerId == request.auth.uid
        && data.token is string && data.token.size() >= 10 && data.token.size() <= 64
        && data.clientId is string && data.clientId.size() <= 128
        && data.clientName is string && data.clientName.size() <= 120
        && data.clientStatus in ['active', 'inactive']
        && data.businessName is string && data.businessName.size() <= 120
        && (!('supportPhone' in data) || (data.supportPhone is string && data.supportPhone.size() <= 40))
        && data.enabled is bool
        && data.showPassword is bool
        && data.updatedAt is string && data.updatedAt.size() <= 64
        && data.subscriptions is list && data.subscriptions.size() <= 50;
    }

    match /users/{userId}/{collection}/{docId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }

    match /client_portals/{portalId} {
      allow get: if isValidPortalId(portalId) && resource != null && resource.data.enabled == true;
      allow list: if request.auth != null && resource.data.ownerId == request.auth.uid;
      allow create: if request.auth != null && isValidPortalId(portalId) && isValidPortalDoc(request.resource.data);
      allow update: if request.auth != null
        && isValidPortalId(portalId)
        && resource.data.ownerId == request.auth.uid
        && request.resource.data.ownerId == resource.data.ownerId
        && isValidPortalDoc(request.resource.data);
      allow delete: if request.auth != null && isValidPortalId(portalId) && resource.data.ownerId == request.auth.uid;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;
