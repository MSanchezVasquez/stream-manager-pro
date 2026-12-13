import React, { useState, useMemo, useEffect } from "react";
import { User } from "lucide-react";
import { useDataStore } from "../../store/dataStore";
import {
  getClientAccountHealth,
  getDaysRemaining,
} from "../../utils/platformHelpers";
import { Client, ClientSubscription } from "../../types";
import { ClientModal } from "./ClientModal";
import { WhatsAppModal } from "../WhatsAppModal";
import { ClientListHeader } from "./ClientListHeader";
import { ClientHealthFilterBar } from "./ClientHealthFilterBar";
import { ClientCard } from "./ClientCard";
import { ClientInlineEditor } from "./ClientInlineEditor";
import { DeleteClientModal } from "./DeleteClientModal";
import { RenewClientModal } from "./RenewClientModal";
import { RecordPaymentModal } from "../Finance/RecordPaymentModal";
import { DeliveryTicketModal } from "../common/DeliveryTicketModal";
import { ClientPortalModal } from "./ClientPortalModal";
import { ComboPackagesModal } from "./ComboPackagesModal";
import { getClientPortalUrl } from "../../utils/clientPortal";
import { getSubPaymentInfo } from "../../utils/financeHelpers";
import { getComboSummaryStats } from "../../utils/comboHelpers";
import { useTranslation } from "../../utils/translations";

function useColumnCount(): number {
  const [columnCount, setColumnCount] = useState<number>(() => {
    if (typeof window === "undefined") return 3;
    if (window.innerWidth < 768) return 1;
    if (window.innerWidth < 1280) return 2;
    return 3;
  });

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const count = width < 768 ? 1 : width < 1280 ? 2 : 3;
      setColumnCount((prev) => (prev !== count ? count : prev));
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return columnCount;
}

interface ClientListProps {
  statusFilter: "active" | "inactive";
  globalSearchQuery: string;
  onSwitchTab?: (tab: "clients_active" | "clients_inactive") => void;
}

const PLATFORM_FILTER_OPTIONS = [
  "Todos",
  "Combos",
  "Netflix",
  "Disney+",
  "HBO Max",
  "Youtube Premium",
  "Prime Video",
  "Paramount Plus",
  "Spotify Premium",
  "Crunchyroll",
  "DGO",
];

