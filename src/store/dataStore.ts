import { create } from "zustand";
import { doc, runTransaction } from "firebase/firestore";
import {
  Client,
  Supplier,
  FreeProfile,
  QuickLink,
  ClientSubscription,
  SupplierAccount,
  CashTransaction,
  ComboPackage,
  PaymentMethod,
  PaymentStatus,
} from "../types";
import { getSubPaymentInfo } from "../utils/financeHelpers";
import { splitComboAmountPaid } from "../utils/comboHelpers";
import {
  db,
  COLLECTIONS,
  subscribeUserCollection,
  saveUserDocument,
  deleteUserDocument,
} from "../lib/firebase";
import { useAuthStore } from "./authStore";
import { useVaultStore } from "./vaultStore";
import { useMessageTemplateStore } from "./messageTemplateStore";
import { useSettingsStore } from "./settingsStore";
import { encryptText, decryptText, isEncryptedPayload } from "../lib/crypto";
import {
  buildPublicPortalPayload,
  deleteClientPortalDocument,
  generateShortPortalToken,
  hasLockedVaultFields,
  PortalSyncResult,
  syncClientPortalDocument,
} from "../utils/clientPortal";
import {
  findLinkedSupplierAccount,
  getAccountOccupancyReport,
  getPlatformFamily,
} from "../utils/supplierOccupancyHelpers";

const LOCKED_PLACEHOLDER = "🔒 Bloqueado";
const DECRYPT_ERROR_PLACEHOLDER = "⚠️ No se pudo descifrar";

interface DataState {
  clients: Client[];
  suppliers: Supplier[];
  freeProfiles: FreeProfile[];
  quickLinks: QuickLink[];
  transactions: CashTransaction[];
  combos: ComboPackage[];
  loading: boolean;
  isSyncing: boolean;
  setIsSyncing: (isSyncing: boolean) => void;

  subscribeToData: (uid: string | null) => () => void;
  saveClient: (client: Client) => Promise<boolean>;
  deleteClient: (clientId: string) => Promise<boolean>;
  saveSupplier: (supplier: Supplier) => Promise<boolean>;
  deleteSupplier: (supplierId: string) => Promise<boolean>;
  saveFreeProfile: (profile: FreeProfile) => Promise<boolean>;
  deleteFreeProfile: (profileId: string) => Promise<boolean>;
  syncFreeProfilesFromSuppliers: () => Promise<{
    created: number;
    updated: number;
    removed: number;
    linked: number;
  }>;
  saveQuickLink: (link: QuickLink) => Promise<boolean>;
  deleteQuickLink: (linkId: string) => Promise<boolean>;
  saveCombo: (combo: ComboPackage) => Promise<boolean>;
  deleteCombo: (comboId: string) => Promise<boolean>;
  saveTransaction: (tx: CashTransaction) => Promise<boolean>;
  deleteTransaction: (txId: string) => Promise<boolean>;
  recordSubscriptionPayment: (
    clientId: string,
    subId: string,
    payload: {
      paymentAmount: number;
      paymentMethod: PaymentMethod;
      paymentDate?: string;
      notes?: string;
      registerInCash?: boolean;
      forceMarkPaid?: boolean;
    },
  ) => Promise<boolean>;
  recordComboPayment: (
    clientId: string,
    comboGroupId: string,
    payload: {
      paymentAmount: number;
      paymentMethod: PaymentMethod;
      paymentDate?: string;
      notes?: string;
      registerInCash?: boolean;
      forceMarkPaid?: boolean;
    },
  ) => Promise<boolean>;
  assignFreeProfileToClient: (
    profile: FreeProfile,
    clientId: string,
    options?: {
      cutDate?: string;
      price?: number;
      profileName?: string;
      pin?: string;
    },
  ) => Promise<boolean>;
  enableClientPortal: (
    clientId: string,
    options?: {
      showPassword?: boolean;
      regenerate?: boolean;
      supportPhone?: string;
    },
  ) => Promise<{
    ok: boolean;
    client?: Client;
    permissionDenied?: boolean;
  }>;
  disableClientPortal: (clientId: string) => Promise<boolean>;
  exportDataJSON: () => void;
  importDataJSON: (jsonStr: string) => Promise<boolean>;
}

// ============================================================
// HELPERS DE CIFRADO / DESCIFRADO
// ============================================================
// Estrategia: los datos SIEMPRE se persisten en Firestore cifrados
// (si hay un vault configurado y desbloqueado al momento de guardar).
// En memoria (estado de Zustand / lo que ve la UI) siempre viven
// DESCIFRADOS para que los componentes existentes (ClientCard,
// SupplierList, etc.) no necesiten saber nada sobre cifrado.
//
// Si el vault está bloqueado:
//   - Al guardar: se persiste tal cual (sin cifrar) si nunca hubo
//     vault configurado, o se rechaza el guardado de campos sensibles
//     si el vault existe pero está bloqueado (ver saveClient).
//   - Al leer: los campos que vienen cifrados desde Firestore se
//     reemplazan por un placeholder visual en vez de mostrar ciphertext.

/**
 * Cifra un campo de texto sensible solo si hay una clave de vault activa.
 * Si no hay clave (vault nunca configurado), devuelve el texto tal cual
 * (comportamiento legado, retrocompatible).
 */
async function encryptField(
  value: string | undefined,
  key: CryptoKey | null,
): Promise<string | undefined> {
  if (!value) return value;
  if (!key) return value; // Sin vault configurado: se guarda en claro (legado)
  return encryptText(value, key);
}

/**
 * Descifra un campo de texto sensible.
 * - Si el valor no está cifrado (dato legado en texto plano), lo devuelve tal cual.
 * - Si está cifrado pero no hay clave (vault bloqueado), devuelve un placeholder.
 * - Si está cifrado y hay clave pero falla el descifrado (passphrase incorrecta
 *   o dato corrupto), devuelve un placeholder de error.
 */
async function decryptField(
  value: string | undefined,
  key: CryptoKey | null,
): Promise<string | undefined> {
  if (!value) return value;
  if (!isEncryptedPayload(value)) return value; // dato legado sin cifrar

  if (!key) return LOCKED_PLACEHOLDER;

  try {
    return await decryptText(value, key);
  } catch {
    return DECRYPT_ERROR_PLACEHOLDER;
  }
}

async function encryptSubscription(
  sub: ClientSubscription,
  key: CryptoKey | null,
): Promise<ClientSubscription> {
  const result: ClientSubscription = { ...sub };

  const encryptedPassword = await encryptField(sub.password, key);
  if (encryptedPassword !== undefined) {
    result.password = encryptedPassword;
  } else {
    delete result.password;
  }

  const encryptedPin = await encryptField(sub.pin, key);
  if (encryptedPin !== undefined) {
    result.pin = encryptedPin;
  } else {
    delete result.pin;
  }

  if (sub.freeProfileSnapshot) {
    const encryptedSnapshotPassword = await encryptField(
      sub.freeProfileSnapshot.password,
      key,
    );
    result.freeProfileSnapshot = { ...sub.freeProfileSnapshot };
    if (encryptedSnapshotPassword !== undefined) {
      result.freeProfileSnapshot.password = encryptedSnapshotPassword;
    } else {
      delete result.freeProfileSnapshot.password;
    }
  } else {
    delete result.freeProfileSnapshot;
  }

  return result;
}

async function decryptSubscription(
  sub: ClientSubscription,
  key: CryptoKey | null,
): Promise<ClientSubscription> {
  const result: ClientSubscription = {
    ...sub,
    password: await decryptField(sub.password, key),
    pin: await decryptField(sub.pin, key),
  };

  if (sub.freeProfileSnapshot) {
    result.freeProfileSnapshot = {
      ...sub.freeProfileSnapshot,
      password: await decryptField(sub.freeProfileSnapshot.password, key),
    };
  } else {
    delete result.freeProfileSnapshot;
  }

  return result;
}

async function encryptClient(
  client: Client,
  key: CryptoKey | null,
): Promise<Client> {
  return {
    ...client,
    subscriptions: await Promise.all(
      client.subscriptions.map((s) => encryptSubscription(s, key)),
    ),
  };
}

