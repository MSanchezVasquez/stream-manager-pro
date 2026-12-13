export type StreamingPlatform =
  | "Prime Video"
  | "Apple TV"
  | "Crunchyroll Fan"
  | "DGO"
  | "Disney+ Estándar"
  | "Disney+ Premium"
  | "Flujo TV"
  | "HBO Max Estándar"
  | "HBO Max Platino"
  | "Movistar TV"
  | "Netflix Premium"
  | "Netflix Perfil Privado"
  | "Paramount Plus"
  | "Spotify Premium"
  | "Telelatino"
  | "Vix Premium"
  | "Youtube Premium"
  | "Otro";

export type SubscriptionStatus = "active" | "expired" | "warning" | "inactive";

export type PaymentStatus = "paid" | "pending" | "partial";

export type PaymentMethod =
  | "yape"
  | "plin"
  | "transfer"
  | "cash"
  | "card"
  | "other";

export interface ClientSubscription {
  id: string;
  clientId: string;
  clientName: string;
  serviceName: StreamingPlatform;
  hireDate: string; // YYYY-MM-DD or DD/MM/YY
  cutDate: string; // YYYY-MM-DD or DD/MM/YY
  periodUnit?: "days" | "months" | "years"; // Type of subscription duration: days, months, or years
  periodValue?: number; // Numeric quantity of days, months, or years
  periodDays?: number; // Subscription duration in total days (computed)
  email?: string;
  password?: string;
  profileName?: string;
  pin?: string;
  status: SubscriptionStatus;
  supplierName?: string;
  notes?: string;
  price?: number;
  paymentStatus?: PaymentStatus; // Defaults to 'paid' if omitted (legacy data)
  amountPaid?: number; // Paid amount in the current billing cycle
  paymentMethod?: PaymentMethod;
  lastPaidAt?: string; // YYYY-MM-DD
  lastNotifiedAt?: string; // YYYY-MM-DD — Última fecha en que se envió aviso por WhatsApp
  isFromFreeProfile?: boolean;
  freeProfileId?: string;
  freeProfileSnapshot?: {
    id?: string;
    serviceName: StreamingPlatform;
    email: string;
    password?: string;
    browser?: string;
    supplierName?: string;
    notes?: string;
  };
  comboId?: string; // Optional reference to ComboPackage template
  comboGroupId?: string; // Shared ID grouping member subscriptions of a client's combo
  comboName?: string; // Display name of the combo/package
  comboTotalPrice?: number; // Unified package price agreed with the client
  comboRegularPrice?: number; // Optional regular sum before package discount
}

export interface ComboPackage {
  id: string;
  name: string;
  services: StreamingPlatform[];
  price: number;
  regularPrice?: number;
  periodUnit: "days" | "months" | "years";
  periodValue: number;
  notes?: string;
  createdAt?: string;
}

export interface Client {
  id: string;
  name: string;
  status: "active" | "inactive";
  phone?: string;
  notes?: string;
  createdAt: string;
  subscriptions: ClientSubscription[];
  portalToken?: string;
  portalEnabled?: boolean;
  portalShowPassword?: boolean;
  portalUpdatedAt?: string;
}

export interface PublicClientPortalSub {
  id: string;
  serviceName: StreamingPlatform;
  hireDate: string;
  cutDate: string;
  periodUnit?: "days" | "months" | "years";
  periodValue?: number;
  periodDays?: number;
  email?: string;
  password?: string;
  profileName?: string;
  pin?: string;
  status: SubscriptionStatus;
  price?: number;
  paymentStatus?: PaymentStatus;
  amountPaid?: number;
  paymentMethod?: PaymentMethod;
  comboGroupId?: string;
  comboName?: string;
  comboTotalPrice?: number;
}

export interface PublicClientPortalData {
  token: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  clientStatus: "active" | "inactive";
  businessName: string;
  supportPhone?: string;
  enabled: boolean;
  showPassword: boolean;
  updatedAt: string;
  subscriptions: PublicClientPortalSub[];
}

export interface SupplierAccount {
  id: string;
  supplierId: string;
  supplierName: string;
  serviceName: StreamingPlatform;
  email: string;
  password: string;
  expirationDate: string;
  browser?: string;
  webmailUrl?: string;
  notes?: string;
  status: "active" | "expired" | "revision";
  cost?: number;
  periodValue?: number;
  periodUnit?: "days" | "months" | "years";
  lastRenewedAt?: string;
  maxProfiles?: number;
  passwordRotatedAt?: string;
  rotatedOutSubIds?: string[];
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  contactInfo?: string;
  notes?: string;
  accounts: SupplierAccount[];
}

export interface FreeProfile {
  id: string;
  serviceName: StreamingPlatform;
  quantity: number;
  email: string;
  password: string;
  browser?: string;
  notes?: string;
  supplierId?: string;
  supplierName?: string;
  supplierAccountId?: string;
  expirationDate?: string;
}

export interface QuickLink {
  id: string;
  title: string;
  url: string;
  category?: string;
}

export type CashTransactionType = "income" | "expense";

export type CashTransactionCategory =
  | "client_payment"
  | "client_renewal"
  | "debt_collection"
  | "supplier_payment"
  | "manual";

export interface CashTransaction {
  id: string;
  type: CashTransactionType;
  category: CashTransactionCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO string
  paymentMethod: PaymentMethod;
  description: string;
  clientId?: string;
  clientName?: string;
  subscriptionId?: string;
  supplierId?: string;
  supplierName?: string;
  supplierAccountId?: string;
  serviceName?: StreamingPlatform;
  notes?: string;
}

export interface SystemStats {
  totalActiveClients: number;
  totalInactiveClients: number;
  totalActiveSubscriptions: number;
  expiringIn7Days: number;
  totalSuppliers: number;
  totalFreeProfiles: number;
}