export const ClientList: React.FC<ClientListProps> = ({
  statusFilter,
  globalSearchQuery,
  onSwitchTab,
}) => {
  const { clients, freeProfiles, combos, deleteClient, saveClient } = useDataStore();
  const { t } = useTranslation();

  const [platformFilter, setPlatformFilter] = useState<string>("Todos");
  const [healthFilter, setHealthFilter] = useState<
    "all" | "healthy" | "warning" | "expired" | "debt"
  >("all");
  const [sortOrder, setSortOrder] = useState<"name-asc" | "name-desc">("name-asc");
  const [localSearch] = useState<string>("");
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>(
    {},
  );
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Inline editing state
  const [inlineEditingClientId, setInlineEditingClientId] = useState<
    string | null
  >(null);
  const [inlineClientData, setInlineClientData] = useState<Client | null>(null);

  // Modals / Drawer state
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);
  const [clientToRenew, setClientToRenew] = useState<{
    client: Client;
    targetSubId?: string;
    targetComboGroupId?: string;
  } | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{
    client: Client;
    subscription: ClientSubscription;
    comboSubs?: ClientSubscription[];
  } | null>(null);
  const [whatsAppSub, setWhatsAppSub] = useState<{
    clientName: string;
    sub: ClientSubscription;
    phone?: string;
    isRenewal?: boolean;
    allRenewedSubs?: ClientSubscription[];
    comboName?: string;
    comboTotalPrice?: number;
    portalUrl?: string;
  } | null>(null);
  const [ticketTarget, setTicketTarget] = useState<{
    client: Client;
    subs: ClientSubscription[];
    mode: "delivery" | "renewal";
  } | null>(null);
  const [portalTargetClient, setPortalTargetClient] = useState<Client | null>(
    null,
  );
  const [isCombosModalOpen, setIsCombosModalOpen] = useState(false);

  const effectiveSearch = (globalSearchQuery || localSearch).trim();

  // Search matches in the opposite status tab
  const matchingOtherStatus = useMemo(() => {
    if (!effectiveSearch) return [];
    const query = effectiveSearch.toLowerCase();
    const otherStatus = statusFilter === "active" ? "inactive" : "active";
    return clients.filter((client) => {
      if (client.status !== otherStatus) return false;
      const matchesName = client.name.toLowerCase().includes(query);
      const matchesPhone =
        client.phone && client.phone.toLowerCase().includes(query);
      const matchesSub = client.subscriptions.some(
        (sub) =>
          sub.serviceName.toLowerCase().includes(query) ||
          (sub.email && sub.email.toLowerCase().includes(query)) ||
          (sub.profileName && sub.profileName.toLowerCase().includes(query)),
      );
      return matchesName || matchesPhone || matchesSub;
    });
  }, [clients, effectiveSearch, statusFilter]);

  const matchesPlatformFilterOption = (sub: ClientSubscription) => {
    if (platformFilter === "Todos") return true;
    if (platformFilter === "Combos") return Boolean(sub.comboGroupId);
    const filterLower = platformFilter.toLowerCase();
    const subLower = sub.serviceName.toLowerCase();
    return filterLower === "prime video"
      ? subLower.includes("prime") || subLower.includes("amazon")
      : subLower.includes(filterLower);
  };

  // Filter helper: check if an individual subscription matches platform and health filters
  const isSubMatchingFilters = (sub: ClientSubscription) => {
    // 1. Platform / Combos filter
    if (!matchesPlatformFilterOption(sub)) return false;

    // 2. Health / debt filter
    if (healthFilter !== "all") {
      if (healthFilter === "debt") {
        return getSubPaymentInfo(sub).hasDebt;
      }
      const days = getDaysRemaining(sub.cutDate);
      const isExpired = sub.status === "expired" || days < 0;
      const isWarning =
        !isExpired && sub.status !== "inactive" && days >= 0 && days <= 5;
      const isHealthy = !isExpired && sub.status !== "inactive" && days > 5;

      if (healthFilter === "expired" && !isExpired) return false;
      if (healthFilter === "warning" && !isWarning) return false;
      if (healthFilter === "healthy" && !isHealthy) return false;
    }

    return true;
  };

  const hasActiveSubFilters =
    platformFilter !== "Todos" || healthFilter !== "all";

  // Health summary statistics for clients matching statusFilter and active platformFilter
  const clientsInStatus = clients.filter((c) => c.status === statusFilter);

  const healthStats = clientsInStatus.reduce(
    (acc, client) => {
      let subs = client.subscriptions;
      if (platformFilter !== "Todos") {
        subs = subs.filter(matchesPlatformFilterOption);
      }

      if (subs.length === 0) return acc;

      const hasExpired = subs.some((s) => {
        const d = getDaysRemaining(s.cutDate);
        return s.status === "expired" || d < 0;
      });
      const hasWarning = subs.some((s) => {
        const d = getDaysRemaining(s.cutDate);
        return (
          s.status !== "expired" && s.status !== "inactive" && d >= 0 && d <= 5
        );
      });
      const hasHealthy = subs.some((s) => {
        const d = getDaysRemaining(s.cutDate);
        return s.status !== "expired" && s.status !== "inactive" && d > 5;
      });
      const hasDebt = subs.some((s) => getSubPaymentInfo(s).hasDebt);

      if (hasExpired) acc.expired++;
      if (hasWarning) acc.warning++;
      if (hasHealthy) acc.healthy++;
      if (hasDebt) acc.debt++;
      return acc;
    },
    { healthy: 0, warning: 0, expired: 0, debt: 0 },
  );

  const totalInPlatformFilter =
    platformFilter === "Todos"
      ? clientsInStatus.length
      : clientsInStatus.filter((c) =>
          c.subscriptions.some(matchesPlatformFilterOption),
        ).length;

  // Filter clients by status (active / inactive), health status, and platform
  const filteredClients = clients.filter((client) => {
    if (client.status !== statusFilter) return false;

    // When platform or health filters are active, client must contain at least one subscription matching those filters
    if (hasActiveSubFilters) {
      const hasMatchingSub = client.subscriptions.some(isSubMatchingFilters);
      if (!hasMatchingSub) return false;
    }

    // Search query
    if (effectiveSearch) {
      const query = effectiveSearch.toLowerCase();
      const matchesName = client.name.toLowerCase().includes(query);
      const matchesPhone =
        client.phone && client.phone.toLowerCase().includes(query);
      const matchesSub = client.subscriptions.some(
        (sub) =>
          sub.serviceName.toLowerCase().includes(query) ||
          (sub.comboName && sub.comboName.toLowerCase().includes(query)) ||
          (sub.email && sub.email.toLowerCase().includes(query)) ||
          (sub.profileName && sub.profileName.toLowerCase().includes(query)),
      );
      if (!matchesName && !matchesPhone && !matchesSub) return false;
    }

    return true;
  });

  // Sort clients alphabetically by name (default A-Z)
  const sortedClients = useMemo(() => {
    return [...filteredClients].sort((a, b) => {
      const nameA = (a.name || "").trim();
      const nameB = (b.name || "").trim();
      const comp = nameA.localeCompare(nameB, "es", {
        sensitivity: "base",
        numeric: true,
      });
      return sortOrder === "name-desc" ? -comp : comp;
    });
  }, [filteredClients, sortOrder]);

  const columnCount = useColumnCount();

  // Distribute clients across columns in round-robin order so horizontal left-to-right order is preserved without vertical empty voids
  const columns = useMemo(() => {
    const cols: Client[][] = Array.from({ length: columnCount }, () => []);
    sortedClients.forEach((client, idx) => {
      cols[idx % columnCount].push(client);
    });
    return cols;
  }, [sortedClients, columnCount]);

  // Inline editing handlers
  const startInlineEdit = (client: Client) => {
    setInlineEditingClientId(client.id);
    setInlineClientData(JSON.parse(JSON.stringify(client)));
  };

  const cancelInlineEdit = () => {
    setInlineEditingClientId(null);
    setInlineClientData(null);
  };

  const handleSaveInline = async () => {
    if (!inlineClientData) return;
    if (!inlineClientData.name.trim()) {
      alert("El nombre del cliente no puede estar vacío");
      return;
    }
    const success = await saveClient(inlineClientData);
    if (!success) {
      alert(
        "No se pudo guardar el cliente. Verifica tu conexión e inténtalo de nuevo.",
      );
      return;
    }
    cancelInlineEdit();
  };

  const togglePasswordVisibility = (subId: string) => {
    setShowPasswords((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  const copyToClipboard = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDelete = (client: Client) => {
    setClientToDelete(client);
  };

  const confirmDeleteClient = async () => {
    if (!clientToDelete) return;
    const client = clientToDelete;

    setClientToDelete(null);

    const action =
      client.status === "active"
        ? saveClient({ ...client, status: "inactive" })
        : deleteClient(client.id);

    action.then((success) => {
      if (!success) {
        alert(
          "No se pudo completar la acción. Verifica tu conexión e inténtalo de nuevo.",
        );
      }
    });
  };

  const handleReactivateClient = async (client: Client) => {
    await saveClient({
      ...client,
      status: "active",
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <ClientListHeader
        statusFilter={statusFilter}
        clientCount={filteredClients.length}
        platformFilter={platformFilter}
        onSelectPlatform={setPlatformFilter}
        platformOptions={PLATFORM_FILTER_OPTIONS}
        sortOrder={sortOrder}
        onToggleSortOrder={() =>
          setSortOrder((prev) =>
            prev === "name-asc" ? "name-desc" : "name-asc",
          )
        }
        onOpenCombos={() => setIsCombosModalOpen(true)}
        comboCount={combos.length}
        onAddClient={() => {
          setEditingClient(null);
          setIsClientModalOpen(true);
        }}
      />

      {/* Account Health Quick-Filter Bar */}
      <ClientHealthFilterBar
        healthFilter={healthFilter}
        onSelectFilter={setHealthFilter}
        totalInPlatformFilter={totalInPlatformFilter}
        healthStats={healthStats}
      />

      {/* Clients Grid - Adaptable Fluid Masonry Layout */}
      {filteredClients.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#1F1F23] shadow-sm">
          <User className="w-12 h-12 text-[#94949E] mx-auto mb-3 opacity-50" />
          <h3 className="text-base font-bold text-slate-700 dark:text-[#E4E4E7] mb-1 font-space">
            {t("clients.noClientsTitle")}
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#94949E] max-w-sm mx-auto mb-3">
            {healthFilter !== "all"
              ? `${t("clients.noClientsTitle")} (${
                  healthFilter === "healthy"
                    ? t("clients.healthy")
                    : healthFilter === "warning"
                      ? t("clients.warning")
                      : healthFilter === "debt"
                        ? "Por cobrar"
                        : t("clients.expired")
                }).`
              : t("clients.noClientsDesc")}
          </p>
          {(healthFilter !== "all" || platformFilter !== "Todos") && (
            <button
              onClick={() => {
                setHealthFilter("all");
                setPlatformFilter("Todos");
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 transition-colors cursor-pointer"
            >
              {t("clients.showAll")}
            </button>
          )}
        </div>
      ) : (
        <div className="flex gap-6 items-start">
          {columns.map((colClients, colIdx) => (
            <div key={colIdx} className="flex-1 flex flex-col gap-6 min-w-0">
              {colClients.map((client) => {
                const visibleSubs =
                  client.subscriptions.filter(isSubMatchingFilters);
                const health = hasActiveSubFilters
                  ? getClientAccountHealth({
                      ...client,
                      subscriptions: visibleSubs,
                    })
                  : getClientAccountHealth(client);
                const isInlineEditing =
                  inlineEditingClientId === client.id && inlineClientData;

                if (isInlineEditing) {
                  return (
                    <ClientInlineEditor
                      key={client.id}
                      client={client}
                      inlineClientData={inlineClientData}
                      setInlineClientData={setInlineClientData}
                      health={health}
                      onSave={handleSaveInline}
                      onCancel={cancelInlineEdit}
                      onOpenDrawer={() => {
                        cancelInlineEdit();
                        setEditingClient(client);
                        setIsClientModalOpen(true);
                      }}
                    />
                  );
                }

                return (
                  <ClientCard
                    key={client.id}
                    client={client}
                    visibleSubs={visibleSubs}
                    health={health}
                    hasActiveSubFilters={hasActiveSubFilters}
                    freeProfiles={freeProfiles}
                    showPasswords={showPasswords}
                    copiedField={copiedField}
                    onTogglePassword={togglePasswordVisibility}
                    onCopy={copyToClipboard}
                    onStartInlineEdit={startInlineEdit}
                    onOpenDrawer={(c) => {
                      setEditingClient(c);
                      setIsClientModalOpen(true);
                    }}
                    onDelete={handleDelete}
                    onReactivate={handleReactivateClient}
                    onNotifyWhatsApp={(sub) =>
                      setWhatsAppSub({
                        clientName: client.name,
                        sub,
                        phone: client.phone,
                        portalUrl:
                          client.portalEnabled && client.portalToken
                            ? getClientPortalUrl(client.portalToken)
                            : undefined,
                      })
                    }
                    onRenew={(c, sub) =>
                      setClientToRenew({
                        client: c,
                        targetSubId: sub?.id,
                      })
                    }
                    onRecordPayment={(c, sub) =>
                      setPaymentTarget({
                        client: c,
                        subscription: sub,
                      })
                    }
                    onShowTicket={(c, sub) =>
                      setTicketTarget({
                        client: c,
                        subs: [sub],
                        mode: "delivery",
                      })
                    }
                    onRenewCombo={(c, comboGroupId) =>
                      setClientToRenew({
                        client: c,
                        targetComboGroupId: comboGroupId,
                      })
                    }
                    onRecordComboPayment={(c, comboSubs) =>
                      setPaymentTarget({
                        client: c,
                        subscription: comboSubs[0],
                        comboSubs,
                      })
                    }
                    onShowComboTicket={(c, comboSubs) =>
                      setTicketTarget({
                        client: c,
                        subs: comboSubs,
                        mode: "delivery",
                      })
                    }
                    onNotifyComboWhatsApp={(c, comboSubs) => {
                      const comboStats = getComboSummaryStats(comboSubs);
                      const comboName =
                        comboSubs.find((m) => m.comboName?.trim())?.comboName?.trim() ||
                        `Combo (${comboSubs.length})`;
                      setWhatsAppSub({
                        clientName: c.name,
                        sub: comboSubs[0],
                        phone: c.phone,
                        allRenewedSubs: comboSubs,
                        comboName,
                        comboTotalPrice: comboStats.totalPrice,
                        portalUrl:
                          c.portalEnabled && c.portalToken
                            ? getClientPortalUrl(c.portalToken)
                            : undefined,
                      });
                    }}
                    onOpenPortal={(c) => setPortalTargetClient(c)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Renew Client Modal */}
      {clientToRenew && (
        <RenewClientModal
          isOpen={!!clientToRenew}
          onClose={() => setClientToRenew(null)}
          client={clientToRenew.client}
          targetSubscriptionId={clientToRenew.targetSubId}
          targetComboGroupId={clientToRenew.targetComboGroupId}
          onNotifyWhatsApp={(sub, name, phone, allRenewedSubs) => {
            const matched = clientToRenew.client;
            setWhatsAppSub({
              clientName: name,
              sub,
              phone,
              isRenewal: true,
              allRenewedSubs,
              portalUrl:
                matched.portalEnabled && matched.portalToken
                  ? getClientPortalUrl(matched.portalToken)
                  : undefined,
            });
          }}
          onShowTicket={(updatedClient, renewedSubs) => {
            setTicketTarget({
              client: updatedClient,
              subs: renewedSubs,
              mode: "renewal",
            });
          }}
        />
      )}

      {/* Add / Edit Client Modal */}
      {isClientModalOpen && (
        <ClientModal
          isOpen={isClientModalOpen}
          onClose={() => setIsClientModalOpen(false)}
          initialClient={editingClient}
          onSavedShowTicket={(savedClient) => {
            setTicketTarget({
              client: savedClient,
              subs: savedClient.subscriptions,
              mode: "delivery",
            });
          }}
          onOpenPortal={(c) => setPortalTargetClient(c)}
        />
      )}

      {/* WhatsApp Modal */}
      {whatsAppSub && (
        <WhatsAppModal
          isOpen={!!whatsAppSub}
          onClose={() => setWhatsAppSub(null)}
          clientName={whatsAppSub.clientName}
          serviceName={whatsAppSub.comboName || whatsAppSub.sub.serviceName}
          cutDate={whatsAppSub.sub.cutDate}
          email={whatsAppSub.sub.email}
          password={whatsAppSub.sub.password}
          profileName={whatsAppSub.sub.profileName}
          pin={whatsAppSub.sub.pin}
          phone={whatsAppSub.phone}
          price={whatsAppSub.comboTotalPrice ?? whatsAppSub.sub.price}
          isRenewal={whatsAppSub.isRenewal}
          renewedSubs={whatsAppSub.allRenewedSubs}
          portalUrl={whatsAppSub.portalUrl}
        />
      )}

      {/* Delete Confirmation Modal */}
      <DeleteClientModal
        client={clientToDelete}
        isOpen={!!clientToDelete}
        onClose={() => setClientToDelete(null)}
        onConfirmDelete={confirmDeleteClient}
        isDeleting={false}
        freeProfiles={freeProfiles}
      />

      {/* Quick Payment Collection Modal */}
      {paymentTarget && (
        <RecordPaymentModal
          isOpen={!!paymentTarget}
          onClose={() => setPaymentTarget(null)}
          client={paymentTarget.client}
          subscription={paymentTarget.subscription}
          comboSubs={paymentTarget.comboSubs}
        />
      )}

      {/* Delivery / Renewal Ticket Modal */}
      {ticketTarget && (
        <DeliveryTicketModal
          isOpen={!!ticketTarget}
          onClose={() => setTicketTarget(null)}
          client={ticketTarget.client}
          subscriptions={ticketTarget.subs}
          mode={ticketTarget.mode}
        />
      )}

      {/* Public Client Portal Link Modal */}
      {portalTargetClient && (
        <ClientPortalModal
          isOpen={!!portalTargetClient}
          onClose={() => setPortalTargetClient(null)}
          client={portalTargetClient}
        />
      )}

      {/* Multi-Platform Combos & Packages Catalog */}
      <ComboPackagesModal
        isOpen={isCombosModalOpen}
        onClose={() => setIsCombosModalOpen(false)}
      />
    </div>
  );
};