async function decryptClient(
  client: Client,
  key: CryptoKey | null,
): Promise<Client> {
  return {
    ...client,
    subscriptions: await Promise.all(
      client.subscriptions.map((s) => decryptSubscription(s, key)),
    ),
  };
}

async function encryptSupplierAccount(
  acc: SupplierAccount,
  key: CryptoKey | null,
): Promise<SupplierAccount> {
  return { ...acc, password: (await encryptField(acc.password, key)) || "" };
}

async function decryptSupplierAccount(
  acc: SupplierAccount,
  key: CryptoKey | null,
): Promise<SupplierAccount> {
  return { ...acc, password: (await decryptField(acc.password, key)) || "" };
}

async function encryptSupplier(
  supplier: Supplier,
  key: CryptoKey | null,
): Promise<Supplier> {
  return {
    ...supplier,
    accounts: await Promise.all(
      supplier.accounts.map((a) => encryptSupplierAccount(a, key)),
    ),
  };
}

async function decryptSupplier(
  supplier: Supplier,
  key: CryptoKey | null,
): Promise<Supplier> {
  return {
    ...supplier,
    accounts: await Promise.all(
      supplier.accounts.map((a) => decryptSupplierAccount(a, key)),
    ),
  };
}

async function encryptFreeProfile(
  profile: FreeProfile,
  key: CryptoKey | null,
): Promise<FreeProfile> {
  return {
    ...profile,
    password: (await encryptField(profile.password, key)) || "",
  };
}

async function decryptFreeProfile(
  profile: FreeProfile,
  key: CryptoKey | null,
): Promise<FreeProfile> {
  return {
    ...profile,
    password: (await decryptField(profile.password, key)) || "",
  };
}

// ============================================================

// Helper para identificar si una suscripción proviene de Perfiles Libres
export const isSubscriptionFromFreeProfile = (
  sub: ClientSubscription,
  existingFreeProfiles: FreeProfile[] = [],
): boolean => {
  if (sub.isFromFreeProfile || sub.freeProfileId || sub.freeProfileSnapshot) {
    return true;
  }
  // Si no tiene proveedor asignado y coincide en plataforma y correo con un perfil libre existente
  if (
    !sub.supplierName &&
    sub.email &&
    existingFreeProfiles.some(
      (fp) =>
        fp.serviceName === sub.serviceName &&
        fp.email?.toLowerCase().trim() === sub.email?.toLowerCase().trim(),
    )
  ) {
    return true;
  }
  return false;
};

// Helper para restaurar el inventario de perfiles libres a partir de suscripciones eliminadas
// NOTA: las suscripciones que llegan aquí ya están DESCIFRADAS (vienen del estado en memoria),
// así que se vuelven a cifrar antes de persistir el perfil restaurado.
const restoreFreeProfilesFromSubscriptions = async (
  uid: string,
  subscriptions: ClientSubscription[],
  currentFreeProfiles: FreeProfile[],
  vaultKey: CryptoKey | null,
): Promise<FreeProfile[]> => {
  const subsToRestore = subscriptions.filter((sub) =>
    isSubscriptionFromFreeProfile(sub, currentFreeProfiles),
  );

  if (subsToRestore.length === 0) {
    return currentFreeProfiles;
  }

  let updatedProfiles = [...currentFreeProfiles];

  for (const sub of subsToRestore) {
    const matchIdx = updatedProfiles.findIndex((fp) => {
      if (sub.freeProfileId && fp.id === sub.freeProfileId) return true;
      if (
        sub.email &&
        fp.serviceName === sub.serviceName &&
        fp.email.toLowerCase().trim() === sub.email.toLowerCase().trim()
      ) {
        return true;
      }
      return false;
    });

    if (matchIdx >= 0) {
      const existing = updatedProfiles[matchIdx];
      const incremented: FreeProfile = {
        ...existing,
        quantity: (existing.quantity || 0) + 1,
      };
      updatedProfiles[matchIdx] = incremented;
      await saveUserDocument(
        uid,
        COLLECTIONS.FREE_PROFILES,
        await encryptFreeProfile(incremented, vaultKey),
      );
    } else {
      const restoredProfile: FreeProfile = {
        id:
          sub.freeProfileSnapshot?.id ||
          sub.freeProfileId ||
          `fp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        serviceName: sub.serviceName,
        quantity: 1,
        email: sub.email || sub.freeProfileSnapshot?.email || "",
        password: sub.password || sub.freeProfileSnapshot?.password || "",
        browser: sub.freeProfileSnapshot?.browser || "Google Chrome",
        notes: sub.freeProfileSnapshot?.notes || sub.notes || "",
      };
      updatedProfiles.push(restoredProfile);
      await saveUserDocument(
        uid,
        COLLECTIONS.FREE_PROFILES,
        await encryptFreeProfile(restoredProfile, vaultKey),
      );
    }
  }

  return updatedProfiles;
};

export const useDataStore = create<DataState>((set, get) => {
  const withSync = async <T>(operation: () => Promise<T>): Promise<T> => {
    set({ isSyncing: true });
    try {
      return await operation();
    } finally {
      set({ isSyncing: false });
    }
  };

  /** Clave de vault vigente en este instante (puede ser null = bloqueado/sin configurar) */
  const getVaultKey = () => useVaultStore.getState().key;

  const syncPortalForClient = async (
    uid: string,
    client: Client,
    supportPhoneOverride?: string,
  ): Promise<PortalSyncResult | null> => {
    if (!client.portalToken || !client.portalEnabled) return null;
    if (hasLockedVaultFields(client)) return null;
    const businessName = useMessageTemplateStore.getState().businessName;
    const supportPhone =
      supportPhoneOverride !== undefined
        ? supportPhoneOverride
        : useSettingsStore.getState().supportWhatsAppPhone;
    const payload = buildPublicPortalPayload({
      client,
      ownerId: uid,
      businessName,
      supportPhone,
    });
    if (!payload) return null;
    return syncClientPortalDocument(payload);
  };

  return {
    clients: [],
    suppliers: [],
    freeProfiles: [],
    quickLinks: [],
    transactions: [],
    combos: [],
    loading: true,
    isSyncing: false,
    setIsSyncing: (isSyncing) => set({ isSyncing }),

    subscribeToData: (uid) => {
      if (!uid) {
        set({
          clients: [],
          suppliers: [],
          freeProfiles: [],
          quickLinks: [],
          transactions: [],
          combos: [],
          loading: false,
        });
        return () => {};
      }

      set({ loading: true });

      // Guardamos la última versión "cruda" (tal como llega de Firestore,
      // potencialmente cifrada) para poder re-descifrar cuando el usuario
      // desbloquee el vault después de que los datos ya se cargaron.
      let lastRawClients: Client[] = [];
      let lastRawSuppliers: Supplier[] = [];
      let lastRawFreeProfiles: FreeProfile[] = [];

      const applyClients = async () => {
        const key = getVaultKey();
        const decrypted = await Promise.all(
          lastRawClients.map((c) => decryptClient(c, key)),
        );
        set({ clients: decrypted, loading: false });
      };

      const applySuppliers = async () => {
        const key = getVaultKey();
        const decrypted = await Promise.all(
          lastRawSuppliers.map((s) => decryptSupplier(s, key)),
        );
        set({ suppliers: decrypted });
      };

      const applyFreeProfiles = async () => {
        const key = getVaultKey();
        const decrypted = await Promise.all(
          lastRawFreeProfiles.map((p) => decryptFreeProfile(p, key)),
        );
        set({ freeProfiles: decrypted });
      };

      const unsubClients = subscribeUserCollection<Client>(
        uid,
        COLLECTIONS.CLIENTS,
        (data) => {
          lastRawClients = data;
          applyClients();
        },
        [],
      );
      const unsubSuppliers = subscribeUserCollection<Supplier>(
        uid,
        COLLECTIONS.SUPPLIERS,
        (data) => {
          lastRawSuppliers = data;
          applySuppliers();
        },
        [],
      );
      const unsubProfiles = subscribeUserCollection<FreeProfile>(
        uid,
        COLLECTIONS.FREE_PROFILES,
        (data) => {
          lastRawFreeProfiles = data;
          applyFreeProfiles();
        },
        [],
      );
      const unsubLinks = subscribeUserCollection<QuickLink>(
        uid,
        COLLECTIONS.QUICK_LINKS,
        (data) => set({ quickLinks: data }),
        [],
      );
      const unsubTransactions = subscribeUserCollection<CashTransaction>(
        uid,
        COLLECTIONS.TRANSACTIONS,
        (data) => {
          const sorted = [...data].sort((a, b) => {
            const dateCmp = (b.date || "").localeCompare(a.date || "");
            if (dateCmp !== 0) return dateCmp;
            return (b.createdAt || "").localeCompare(a.createdAt || "");
          });
          set({ transactions: sorted });
        },
        [],
      );
      const unsubCombos = subscribeUserCollection<ComboPackage>(
        uid,
        COLLECTIONS.COMBOS,
        (data) => {
          const sorted = [...data].sort((a, b) =>
            (a.name || "").localeCompare(b.name || "", "es", { sensitivity: "base" }),
          );
          set({ combos: sorted });
        },
        [],
      );

      // Cuando el vault se desbloquea/bloquea (ej. el usuario ingresa la
      // passphrase en el modal), volvemos a descifrar los datos ya cargados
      // sin esperar un nuevo snapshot de Firestore.
      const unsubVault = useVaultStore.subscribe((state, prevState) => {
        if (state.key !== prevState.key) {
          applyClients();
          applySuppliers();
          applyFreeProfiles();
        }
      });

      return () => {
        unsubClients();
        unsubSuppliers();
        unsubProfiles();
        unsubLinks();
        unsubTransactions();
        unsubCombos();
        unsubVault();
      };
    },

    // --- CRUD CLIENTES ---
    saveClient: async (client) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !client) return false;

        const vaultKey = getVaultKey();
        const previousClients = get().clients;
        const existingClient = previousClients.find((c) => c?.id === client.id);

        // Actualiza el estado local (en claro) de forma optimista
        set((state) => {
          const idx = state.clients.findIndex((c) => c?.id === client.id);
          if (idx >= 0) {
            const newClients = [...state.clients];
            newClients[idx] = client;
            return { clients: newClients };
          }
          return { clients: [client, ...state.clients] };
        });

        // Cifra antes de persistir en Firestore
        const clientToPersist = await encryptClient(client, vaultKey);

        const success = await saveUserDocument(
          uid,
          COLLECTIONS.CLIENTS,
          clientToPersist,
        );
        if (!success) {
          // Rollback
          set({ clients: previousClients });
          return false;
        }

        // Si al editar el cliente se eliminaron suscripciones que venían de Perfiles Libres, restaurarlas
        if (existingClient?.subscriptions) {
          const newSubIds = new Set(
            (client.subscriptions || []).map((s) => s.id),
          );
          const removedSubs = existingClient.subscriptions.filter(
            (s) => !newSubIds.has(s.id),
          );
          if (removedSubs.length > 0) {
            try {
              const updatedProfiles =
                await restoreFreeProfilesFromSubscriptions(
                  uid,
                  removedSubs,
                  get().freeProfiles,
                  vaultKey,
                );
              set({ freeProfiles: updatedProfiles });
            } catch (err) {
              console.error(
                "Error al restaurar perfiles libres tras modificar suscripciones:",
                err,
              );
            }
          }
        }

        if (client.portalToken && client.portalEnabled) {
          void syncPortalForClient(uid, client);
        }

        return true;
      }),

    deleteClient: async (clientId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !clientId) return false;

        const vaultKey = getVaultKey();
        const previousClients = get().clients;
        const clientToDelete = previousClients.find((c) => c?.id === clientId);

        set((state) => ({
          clients: state.clients.filter((c) => c?.id !== clientId),
        }));

        const success = await deleteUserDocument(
          uid,
          COLLECTIONS.CLIENTS,
          clientId,
        );
        if (!success) {
          set({ clients: previousClients });
          return false;
        }

        // Si el cliente eliminado tenía suscripciones que provenían de Perfiles Libres, restaurar su stock
        if (
          clientToDelete?.subscriptions &&
          clientToDelete.subscriptions.length > 0
        ) {
          try {
            const updatedProfiles = await restoreFreeProfilesFromSubscriptions(
              uid,
              clientToDelete.subscriptions,
              get().freeProfiles,
              vaultKey,
            );
            set({ freeProfiles: updatedProfiles });
          } catch (err) {
            console.error(
              "Error al restaurar perfiles libres tras eliminar cliente:",
              err,
            );
          }
        }

        if (clientToDelete?.portalToken) {
          void deleteClientPortalDocument(clientToDelete.portalToken);
        }

        return true;
      }),

    // --- CRUD PROVEEDORES ---
    saveSupplier: async (supplier) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !supplier) return false;

        const vaultKey = getVaultKey();
        const previousSuppliers = get().suppliers;
        const previousProfiles = get().freeProfiles;
        const previousClients = get().clients;
        const oldSupplier = previousSuppliers.find((s) => s?.id === supplier.id);

        const normStr = (v?: string) => (v || "").toLowerCase().trim();

        // Detectar y sincronizar perfiles libres y suscripciones de clientes asociados
        let nextProfiles = [...previousProfiles];
        const changedProfilesMap = new Map<string, FreeProfile>();
        const currentAccIds = new Set((supplier.accounts || []).map((a) => a.id));
        const accSyncTargets: Array<{
          newAcc: SupplierAccount;
          oldAcc?: SupplierAccount;
          matchedProfileIds: Set<string>;
        }> = [];

        for (const newAcc of supplier.accounts || []) {
          const oldAcc = oldSupplier?.accounts?.find((a) => a.id === newAcc.id);
          const matchedProfileIds = new Set<string>();

          const oldAccService = normStr(oldAcc?.serviceName);
          const oldAccEmail = normStr(oldAcc?.email);
          const newAccService = normStr(newAcc.serviceName);
          const newAccEmail = normStr(newAcc.email);
          const oldAccFamily = getPlatformFamily(oldAcc?.serviceName);
          const newAccFamily = getPlatformFamily(newAcc.serviceName);

          nextProfiles = nextProfiles.map((fp) => {
            if (!fp) return fp;

            const fpService = normStr(fp.serviceName);
            const fpEmail = normStr(fp.email);
            const fpFamily = getPlatformFamily(fp.serviceName);

            // Coincidencia 1: ID directo de cuenta de proveedor
            const isDirectMatch = Boolean(
              fp.supplierAccountId && fp.supplierAccountId === newAcc.id,
            );

            // Coincidencia 2: Mismo proveedor y misma familia de plataforma + correo (anterior o nuevo)
            const isSupplierAndPlatformMatch = Boolean(
              fp.supplierId &&
                fp.supplierId === supplier.id &&
                ((oldAcc &&
                  oldAccEmail &&
                  fpEmail === oldAccEmail &&
                  (fpService === oldAccService ||
                    (Boolean(oldAccFamily) && fpFamily === oldAccFamily))) ||
                  (newAccEmail &&
                    fpEmail === newAccEmail &&
                    (fpService === newAccService ||
                      (Boolean(newAccFamily) && fpFamily === newAccFamily)))),
            );

            // Coincidencia 3: Mismo correo y misma familia de plataforma (cuando no está vinculado a otro proveedor)
            const belongsToOtherSupplier = Boolean(
              fp.supplierId && fp.supplierId !== supplier.id,
            );
            const isPlatformAndEmailMatch =
              !belongsToOtherSupplier &&
              Boolean(
                (oldAcc &&
                  oldAccEmail &&
                  fpEmail === oldAccEmail &&
                  (fpService === oldAccService ||
                    (Boolean(oldAccFamily) && fpFamily === oldAccFamily))) ||
                  (newAccEmail &&
                    fpEmail === newAccEmail &&
                    (fpService === newAccService ||
                      (Boolean(newAccFamily) && fpFamily === newAccFamily))),
              );

            if (
              !isDirectMatch &&
              !isSupplierAndPlatformMatch &&
              !isPlatformAndEmailMatch
            ) {
              return fp;
            }

            matchedProfileIds.add(fp.id);

            const preservedServiceName =
              oldAcc && fpService === oldAccService
                ? newAcc.serviceName
                : isDirectMatch && newAccFamily === fpFamily
                  ? fp.serviceName
                  : newAcc.serviceName;

            const updatedFp: FreeProfile = {
              ...fp,
              serviceName: preservedServiceName,
              email: newAcc.email,
              password: newAcc.password,
              expirationDate: newAcc.expirationDate || fp.expirationDate,
              browser: newAcc.browser || fp.browser,
              supplierId: supplier.id,
              supplierName: supplier.name,
              supplierAccountId: newAcc.id,
            };

            const hasChanges =
              fp.serviceName !== updatedFp.serviceName ||
              fp.email !== updatedFp.email ||
              fp.password !== updatedFp.password ||
              fp.expirationDate !== updatedFp.expirationDate ||
              fp.browser !== updatedFp.browser ||
              fp.supplierId !== updatedFp.supplierId ||
              fp.supplierName !== updatedFp.supplierName ||
              fp.supplierAccountId !== updatedFp.supplierAccountId;

            if (hasChanges) {
              changedProfilesMap.set(updatedFp.id, updatedFp);
              return updatedFp;
            }

            return fp;
          });

          accSyncTargets.push({ newAcc, oldAcc, matchedProfileIds });
        }

        // Limpiar vínculos huérfanos en perfiles libres si se eliminó alguna cuenta de este proveedor
        nextProfiles = nextProfiles.map((fp) => {
          if (!fp) return fp;
          const pointsToDeletedAcc =
            fp.supplierId === supplier.id &&
            fp.supplierAccountId &&
            !currentAccIds.has(fp.supplierAccountId);
          if (!pointsToDeletedAcc) return fp;

          const unlinked: FreeProfile = { ...fp };
          delete unlinked.supplierId;
          delete unlinked.supplierName;
          delete unlinked.supplierAccountId;
          changedProfilesMap.set(unlinked.id, unlinked);
          return unlinked;
        });

        // Sincronizar clientes (activos e inactivos) vinculados a estas cuentas de proveedor
        const changedClientsMap = new Map<string, Client>();
        const newSupNameNorm = normStr(supplier.name);
        const oldSupNameNorm = normStr(oldSupplier?.name);

        const findMatchingTargetForSub = (sub: ClientSubscription) => {
          const subProfileId = sub.freeProfileId || sub.freeProfileSnapshot?.id;
          const subSupNorm = normStr(sub.supplierName);
          const subEmailNorm = normStr(sub.email);
          const snapEmailNorm = normStr(sub.freeProfileSnapshot?.email);
          const subServiceNorm = normStr(sub.serviceName);
          const snapServiceNorm = normStr(sub.freeProfileSnapshot?.serviceName);
          const subFamily = getPlatformFamily(sub.serviceName);

          // 1. Coincidencia directa por freeProfileId vinculado a una cuenta del proveedor
          if (subProfileId) {
            const byProfileId = accSyncTargets.find((t) =>
              t.matchedProfileIds.has(subProfileId),
            );
            if (byProfileId) return byProfileId;
          }

          // Si la suscripción especifica explícitamente otro proveedor distinto, no sobrescribir
          const belongsToDifferentSupplier = Boolean(
            subSupNorm &&
              subSupNorm !== newSupNameNorm &&
              (!oldSupNameNorm || subSupNorm !== oldSupNameNorm),
          );
          if (belongsToDifferentSupplier) return undefined;

          // 2. Coincidencia exacta de correo + plataforma exacta (anterior o actual)
          const exactMatch = accSyncTargets.find(({ newAcc, oldAcc }) => {
            const oldEmail = normStr(oldAcc?.email);
            const newEmail = normStr(newAcc.email);
            const oldService = normStr(oldAcc?.serviceName);
            const newService = normStr(newAcc.serviceName);

            const emailMatches = Boolean(
              (oldEmail && (subEmailNorm === oldEmail || snapEmailNorm === oldEmail)) ||
                (newEmail && (subEmailNorm === newEmail || snapEmailNorm === newEmail)),
            );
            if (!emailMatches) return false;

            return Boolean(
              (oldService && (subServiceNorm === oldService || snapServiceNorm === oldService)) ||
                (newService && (subServiceNorm === newService || snapServiceNorm === newService)),
            );
          });
          if (exactMatch) return exactMatch;

          // 3. Coincidencia por correo exacto + misma familia de plataforma
          // (ej. proveedor "Netflix Premium" <-> cliente "Netflix Perfil Privado")
          return accSyncTargets.find(({ newAcc, oldAcc }) => {
            const oldEmail = normStr(oldAcc?.email);
            const newEmail = normStr(newAcc.email);
            const targetFamily = getPlatformFamily(
              oldAcc?.serviceName || newAcc.serviceName,
            );

            const emailMatches = Boolean(
              (oldEmail && (subEmailNorm === oldEmail || snapEmailNorm === oldEmail)) ||
                (newEmail && (subEmailNorm === newEmail || snapEmailNorm === newEmail)),
            );
            return emailMatches && Boolean(targetFamily) && subFamily === targetFamily;
          });
        };

        const nextClients = previousClients.map((client) => {
          if (!client || !Array.isArray(client.subscriptions)) return client;

          let clientModified = false;
          const nextSubs = client.subscriptions.map((sub) => {
            if (!sub) return sub;
            const match = findMatchingTargetForSub(sub);
            if (!match) return sub;

            const { newAcc, oldAcc } = match;
            const oldServiceNorm = normStr(oldAcc?.serviceName);
            const subServiceNorm = normStr(sub.serviceName);

            const nextServiceName =
              oldAcc && subServiceNorm === oldServiceNorm
                ? newAcc.serviceName
                : sub.serviceName;

            const nextSupplierName =
              sub.supplierName || sub.isFromFreeProfile || sub.freeProfileId
                ? supplier.name
                : sub.supplierName;

            let nextSnapshot = sub.freeProfileSnapshot;
            let snapshotChanged = false;
            if (sub.freeProfileSnapshot) {
              const snapServiceNorm = normStr(sub.freeProfileSnapshot.serviceName);
              const updatedSnapshot = {
                ...sub.freeProfileSnapshot,
                serviceName:
                  oldAcc && snapServiceNorm === oldServiceNorm
                    ? newAcc.serviceName
                    : sub.freeProfileSnapshot.serviceName,
                email: newAcc.email,
                password: newAcc.password,
                browser: newAcc.browser || sub.freeProfileSnapshot.browser,
                supplierName: supplier.name,
              };
              snapshotChanged =
                sub.freeProfileSnapshot.serviceName !== updatedSnapshot.serviceName ||
                sub.freeProfileSnapshot.email !== updatedSnapshot.email ||
                sub.freeProfileSnapshot.password !== updatedSnapshot.password ||
                sub.freeProfileSnapshot.browser !== updatedSnapshot.browser ||
                sub.freeProfileSnapshot.supplierName !== updatedSnapshot.supplierName;
              nextSnapshot = updatedSnapshot;
            }

            const hasSubChanges =
              sub.password !== newAcc.password ||
              sub.email !== newAcc.email ||
              sub.serviceName !== nextServiceName ||
              sub.supplierName !== nextSupplierName ||
              snapshotChanged;

            if (!hasSubChanges) return sub;

            clientModified = true;
            const updatedSub: ClientSubscription = {
              ...sub,
              serviceName: nextServiceName,
              email: newAcc.email,
              password: newAcc.password,
              ...(nextSupplierName !== undefined ? { supplierName: nextSupplierName } : {}),
              ...(nextSnapshot ? { freeProfileSnapshot: nextSnapshot } : {}),
            };
            return updatedSub;
          });

          if (!clientModified) return client;

          const updatedClient: Client = {
            ...client,
            subscriptions: nextSubs,
          };
          changedClientsMap.set(updatedClient.id, updatedClient);
          return updatedClient;
        });

        // Actualizar optimísticamente en el estado local de Zustand
        set((state) => {
          const idx = state.suppliers.findIndex((s) => s?.id === supplier.id);
          const newSuppliers =
            idx >= 0
              ? state.suppliers.map((s, i) => (i === idx ? supplier : s))
              : [supplier, ...state.suppliers];

          return {
            suppliers: newSuppliers,
            freeProfiles: nextProfiles,
            clients: nextClients,
          };
        });

        const supplierToPersist = await encryptSupplier(supplier, vaultKey);

        const success = await saveUserDocument(
          uid,
          COLLECTIONS.SUPPLIERS,
          supplierToPersist,
        );
        if (!success) {
          // Rollback
          set({
            suppliers: previousSuppliers,
            freeProfiles: previousProfiles,
            clients: previousClients,
          });
          return false;
        }

        // Persistir los perfiles libres y clientes actualizados en Firestore en paralelo
        const persistenceTasks: Promise<void>[] = [];

        if (changedProfilesMap.size > 0) {
          for (const changedFp of changedProfilesMap.values()) {
            persistenceTasks.push(
              (async () => {
                try {
                  const profileToPersist = await encryptFreeProfile(
                    changedFp,
                    vaultKey,
                  );
                  await saveUserDocument(
                    uid,
                    COLLECTIONS.FREE_PROFILES,
                    profileToPersist,
                  );
                } catch (err) {
                  console.error(
                    "Error al persistir perfil libre sincronizado con proveedor:",
                    err,
                  );
                }
              })(),
            );
          }
        }

        if (changedClientsMap.size > 0) {
          for (const changedClient of changedClientsMap.values()) {
            persistenceTasks.push(
              (async () => {
                try {
                  const clientToPersist = await encryptClient(
                    changedClient,
                    vaultKey,
                  );
                  await saveUserDocument(
                    uid,
                    COLLECTIONS.CLIENTS,
                    clientToPersist,
                  );
                  if (changedClient.portalToken && changedClient.portalEnabled) {
                    await syncPortalForClient(uid, changedClient);
                  }
                } catch (err) {
                  console.error(
                    "Error al persistir cliente sincronizado con proveedor:",
                    err,
                  );
                }
              })(),
            );
          }
        }

        if (persistenceTasks.length > 0) {
          await Promise.all(persistenceTasks);
        }

        return success;
      }),

    deleteSupplier: async (supplierId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !supplierId) return false;

        const vaultKey = getVaultKey();
        const previousSuppliers = get().suppliers;
        const previousProfiles = get().freeProfiles;
        const deletedSupplier = previousSuppliers.find((s) => s?.id === supplierId);
        const deletedAccIds = new Set(
          (deletedSupplier?.accounts || []).map((a) => a.id),
        );

        const unlinkedProfiles: FreeProfile[] = [];
        const nextProfiles = previousProfiles.map((fp) => {
          if (!fp) return fp;
          const isLinkedToDeleted =
            fp.supplierId === supplierId ||
            (fp.supplierAccountId && deletedAccIds.has(fp.supplierAccountId));
          if (!isLinkedToDeleted) return fp;

          const cleaned: FreeProfile = { ...fp };
          delete cleaned.supplierId;
          delete cleaned.supplierName;
          delete cleaned.supplierAccountId;
          unlinkedProfiles.push(cleaned);
          return cleaned;
        });

        set((state) => ({
          suppliers: state.suppliers.filter((s) => s?.id !== supplierId),
          freeProfiles: nextProfiles,
        }));

        const success = await deleteUserDocument(
          uid,
          COLLECTIONS.SUPPLIERS,
          supplierId,
        );
        if (!success) {
          set({ suppliers: previousSuppliers, freeProfiles: previousProfiles });
          return false;
        }

        if (unlinkedProfiles.length > 0) {
          await Promise.all(
            unlinkedProfiles.map(async (fp) => {
              try {
                const encrypted = await encryptFreeProfile(fp, vaultKey);
                await saveUserDocument(uid, COLLECTIONS.FREE_PROFILES, encrypted);
              } catch (err) {
                console.error(
                  "Error al desvincular perfil libre de proveedor eliminado:",
                  err,
                );
              }
            }),
          );
        }

        return success;
      }),

    // --- CRUD PERFILES LIBRES ---
    saveFreeProfile: async (profile) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !profile) return false;

        const vaultKey = getVaultKey();
        const previousProfiles = get().freeProfiles;
        const allSuppliers = get().suppliers;

        let normalizedProfile: FreeProfile = { ...profile };

        if (normalizedProfile.supplierAccountId === "") {
          // Desvinculación explícita desde la UI
          delete normalizedProfile.supplierAccountId;
          delete normalizedProfile.supplierId;
          delete normalizedProfile.supplierName;
        } else if (normalizedProfile.supplierAccountId) {
          // Validar vínculo directo con cuenta de proveedor
          const linked = findLinkedSupplierAccount(normalizedProfile, allSuppliers);
          if (linked) {
            normalizedProfile = {
              ...normalizedProfile,
              supplierId: linked.supplier.id,
              supplierName: linked.supplier.name,
              supplierAccountId: linked.account.id,
              expirationDate:
                linked.account.expirationDate || normalizedProfile.expirationDate,
              browser: normalizedProfile.browser || linked.account.browser,
            };
          } else {
            delete normalizedProfile.supplierAccountId;
            delete normalizedProfile.supplierId;
            delete normalizedProfile.supplierName;
          }
        } else if (normalizedProfile.supplierId !== "") {
          // Intentar autovincular si coincide en correo + familia de plataforma
          const autoMatch = findLinkedSupplierAccount(
            normalizedProfile,
            allSuppliers,
          );
          if (autoMatch) {
            normalizedProfile = {
              ...normalizedProfile,
              supplierId: autoMatch.supplier.id,
              supplierName: autoMatch.supplier.name,
              supplierAccountId: autoMatch.account.id,
              expirationDate:
                autoMatch.account.expirationDate || normalizedProfile.expirationDate,
              browser: normalizedProfile.browser || autoMatch.account.browser,
            };
          }
        }

        set((state) => {
          const idx = state.freeProfiles.findIndex(
            (p) => p?.id === normalizedProfile.id,
          );
          if (idx >= 0) {
            const newProfiles = [...state.freeProfiles];
            newProfiles[idx] = normalizedProfile;
            return { freeProfiles: newProfiles };
          }
          return { freeProfiles: [normalizedProfile, ...state.freeProfiles] };
        });

        const profileToPersist = await encryptFreeProfile(
          normalizedProfile,
          vaultKey,
        );

        const success = await saveUserDocument(
          uid,
          COLLECTIONS.FREE_PROFILES,
          profileToPersist,
        );
        if (!success) {
          set({ freeProfiles: previousProfiles });
        }
        return success;
      }),

    syncFreeProfilesFromSuppliers: async () =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid) return { created: 0, updated: 0, removed: 0, linked: 0 };

        const vaultKey = getVaultKey();
        const { suppliers, clients, freeProfiles } = get();

        let created = 0;
        let updated = 0;
        let removed = 0;
        let linked = 0;

        let nextProfiles = [...freeProfiles];
        const toSave: FreeProfile[] = [];
        const toDeleteIds: string[] = [];

        for (const sup of suppliers) {
          if (!sup) continue;
          for (const acc of sup.accounts || []) {
            const report = getAccountOccupancyReport(
              acc,
              sup,
              clients,
              nextProfiles,
            );
            const matched = report.matchedFreeProfiles;

            if (matched.length > 0) {
              const primary = matched[0];
              const wasUnlinked = !primary.supplierAccountId;

              if (report.availableSlots <= 0) {
                // La cuenta está llena o sobrevendida: retirar perfiles libres vinculados para evitar sobreventa
                for (const fp of matched) {
                  toDeleteIds.push(fp.id);
                  nextProfiles = nextProfiles.filter((p) => p.id !== fp.id);
                  removed++;
                }
                continue;
              }

              const syncedPrimary: FreeProfile = {
                ...primary,
                quantity: report.availableSlots,
                email: acc.email,
                password: acc.password || primary.password,
                browser: acc.browser || primary.browser,
                supplierId: sup.id,
                supplierName: sup.name,
                supplierAccountId: acc.id,
                expirationDate: acc.expirationDate || primary.expirationDate,
              };

              const changed =
                primary.quantity !== syncedPrimary.quantity ||
                primary.email !== syncedPrimary.email ||
                primary.password !== syncedPrimary.password ||
                primary.browser !== syncedPrimary.browser ||
                primary.supplierId !== syncedPrimary.supplierId ||
                primary.supplierName !== syncedPrimary.supplierName ||
                primary.supplierAccountId !== syncedPrimary.supplierAccountId ||
                primary.expirationDate !== syncedPrimary.expirationDate;

              if (changed) {
                nextProfiles = nextProfiles.map((p) =>
                  p.id === syncedPrimary.id ? syncedPrimary : p,
                );
                toSave.push(syncedPrimary);
                updated++;
                if (wasUnlinked) linked++;
              }
            } else if (acc.status !== "expired" && report.availableSlots > 0) {
              // Crear perfil libre vinculado automáticamente con los cupos disponibles reales
              const newFp: FreeProfile = {
                id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                serviceName: acc.serviceName,
                quantity: report.availableSlots,
                email: acc.email,
                password: acc.password,
                browser: acc.browser || "Google Chrome",
                notes: acc.notes || "",
                supplierId: sup.id,
                supplierName: sup.name,
                supplierAccountId: acc.id,
                expirationDate: acc.expirationDate,
              };
              nextProfiles = [newFp, ...nextProfiles];
              toSave.push(newFp);
              created++;
            }
          }
        }

        if (toSave.length === 0 && toDeleteIds.length === 0) {
          return { created: 0, updated: 0, removed: 0, linked: 0 };
        }

        set({ freeProfiles: nextProfiles });

        await Promise.all([
          ...toSave.map(async (fp) => {
            const encrypted = await encryptFreeProfile(fp, vaultKey);
            await saveUserDocument(uid, COLLECTIONS.FREE_PROFILES, encrypted);
          }),
          ...toDeleteIds.map((id) =>
            deleteUserDocument(uid, COLLECTIONS.FREE_PROFILES, id),
          ),
        ]);

        return { created, updated, removed, linked };
      }),

    deleteFreeProfile: async (profileId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !profileId) return false;

        const previousProfiles = get().freeProfiles;

        set((state) => ({
          freeProfiles: state.freeProfiles.filter((p) => p?.id !== profileId),
        }));

        const success = await deleteUserDocument(
          uid,
          COLLECTIONS.FREE_PROFILES,
          profileId,
        );
        if (!success) {
          set({ freeProfiles: previousProfiles });
        }
        return success;
      }),

    saveQuickLink: async (link) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !link) return false;

        const previousLinks = get().quickLinks;

        set((state) => {
          const idx = state.quickLinks.findIndex((l) => l?.id === link.id);
          if (idx >= 0) {
            const newLinks = [...state.quickLinks];
            newLinks[idx] = link;
            return { quickLinks: newLinks };
          }
          return { quickLinks: [link, ...state.quickLinks] };
        });

        const success = await saveUserDocument(
          uid,
          COLLECTIONS.QUICK_LINKS,
          link,
        );
        if (!success) {
          set({ quickLinks: previousLinks });
        }
        return success;
      }),

    deleteQuickLink: async (linkId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !linkId) return false;

        const previousLinks = get().quickLinks;

        set((state) => ({
          quickLinks: state.quickLinks.filter((l) => l?.id !== linkId),
        }));

        const success = await deleteUserDocument(
          uid,
          COLLECTIONS.QUICK_LINKS,
          linkId,
        );
        if (!success) {
          set({ quickLinks: previousLinks });
        }
        return success;
      }),

    // --- CRUD COMBOS / PAQUETES ---
    saveCombo: async (combo) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !combo) return false;

        const previousCombos = get().combos;

        set((state) => {
          const idx = state.combos.findIndex((c) => c?.id === combo.id);
          const nextList =
            idx >= 0
              ? state.combos.map((c, i) => (i === idx ? combo : c))
              : [combo, ...state.combos];
          nextList.sort((a, b) =>
            (a.name || "").localeCompare(b.name || "", "es", { sensitivity: "base" }),
          );
          return { combos: nextList };
        });

        const success = await saveUserDocument(uid, COLLECTIONS.COMBOS, combo);
        if (!success) {
          set({ combos: previousCombos });
        }
        return success;
      }),

    deleteCombo: async (comboId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !comboId) return false;

        const previousCombos = get().combos;

        set((state) => ({
          combos: state.combos.filter((c) => c?.id !== comboId),
        }));

        const success = await deleteUserDocument(
          uid,
          COLLECTIONS.COMBOS,
          comboId,
        );
        if (!success) {
          set({ combos: previousCombos });
        }
        return success;
      }),

    // --- CAJA HISTÓRICA / MOVIMIENTOS DE PAGO ---
    saveTransaction: async (tx) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !tx) return false;

        const previousTransactions = get().transactions;

        set((state) => {
          const idx = state.transactions.findIndex((t) => t?.id === tx.id);
          const nextList =
            idx >= 0
              ? state.transactions.map((t, i) => (i === idx ? tx : t))
              : [tx, ...state.transactions];
          nextList.sort((a, b) => {
            const dateCmp = (b.date || "").localeCompare(a.date || "");
            if (dateCmp !== 0) return dateCmp;
            return (b.createdAt || "").localeCompare(a.createdAt || "");
          });
          return { transactions: nextList };
        });

        const success = await saveUserDocument(
          uid,
          COLLECTIONS.TRANSACTIONS,
          tx,
        );
        if (!success) {
          set({ transactions: previousTransactions });
        }
        return success;
      }),

    deleteTransaction: async (txId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !txId) return false;

        const previousTransactions = get().transactions;

        set((state) => ({
          transactions: state.transactions.filter((t) => t?.id !== txId),
        }));

        const success = await deleteUserDocument(
          uid,
          COLLECTIONS.TRANSACTIONS,
          txId,
        );
        if (!success) {
          set({ transactions: previousTransactions });
        }
        return success;
      }),

    recordSubscriptionPayment: async (clientId, subId, payload) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !clientId || !subId) return false;

        const vaultKey = getVaultKey();
        const previousClients = get().clients;
        const targetClient = previousClients.find((c) => c?.id === clientId);
        if (!targetClient) return false;

        const targetSub = targetClient.subscriptions.find((s) => s.id === subId);
        if (!targetSub) return false;

        const price = Number(targetSub.price) || 0;
        const previouslyPaid =
          targetSub.paymentStatus === "paid"
            ? targetSub.amountPaid ?? price
            : targetSub.paymentStatus === "partial"
              ? Number(targetSub.amountPaid) || 0
              : 0;

        const addedAmount = Math.max(0, Number(payload.paymentAmount) || 0);
        const newTotalPaid = Number((previouslyPaid + addedAmount).toFixed(2));
        const paymentDate =
          payload.paymentDate || new Date().toISOString().split("T")[0];

        let nextStatus: PaymentStatus = "paid";
        if (!payload.forceMarkPaid) {
          if (price > 0) {
            if (newTotalPaid <= 0) nextStatus = "pending";
            else if (newTotalPaid + 0.009 < price) nextStatus = "partial";
            else nextStatus = "paid";
          } else {
            nextStatus = addedAmount > 0 ? "paid" : "pending";
          }
        }

        const updatedClient: Client = {
          ...targetClient,
          subscriptions: targetClient.subscriptions.map((s) =>
            s.id === subId
              ? {
                  ...s,
                  paymentStatus: nextStatus,
                  amountPaid:
                    nextStatus === "paid" && price > 0
                      ? Math.max(newTotalPaid, price)
                      : newTotalPaid,
                  paymentMethod: payload.paymentMethod,
                  lastPaidAt: paymentDate,
                }
              : s,
          ),
        };

        set((state) => ({
          clients: state.clients.map((c) =>
            c.id === clientId ? updatedClient : c,
          ),
        }));

        const encryptedClient = await encryptClient(updatedClient, vaultKey);
        const clientSaved = await saveUserDocument(
          uid,
          COLLECTIONS.CLIENTS,
          encryptedClient,
        );

        if (!clientSaved) {
          set({ clients: previousClients });
          return false;
        }

        if (payload.registerInCash !== false && addedAmount > 0) {
          const tx: CashTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: "income",
            category:
              previouslyPaid > 0 || targetSub.paymentStatus === "pending"
                ? "debt_collection"
                : "client_payment",
            amount: addedAmount,
            date: paymentDate,
            createdAt: new Date().toISOString(),
            paymentMethod: payload.paymentMethod,
            description: `${targetSub.serviceName} — ${targetClient.name}`,
            clientId: targetClient.id,
            clientName: targetClient.name,
            subscriptionId: targetSub.id,
            serviceName: targetSub.serviceName,
            ...(payload.notes?.trim() ? { notes: payload.notes.trim() } : {}),
          };

          const previousTransactions = get().transactions;
          set((state) => ({
            transactions: [tx, ...state.transactions].sort((a, b) =>
              (b.date || "").localeCompare(a.date || "") ||
              (b.createdAt || "").localeCompare(a.createdAt || ""),
            ),
          }));

          const txSaved = await saveUserDocument(
            uid,
            COLLECTIONS.TRANSACTIONS,
            tx,
          );
          if (!txSaved) {
            set({ transactions: previousTransactions });
          }
        }

        if (updatedClient.portalToken && updatedClient.portalEnabled) {
          void syncPortalForClient(uid, updatedClient);
        }

        return true;
      }),

    recordComboPayment: async (clientId, comboGroupId, payload) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !clientId || !comboGroupId) return false;

        const vaultKey = getVaultKey();
        const previousClients = get().clients;
        const targetClient = previousClients.find((c) => c?.id === clientId);
        if (!targetClient) return false;

        const memberSubs = targetClient.subscriptions.filter(
          (s) => s.comboGroupId === comboGroupId,
        );
        if (memberSubs.length === 0) return false;

        const addedAmount = Math.max(0, Number(payload.paymentAmount) || 0);
        const paymentDate =
          payload.paymentDate || new Date().toISOString().split("T")[0];

        const memberInfos = memberSubs.map((s) => getSubPaymentInfo(s));
        const pendingBalances = memberInfos.map((info) => info.pendingAmount);
        const totalPendingBefore = pendingBalances.reduce((a, b) => a + b, 0);

        const allocatedPayments = splitComboAmountPaid(
          addedAmount,
          totalPendingBefore > 0
            ? pendingBalances
            : memberInfos.map((i) => i.price),
        );

        const updatesById = new Map<string, ClientSubscription>();
        memberSubs.forEach((sub, idx) => {
          const info = memberInfos[idx];
          const addAmt = allocatedPayments[idx] || 0;
          const newTotalPaid = Number((info.amountPaid + addAmt).toFixed(2));

          let nextStatus: PaymentStatus = "paid";
          if (!payload.forceMarkPaid) {
            if (info.price > 0) {
              if (newTotalPaid <= 0) nextStatus = "pending";
              else if (newTotalPaid + 0.009 < info.price) nextStatus = "partial";
              else nextStatus = "paid";
            } else {
              nextStatus = newTotalPaid > 0 ? "paid" : "pending";
            }
          }

          updatesById.set(sub.id, {
            ...sub,
            paymentStatus: nextStatus,
            amountPaid:
              nextStatus === "paid" && info.price > 0
                ? Math.max(newTotalPaid, info.price)
                : newTotalPaid,
            paymentMethod: payload.paymentMethod,
            lastPaidAt: paymentDate,
          });
        });

        const updatedClient: Client = {
          ...targetClient,
          subscriptions: targetClient.subscriptions.map(
            (s) => updatesById.get(s.id) || s,
          ),
        };

        set((state) => ({
          clients: state.clients.map((c) =>
            c.id === clientId ? updatedClient : c,
          ),
        }));

        const encryptedClient = await encryptClient(updatedClient, vaultKey);
        const clientSaved = await saveUserDocument(
          uid,
          COLLECTIONS.CLIENTS,
          encryptedClient,
        );

        if (!clientSaved) {
          set({ clients: previousClients });
          return false;
        }

        const comboLabel =
          memberSubs.find((m) => m.comboName?.trim())?.comboName?.trim() ||
          `Combo (${memberSubs.length})`;

        if (payload.registerInCash !== false && addedAmount > 0) {
          const tx: CashTransaction = {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: "income",
            category:
              memberInfos.some((i) => i.amountPaid > 0) ||
              memberSubs.some((m) => m.paymentStatus === "pending")
                ? "debt_collection"
                : "client_payment",
            amount: addedAmount,
            date: paymentDate,
            createdAt: new Date().toISOString(),
            paymentMethod: payload.paymentMethod,
            description: `${comboLabel} — ${targetClient.name}`,
            clientId: targetClient.id,
            clientName: targetClient.name,
            subscriptionId: memberSubs[0].id,
            serviceName: memberSubs[0].serviceName,
            ...(payload.notes?.trim() ? { notes: payload.notes.trim() } : {}),
          };

          const previousTransactions = get().transactions;
          set((state) => ({
            transactions: [tx, ...state.transactions].sort(
              (a, b) =>
                (b.date || "").localeCompare(a.date || "") ||
                (b.createdAt || "").localeCompare(a.createdAt || ""),
            ),
          }));

          const txSaved = await saveUserDocument(
            uid,
            COLLECTIONS.TRANSACTIONS,
            tx,
          );
          if (!txSaved) {
            set({ transactions: previousTransactions });
          }
        }

        if (updatedClient.portalToken && updatedClient.portalEnabled) {
          void syncPortalForClient(uid, updatedClient);
        }

        return true;
      }),

    assignFreeProfileToClient: async (
      profile: FreeProfile,
      clientId: string,
      options?: {
        cutDate?: string;
        price?: number;
        profileName?: string;
        pin?: string;
      },
    ) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !profile || !clientId) return false;

        const vaultKey = getVaultKey();
        const linkedMeta = findLinkedSupplierAccount(profile, get().suppliers);
        const resolvedSupplierName =
          profile.supplierName || linkedMeta?.supplier.name || "";
        const encryptedPin = options?.pin?.trim()
          ? (await encryptField(options.pin.trim(), vaultKey)) || ""
          : "";

        const clientDocRef = doc(
          db,
          "users",
          uid,
          COLLECTIONS.CLIENTS,
          clientId,
        );
        const profileDocRef = doc(
          db,
          "users",
          uid,
          COLLECTIONS.FREE_PROFILES,
          profile.id,
        );

        try {
          const { updatedClient, updatedProfile } = await runTransaction(
            db,
            async (transaction) => {
              const clientSnap = await transaction.get(clientDocRef);
              const profileSnap = await transaction.get(profileDocRef);

              if (!clientSnap.exists()) {
                throw new Error("El cliente ya no existe.");
              }
              if (!profileSnap.exists()) {
                throw new Error(
                  "El perfil libre ya no está disponible (puede que otro usuario/pestaña ya lo haya asignado).",
                );
              }

              // Estos documentos están tal como se guardaron en Firestore
              // (potencialmente cifrados). El perfil libre se copia
              // "tal cual" (mismo ciphertext) hacia la nueva suscripción,
              // así que no hace falta descifrar/cifrar aquí: el password
              // ya cifrado del perfil se reutiliza directamente.
              const currentClient = clientSnap.data() as Client;
              const currentProfile = profileSnap.data() as FreeProfile;

              if (currentProfile.quantity < 1) {
                throw new Error(
                  "No quedan unidades disponibles de este perfil.",
                );
              }

              const newSubscription: ClientSubscription = {
                id: crypto.randomUUID(),
                clientId,
                clientName: currentClient.name,
                serviceName: currentProfile.serviceName,
                hireDate: new Date().toISOString().split("T")[0],
                cutDate: options?.cutDate?.trim() || "",
                email: currentProfile.email,
                password: currentProfile.password, // ya viene cifrado (o en claro si no hay vault)
                profileName: options?.profileName?.trim() || "",
                pin: encryptedPin,
                status: "active",
                supplierName: currentProfile.supplierName || resolvedSupplierName,
                notes: currentProfile.notes || "",
                price: typeof options?.price === "number" ? options.price : 0,
                isFromFreeProfile: true,
                freeProfileId: profile.id,
                freeProfileSnapshot: {
                  id: profile.id,
                  serviceName: currentProfile.serviceName,
                  email: currentProfile.email,
                  password: currentProfile.password,
                  browser: currentProfile.browser || "Google Chrome",
                  supplierName: currentProfile.supplierName || resolvedSupplierName,
                  notes: currentProfile.notes || "",
                },
              };

              const updatedClient: Client = {
                ...currentClient,
                id: clientId,
                subscriptions: [
                  ...(currentClient.subscriptions || []),
                  newSubscription,
                ],
              };

              let updatedProfile: FreeProfile | null = null;

              if (currentProfile.quantity > 1) {
                updatedProfile = {
                  ...currentProfile,
                  id: profile.id,
                  quantity: currentProfile.quantity - 1,
                };
                transaction.set(profileDocRef, updatedProfile, { merge: true });
              } else {
                transaction.delete(profileDocRef);
              }

              transaction.set(clientDocRef, updatedClient, { merge: true });

              return { updatedClient, updatedProfile };
            },
          );

          // Lo que viene de la transacción está cifrado (si aplica);
          // se descifra antes de guardarlo en el estado en memoria.
          const decryptedClient = await decryptClient(updatedClient, vaultKey);
          const decryptedProfile = updatedProfile
            ? await decryptFreeProfile(updatedProfile, vaultKey)
            : null;

          set((state) => ({
            clients: state.clients.map((c) =>
              c.id === clientId ? decryptedClient : c,
            ),
            freeProfiles: decryptedProfile
              ? state.freeProfiles.map((p) =>
                  p.id === profile.id ? decryptedProfile! : p,
                )
              : state.freeProfiles.filter((p) => p.id !== profile.id),
          }));

          if (decryptedClient.portalToken && decryptedClient.portalEnabled) {
            void syncPortalForClient(uid, decryptedClient);
          }

          return true;
        } catch (error) {
          console.error(
            "Error al asignar perfil (transacción revertida):",
            error,
          );
          return false;
        }
      }),

    enableClientPortal: async (clientId, options) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !clientId) return { ok: false };

        const targetClient = get().clients.find((c) => c?.id === clientId);
        if (!targetClient) return { ok: false };

        const previousClients = get().clients;
        const oldToken = targetClient.portalToken;
        const shouldRegenerate = Boolean(options?.regenerate) || !oldToken;
        const nextToken = shouldRegenerate
          ? generateShortPortalToken(14)
          : oldToken!;
        const nextShowPassword =
          options?.showPassword !== undefined
            ? options.showPassword
            : targetClient.portalShowPassword !== false;
        const nowIso = new Date().toISOString();

        const updatedClient: Client = {
          ...targetClient,
          portalToken: nextToken,
          portalEnabled: true,
          portalShowPassword: nextShowPassword,
          portalUpdatedAt: nowIso,
        };

        set((state) => ({
          clients: state.clients.map((c) =>
            c.id === clientId ? updatedClient : c,
          ),
        }));

        const vaultKey = getVaultKey();
        const clientToPersist = await encryptClient(updatedClient, vaultKey);
        const saved = await saveUserDocument(
          uid,
          COLLECTIONS.CLIENTS,
          clientToPersist,
        );

        if (!saved) {
          set({ clients: previousClients });
          return { ok: false };
        }

        if (shouldRegenerate && oldToken && oldToken !== nextToken) {
          void deleteClientPortalDocument(oldToken);
        }

        const syncRes = await syncPortalForClient(
          uid,
          updatedClient,
          options?.supportPhone,
        );

        return {
          ok: true,
          client: updatedClient,
          permissionDenied: Boolean(syncRes?.permissionDenied),
        };
      }),

    disableClientPortal: async (clientId) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid || !clientId) return false;

        const targetClient = get().clients.find((c) => c?.id === clientId);
        if (!targetClient) return false;

        const previousClients = get().clients;
        const oldToken = targetClient.portalToken;

        const updatedClient: Client = {
          ...targetClient,
          portalEnabled: false,
          portalUpdatedAt: new Date().toISOString(),
        };

        set((state) => ({
          clients: state.clients.map((c) =>
            c.id === clientId ? updatedClient : c,
          ),
        }));

        const vaultKey = getVaultKey();
        const clientToPersist = await encryptClient(updatedClient, vaultKey);
        const saved = await saveUserDocument(
          uid,
          COLLECTIONS.CLIENTS,
          clientToPersist,
        );

        if (!saved) {
          set({ clients: previousClients });
          return false;
        }

        if (oldToken) {
          await deleteClientPortalDocument(oldToken);
        }

        return true;
      }),

    // --- BACKUP ---
    // ⚠️ El export contiene contraseñas DESCIFRADAS (tal como están en
    // memoria). Si vas a permitir esta exportación, muestra una advertencia
    // explícita en la UI (UserProfile.tsx) antes de descargar el archivo.
    exportDataJSON: () => {
      const { clients, suppliers, freeProfiles, quickLinks, transactions, combos } =
        get();
      const backup = {
        clients,
        suppliers,
        freeProfiles,
        quickLinks,
        transactions,
        combos,
        exportedAt: new Date().toISOString(),
      };
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(backup, null, 2))}`;
      const link = document.createElement("a");
      link.href = jsonString;
      link.download = `backup_${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
    },

    importDataJSON: async (jsonStr) =>
      withSync(async () => {
        const uid = useAuthStore.getState().user?.uid;
        if (!uid) return false;

        const vaultKey = getVaultKey();

        try {
          const parsed = JSON.parse(jsonStr);

          // El JSON importado se asume en TEXTO PLANO (formato del backup),
          // así que se cifra antes de persistir si hay un vault activo.
          if (Array.isArray(parsed.clients)) {
            set({ clients: parsed.clients });
            for (const c of parsed.clients) {
              const encrypted = await encryptClient(c, vaultKey);
              await saveUserDocument(uid, COLLECTIONS.CLIENTS, encrypted);
            }
          }

          if (Array.isArray(parsed.suppliers)) {
            set({ suppliers: parsed.suppliers });
            for (const s of parsed.suppliers) {
              const encrypted = await encryptSupplier(s, vaultKey);
              await saveUserDocument(uid, COLLECTIONS.SUPPLIERS, encrypted);
            }
          }

          if (Array.isArray(parsed.freeProfiles)) {
            set({ freeProfiles: parsed.freeProfiles });
            for (const p of parsed.freeProfiles) {
              const encrypted = await encryptFreeProfile(p, vaultKey);
              await saveUserDocument(uid, COLLECTIONS.FREE_PROFILES, encrypted);
            }
          }

          if (Array.isArray(parsed.quickLinks)) {
            set({ quickLinks: parsed.quickLinks });
            for (const l of parsed.quickLinks)
              await saveUserDocument(uid, COLLECTIONS.QUICK_LINKS, l);
          }

          if (Array.isArray(parsed.transactions)) {
            set({ transactions: parsed.transactions });
            for (const tx of parsed.transactions)
              await saveUserDocument(uid, COLLECTIONS.TRANSACTIONS, tx);
          }

          if (Array.isArray(parsed.combos)) {
            set({ combos: parsed.combos });
            for (const combo of parsed.combos)
              await saveUserDocument(uid, COLLECTIONS.COMBOS, combo);
          }

          return true;
        } catch (e) {
          console.error("Invalid backup JSON", e);
          return false;
        }
      }),
  };
});
