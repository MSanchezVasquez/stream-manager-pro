import {
  CashTransaction,
  Client,
  ClientSubscription,
  FreeProfile,
  PaymentMethod,
  PaymentStatus,
  Supplier,
} from '../types';
import {
  addPeriodToDateString,
  formatDateToString,
  getDaysDifference,
  getDaysRemaining,
  getPlatformDisplayName,
} from './platformHelpers';
import {
  getCurrentMonthKey,
  getMonthCashSummary,
  getSubPaymentInfo,
  getTodayISODate,
  getTotalReceivables,
} from './financeHelpers';

export interface AssistantAction {
  type:
    | 'NAVIGATE'
    | 'SEARCH'
    | 'OPEN_MODAL'
    | 'CLEAR_SEARCH'
    | 'RENEW_SUBSCRIPTION'
    | 'WHATSAPP_REMINDER'
    | 'RECORD_PAYMENT'
    | 'OPEN_TICKET'
    | 'QUERY_EMAIL';
  tab?: string;
  query?: string;
  modal?: string;
  clientName?: string;
  clientId?: string;
  platform?: string;
  subId?: string;
  periodValue?: number;
  periodUnit?: 'days' | 'months' | 'years';
  paymentMethod?: PaymentMethod;
  markUnpaid?: boolean;
  templateType?: 'reminder' | 'expired' | 'renewal' | 'welcome';
  mode?: 'delivery' | 'renewal';
  email?: string;
}

export interface AssistantSuggestionChip {
  label: string;
  prompt: string;
}

export interface AssistantDataContext {
  activeTab: string;
  clients: Client[];
  suppliers: Supplier[];
  freeProfiles: FreeProfile[];
  transactions?: CashTransaction[];
}

export interface AssistantResult {
  reply: string;
  action?: AssistantAction;
  suggestions?: AssistantSuggestionChip[];
}

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Convierte dictado por voz de correos electrónicos ("carlos arroba gmail punto com")
 * a formato normalizado ("carlos@gmail.com").
 */
export function normalizeSpokenEmail(raw: string): string {
  return normalizeText(raw)
    .replace(/\s+arroba\s+/g, '@')
    .replace(/\s*@\s*/g, '@')
    .replace(/\s+punto\s+/g, '.')
    .replace(/\s*\.\s*/g, '.');
}

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  quince: 15,
  veinte: 20,
  treinta: 30,
};

const PLATFORM_SYNONYMS: Array<{ keyword: string; matchers: string[]; label: string }> = [
  { keyword: 'netflix privado', matchers: ['netflix perfil privado', 'perfil privado'], label: 'Netflix Perfil Privado' },
  { keyword: 'netflix', matchers: ['netflix'], label: 'Netflix' },
  { keyword: 'disney premium', matchers: ['disney+ premium', 'disney plus premium', 'disney premium'], label: 'Disney+ Premium' },
  { keyword: 'disney estandar', matchers: ['disney+ estandar', 'disney estandar'], label: 'Disney+ Estándar' },
  { keyword: 'disney', matchers: ['disney'], label: 'Disney+' },
  { keyword: 'hbo platino', matchers: ['hbo max platino', 'max platino'], label: 'HBO Max Platino' },
  { keyword: 'hbo', matchers: ['hbo', 'max'], label: 'HBO Max' },
  { keyword: 'prime', matchers: ['prime', 'amazon'], label: 'Prime Video' },
  { keyword: 'youtube', matchers: ['youtube', 'yt'], label: 'Youtube Premium' },
  { keyword: 'spotify', matchers: ['spotify'], label: 'Spotify Premium' },
  { keyword: 'crunchyroll', matchers: ['crunchy'], label: 'Crunchyroll Fan' },
  { keyword: 'paramount', matchers: ['paramount'], label: 'Paramount Plus' },
  { keyword: 'apple', matchers: ['apple'], label: 'Apple TV' },
  { keyword: 'dgo', matchers: ['dgo', 'directv'], label: 'DGO' },
  { keyword: 'vix', matchers: ['vix'], label: 'Vix Premium' },
  { keyword: 'flujo', matchers: ['flujo'], label: 'Flujo TV' },
  { keyword: 'movistar', matchers: ['movistar'], label: 'Movistar TV' },
  { keyword: 'telelatino', matchers: ['telelatino'], label: 'Telelatino' },
];

export function extractPlatformHint(normalizedPrompt: string): string | undefined {
  for (const entry of PLATFORM_SYNONYMS) {
    for (const m of entry.matchers) {
      const re = new RegExp(`\\b${m.replace('+', '\\+')}\\b`, 'i');
      if (re.test(normalizedPrompt)) {
        return entry.label;
      }
    }
  }
  return undefined;
}

export function extractDuration(
  normalizedPrompt: string,
): { periodValue?: number; periodUnit?: 'days' | 'months' | 'years' } {
  if (normalizedPrompt.includes('medio mes')) {
    return { periodValue: 15, periodUnit: 'days' };
  }

  const numRegex =
    /(?:por|x|para|de)?\s*(\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta)\s*(dia|dias|mes|meses|ano|anos)\b/i;
  const match = normalizedPrompt.match(numRegex);
  if (match) {
    const rawNum = match[1].toLowerCase();
    const val = /^\d+$/.test(rawNum) ? parseInt(rawNum, 10) : NUMBER_WORDS[rawNum] || 1;
    const unitRaw = match[2].toLowerCase();
    const unit: 'days' | 'months' | 'years' = unitRaw.startsWith('dia')
      ? 'days'
      : unitRaw.startsWith('ano')
        ? 'years'
        : 'months';
    return { periodValue: Math.max(1, val), periodUnit: unit };
  }

  return {};
}

export function extractPaymentMethodHint(
  normalizedPrompt: string,
): { paymentMethod?: PaymentMethod; markUnpaid?: boolean } {
  const markUnpaid =
    normalizedPrompt.includes('por cobrar') ||
    normalizedPrompt.includes('fiado') ||
    normalizedPrompt.includes('sin pagar') ||
    normalizedPrompt.includes('pendiente');

  let paymentMethod: PaymentMethod | undefined;
  if (normalizedPrompt.includes('yape')) paymentMethod = 'yape';
  else if (normalizedPrompt.includes('plin')) paymentMethod = 'plin';
  else if (
    normalizedPrompt.includes('transfer') ||
    normalizedPrompt.includes('bcp') ||
    normalizedPrompt.includes('bbva') ||
    normalizedPrompt.includes('interbank')
  ) {
    paymentMethod = 'transfer';
  } else if (normalizedPrompt.includes('efectivo') || normalizedPrompt.includes('cash')) {
    paymentMethod = 'cash';
  } else if (normalizedPrompt.includes('tarjeta')) {
    paymentMethod = 'card';
  }

  return { paymentMethod, markUnpaid };
}

export function findMatchingClients(clients: Client[], clientQuery: string): Client[] {
  const q = normalizeText(clientQuery);
  if (!q) return [];

  const qTokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const scored: Array<{ client: Client; score: number }> = [];

  for (const client of clients) {
    const nameNorm = normalizeText(client.name || '');
    if (!nameNorm) continue;

    let score = 0;
    if (nameNorm === q) score = 100;
    else if (nameNorm.startsWith(q)) score = 80;
    else if (nameNorm.includes(q)) score = 60;
    else if (qTokens.length > 0) {
      const matchedTokens = qTokens.filter((tk) => nameNorm.includes(tk));
      if (matchedTokens.length === qTokens.length) score = 50;
      else if (matchedTokens.length > 0) score = 25 * matchedTokens.length;
    }

    if (score > 0) {
      if (client.status === 'active') score += 10;
      scored.push({ client, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return [];
  const topScore = scored[0].score;
  // Si hay un match exacto (110 o 100), devolver solo exactos/top
  if (topScore >= 90) {
    return scored.filter((s) => s.score >= 90).map((s) => s.client);
  }
  return scored.map((s) => s.client);
}

export function findClientMentionedInText(clients: Client[], normalizedPrompt: string): Client[] {
  // Ordenar por nombre más largo primero para evitar coincidencias parciales falsas
  const sorted = [...clients].sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0));
  const exactHits: Client[] = [];

  for (const client of sorted) {
    const nameNorm = normalizeText(client.name || '');
    if (nameNorm.length < 3) continue;
    if (normalizedPrompt.includes(nameNorm)) {
      exactHits.push(client);
    }
  }
  if (exactHits.length > 0) return exactHits;

  // Buscar coincidencia por primer nombre o palabra significativa (>= 3 caracteres)
  const stopWords = new Set([
    'para',
    'por',
    'con',
    'del',
    'las',
    'los',
    'una',
    'uno',
    'mes',
    'meses',
    'dia',
    'dias',
    'ano',
    'anos',
    'renueva',
    'renovar',
    'envia',
    'enviar',
    'enviale',
    'manda',
    'mandale',
    'avisa',
    'avisale',
    'aviso',
    'recordatorio',
    'vencimiento',
    'whatsapp',
    'cobra',
    'cobrar',
    'registra',
    'registrar',
    'pago',
    'pagado',
    'marca',
    'marcar',
    'deuda',
    'ticket',
    'comprobante',
    'entrega',
    'cliente',
    'cuenta',
    'servicio',
    'yape',
    'plin',
    'efectivo',
    'transferencia',
    'netflix',
    'disney',
    'disney+',
    'prime',
    'amazon',
    'hbo',
    'max',
    'youtube',
    'spotify',
    'crunchyroll',
    'paramount',
    'apple',
    'vix',
    'dgo',
  ]);

  const promptWords = normalizedPrompt
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const partialHits: Client[] = [];
  for (const word of promptWords) {
    for (const client of sorted) {
      const nameWords = normalizeText(client.name || '').split(/\s+/);
      if (nameWords.some((nw) => nw === word || nw.startsWith(word))) {
        if (!partialHits.some((c) => c.id === client.id)) {
          partialHits.push(client);
        }
      }
    }
  }

  return partialHits;
}

export function findMatchingSubscriptions(
  client: Client,
  platformQuery?: string,
): ClientSubscription[] {
  const subs = client.subscriptions || [];
  if (!platformQuery || !platformQuery.trim()) return subs;
  const pNorm = normalizeText(platformQuery);

  return subs.filter((s) => {
    const sNorm = normalizeText(getPlatformDisplayName(s.serviceName) + ' ' + s.serviceName);
    if (pNorm.includes('prime') || pNorm.includes('amazon')) {
      return sNorm.includes('prime') || sNorm.includes('amazon');
    }
    if (pNorm.includes('hbo') || pNorm === 'max') {
      return sNorm.includes('hbo') || sNorm.includes('max');
    }
    if (pNorm.includes('disney')) {
      return sNorm.includes('disney');
    }
    if (pNorm.includes('netflix')) {
      return sNorm.includes('netflix');
    }
    return sNorm.includes(pNorm);
  });
}

export function resolveEmailUsageSummary(
  emailRaw: string,
  ctx: AssistantDataContext,
): AssistantResult {
  const cleaned = normalizeSpokenEmail(emailRaw)
    .replace(/^(?:el|la|de|correo|cuenta)\s+/i, '')
    .replace(/[?!.,;:"']+$/g, '')
    .trim();

  if (!cleaned || cleaned.length < 3) {
    return {
      reply: 'Indícame el correo electrónico (o parte del correo) para revisar quiénes lo están usando.',
    };
  }

  const matchedUsers: Array<{
    clientName: string;
    clientStatus: string;
    platform: string;
    email: string;
    profileName?: string;
    pin?: string;
    cutDate?: string;
  }> = [];

  for (const client of ctx.clients) {
    for (const sub of client.subscriptions || []) {
      const subEmail = normalizeText(sub.email || '');
      if (subEmail && subEmail.includes(cleaned)) {
        matchedUsers.push({
          clientName: client.name,
          clientStatus: client.status === 'active' ? 'Activo' : 'Inactivo',
          platform: getPlatformDisplayName(sub.serviceName),
          email: sub.email || '',
          profileName: sub.profileName,
          pin: sub.pin,
          cutDate: sub.cutDate,
        });
      }
    }
  }

  const matchedSuppliers: Array<{
    supplierName: string;
    platform: string;
    email: string;
    expirationDate: string;
    maxProfiles?: number;
  }> = [];

  for (const sup of ctx.suppliers) {
    for (const acc of sup.accounts || []) {
      const accEmail = normalizeText(acc.email || '');
      if (accEmail && accEmail.includes(cleaned)) {
        matchedSuppliers.push({
          supplierName: sup.name,
          platform: getPlatformDisplayName(acc.serviceName),
          email: acc.email,
          expirationDate: acc.expirationDate,
          maxProfiles: acc.maxProfiles,
        });
      }
    }
  }

  const matchedFree = ctx.freeProfiles.filter((fp) =>
    normalizeText(fp.email || '').includes(cleaned),
  );
  const freeSlots = matchedFree.reduce((sum, fp) => sum + (Number(fp.quantity) || 0), 0);

  if (
    matchedUsers.length === 0 &&
    matchedSuppliers.length === 0 &&
    matchedFree.length === 0
  ) {
    return {
      reply: `No encontré clientes, proveedores ni perfiles libres asociados al correo "${cleaned}".`,
    };
  }

  const lines: string[] = [];
  if (matchedSuppliers.length > 0) {
    const supText = matchedSuppliers
      .map(
        (s) =>
          `${s.platform} de ${s.supplierName} (${s.email}, vence ${s.expirationDate}${
            s.maxProfiles ? `, cap. ${s.maxProfiles}` : ''
          })`,
      )
      .join('; ');
    lines.push(`🏢 Cuenta proveedor: ${supText}`);
  }

  if (matchedUsers.length > 0) {
    const activeMatched = matchedUsers.filter((u) => u.clientStatus === 'Activo');
    const inactiveMatched = matchedUsers.filter((u) => u.clientStatus !== 'Activo');
    lines.push(
      `👥 Clientes usando este correo (${activeMatched.length} activos${
        inactiveMatched.length > 0 ? `, ${inactiveMatched.length} inactivos` : ''
      }):`,
    );
    matchedUsers.slice(0, 8).forEach((u) => {
      const details = [
        u.platform,
        u.profileName ? `Perfil: ${u.profileName}` : null,
        u.pin ? `PIN: ${u.pin}` : null,
        u.cutDate ? `Corte: ${u.cutDate}` : null,
        u.clientStatus === 'Inactivo' ? '[Inactivo]' : null,
      ]
        .filter(Boolean)
        .join(' · ');
      lines.push(`• ${u.clientName}: ${details}`);
    });
  } else {
    lines.push('👥 Ningún cliente tiene asignado actualmente este correo.');
  }

  if (freeSlots > 0) {
    lines.push(`✨ Perfiles libres disponibles en inventario: ${freeSlots}`);
  }

  return {
    reply: lines.join('\n'),
    action: matchedUsers.length > 0 ? { type: 'SEARCH', query: cleaned } : undefined,
    suggestions: [
      { label: `🔍 Filtrar por "${cleaned}"`, prompt: `Buscar ${cleaned}` },
    ],
  };
}

export function buildAssistantServerContext(ctx: AssistantDataContext) {
  const activeClients = ctx.clients.filter((c) => c.status === 'active');
  const inactiveClients = ctx.clients.filter((c) => c.status !== 'active');

  let activeSubsCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let monthlyRevenue = 0;

  for (const client of activeClients) {
    for (const sub of client.subscriptions || []) {
      activeSubsCount += 1;
      if (typeof sub.price === 'number' && !Number.isNaN(sub.price)) {
        monthlyRevenue += sub.price;
      }
      if (sub.cutDate) {
        const days = getDaysRemaining(sub.cutDate);
        if (days <= 0) {
          expiredCount += 1;
        } else if (days <= 5) {
          expiringSoonCount += 1;
        }
      }
    }
  }

  const totalFreeSlots = ctx.freeProfiles.reduce(
    (sum, fp) => sum + (Number(fp.quantity) || 0),
    0,
  );

  const realCash = getMonthCashSummary(
    ctx.transactions || [],
    getCurrentMonthKey(),
  );
  const receivables = getTotalReceivables(ctx.clients);

  // Directorio compacto y sanitizado (sin contraseñas) para que Gemini resuelva consultas y acciones con exactitud
  const clientsDirectory = ctx.clients.slice(0, 120).map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    subs: (c.subscriptions || []).map((s) => {
      const pay = getSubPaymentInfo(s);
      return {
        id: s.id,
        service: getPlatformDisplayName(s.serviceName),
        email: s.email || '',
        profile: s.profileName || '',
        cutDate: s.cutDate,
        daysRemaining: s.cutDate ? getDaysRemaining(s.cutDate) : null,
        price: pay.price,
        pendingAmount: pay.pendingAmount,
      };
    }),
  }));

  const suppliersDirectory = ctx.suppliers.slice(0, 50).map((sup) => ({
    name: sup.name,
    accounts: (sup.accounts || []).map((acc) => ({
      service: getPlatformDisplayName(acc.serviceName),
      email: acc.email,
      expirationDate: acc.expirationDate,
      maxProfiles: acc.maxProfiles,
    })),
  }));

  return {
    activeTab: ctx.activeTab,
    totalActiveClients: activeClients.length,
    totalInactiveClients: inactiveClients.length,
    totalActiveSubscriptions: activeSubsCount,
    expiringSoonCount,
    expiredCount,
    totalSuppliers: ctx.suppliers.length,
    suppliers: ctx.suppliers.map((s) => s.name),
    totalFreeProfiles: ctx.freeProfiles.length,
    totalFreeSlots,
    monthlyRevenue: Number(monthlyRevenue.toFixed(2)),
    realIncomeThisMonth: realCash.income,
    realExpenseThisMonth: realCash.expense,
    realNetThisMonth: realCash.net,
    pendingDebtTotal: receivables.totalDebt,
    pendingDebtCount: receivables.debtorSubscriptionsCount,
    clientsDirectory,
    suppliersDirectory,
  };
}

/**
 * Ejecuta una renovación real en el cliente indicado y retorna datos para UI + Deshacer.
 */
export function buildRenewedClientSnapshot(params: {
  client: Client;
  sub: ClientSubscription;
  periodValue?: number;
  periodUnit?: 'days' | 'months' | 'years';
  paymentMethod?: PaymentMethod;
  markUnpaid?: boolean;
}): {
  updatedClient: Client;
  updatedSub: ClientSubscription;
  collectedAmount: number;
  transactionToCreate?: CashTransaction;
} {
  const { client, sub } = params;
  const todayFormatted = formatDateToString(new Date());
  const todayISO = getTodayISODate();

  const unit = params.periodUnit || sub.periodUnit || 'months';
  const val = params.periodValue || sub.periodValue || 1;
  const baseDate = sub.cutDate || todayFormatted;
  const newCut = addPeriodToDateString(baseDate, val, unit);
  const totalDays = getDaysDifference(todayFormatted, newCut);
  const priceNum = Math.max(0, Number(sub.price) || 0);
  const payMethod: PaymentMethod = params.paymentMethod || sub.paymentMethod || 'yape';
  const isUnpaid = Boolean(params.markUnpaid);
  const paidNum = isUnpaid ? 0 : priceNum;
  const payStatus: PaymentStatus = isUnpaid ? 'pending' : 'paid';

  const updatedSub: ClientSubscription = {
    ...sub,
    cutDate: newCut,
    periodUnit: unit,
    periodValue: val,
    periodDays: totalDays > 0 ? totalDays : 30,
    status: 'active',
    price: priceNum,
    paymentStatus: payStatus,
    amountPaid: paidNum,
    paymentMethod: payMethod,
    ...(paidNum > 0 ? { lastPaidAt: todayISO } : {}),
  };

  const updatedClient: Client = {
    ...client,
    status: 'active',
    subscriptions: client.subscriptions.map((s) =>
      s.id === sub.id ? updatedSub : s,
    ),
  };

  const transactionToCreate: CashTransaction | undefined =
    paidNum > 0
      ? {
          id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'income',
          category: 'client_renewal',
          amount: paidNum,
          date: todayISO,
          createdAt: new Date().toISOString(),
          paymentMethod: payMethod,
          description: `${sub.serviceName} — ${client.name}`,
          clientId: client.id,
          clientName: client.name,
          subscriptionId: sub.id,
          serviceName: sub.serviceName,
        }
      : undefined;

  return {
    updatedClient,
    updatedSub,
    collectedAmount: paidNum,
    transactionToCreate,
  };
}

/**
 * Procesa comandos por voz o texto directamente en el cliente usando el estado actual.
 * Garantiza que StreamBot funcione 100% incluso en despliegues estáticos (Firebase Hosting)
 * donde no hay servidor Express /api/gemini/chat.
 */
export function runLocalAssistant(
  rawPrompt: string,
  ctx: AssistantDataContext,
): AssistantResult {
  const p = normalizeText(rawPrompt);
  const activeClients = ctx.clients.filter((c) => c.status === 'active');
  const inactiveClients = ctx.clients.filter((c) => c.status !== 'active');

  // 0A. Consultar quiénes usan un correo específico
  // Ej: "Dime quiénes usan la cuenta de correo netflix01@gmail.com", "Quién usa el correo x@y.com"
  const spokenNormalized = normalizeSpokenEmail(rawPrompt);
  const emailRegexMatch = spokenNormalized.match(
    /([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i,
  );
  const looksLikeEmailQuery =
    p.includes('correo') ||
    p.includes('email') ||
    p.includes('quienes usan') ||
    p.includes('quien usa') ||
    p.includes('quien esta en') ||
    p.includes('quienes estan en') ||
    Boolean(emailRegexMatch);

  if (
    looksLikeEmailQuery &&
    (emailRegexMatch ||
      /(?:correo|email)\s+(?:de\s+)?([^\s?!]+)/i.test(spokenNormalized))
  ) {
    if (emailRegexMatch) {
      return resolveEmailUsageSummary(emailRegexMatch[1], ctx);
    }
    const afterKeyword = spokenNormalized.match(
      /(?:correo|email|cuenta)\s+(?:de\s+)?([^\s?!]+)/i,
    );
    if (afterKeyword && afterKeyword[1]) {
      return resolveEmailUsageSummary(afterKeyword[1], ctx);
    }
  }

  // 0B. Renovar suscripción de un cliente
  // Ej: "Renueva Netflix de Carlos por 1 mes", "Renovar Disney de María 2 meses por Yape"
  if (p.includes('renueva') || p.includes('renovar') || p.includes('renovacion')) {
    const platform = extractPlatformHint(p);
    const { periodValue, periodUnit } = extractDuration(p);
    const { paymentMethod, markUnpaid } = extractPaymentMethodHint(p);
    const matchedClients = findClientMentionedInText(ctx.clients, p);

    if (matchedClients.length === 0) {
      return {
        reply:
          'No identifiqué a qué cliente deseas renovar. Dime por ejemplo: "Renueva Netflix de Carlos por 1 mes".',
      };
    }

    if (matchedClients.length > 1) {
      return {
        reply: `Encontré varios clientes que coinciden (${matchedClients
          .slice(0, 4)
          .map((c) => c.name)
          .join(', ')}). ¿Cuál deseas renovar?`,
        suggestions: matchedClients.slice(0, 4).map((c) => ({
          label: `Renovar a ${c.name}`,
          prompt: `Renueva ${platform || ''} de ${c.name} por ${periodValue || 1} ${
            periodUnit === 'days' ? 'días' : periodUnit === 'years' ? 'año' : 'mes'
          }`.replace(/\s+/g, ' '),
        })),
      };
    }

    const targetClient = matchedClients[0];
    return {
      reply: '',
      action: {
        type: 'RENEW_SUBSCRIPTION',
        clientId: targetClient.id,
        clientName: targetClient.name,
        platform,
        periodValue,
        periodUnit,
        paymentMethod,
        markUnpaid,
      },
    };
  }

  // 0C. Enviar aviso de vencimiento / WhatsApp a un cliente
  // Ej: "Envíale aviso de vencimiento a María", "Manda WhatsApp a Carlos"
  if (
    (p.includes('envia') ||
      p.includes('manda') ||
      p.includes('avisa') ||
      p.includes('recordatorio') ||
      p.includes('whatsapp')) &&
    !p.includes('plantilla')
  ) {
    const platform = extractPlatformHint(p);
    const matchedClients = findClientMentionedInText(ctx.clients, p);

    if (matchedClients.length === 1) {
      const targetClient = matchedClients[0];
      return {
        reply: '',
        action: {
          type: 'WHATSAPP_REMINDER',
          clientId: targetClient.id,
          clientName: targetClient.name,
          platform,
          templateType: p.includes('vencid') ? 'expired' : 'reminder',
        },
      };
    }

    if (matchedClients.length > 1) {
      return {
        reply: `Encontré varios clientes (${matchedClients
          .slice(0, 4)
          .map((c) => c.name)
          .join(', ')}). Selecciona a quién enviar el aviso:`,
        suggestions: matchedClients.slice(0, 4).map((c) => ({
          label: `WhatsApp a ${c.name}`,
          prompt: `Envíale aviso de WhatsApp a ${c.name}`,
        })),
      };
    }
  }

  // 0D. Registrar cobro / marcar pagado a un cliente
  // Ej: "Cobra la deuda de Pedro por Yape", "Marca pagado a Luis"
  if (
    p.includes('cobra ') ||
    p.includes('cobrar ') ||
    p.includes('cobra a ') ||
    p.includes('marca pagad') ||
    p.includes('marcar pagad') ||
    p.includes('registra pago') ||
    p.includes('registrar pago') ||
    p.includes('ya pago')
  ) {
    const platform = extractPlatformHint(p);
    const { paymentMethod } = extractPaymentMethodHint(p);
    const matchedClients = findClientMentionedInText(ctx.clients, p);

    if (matchedClients.length === 1) {
      return {
        reply: '',
        action: {
          type: 'RECORD_PAYMENT',
          clientId: matchedClients[0].id,
          clientName: matchedClients[0].name,
          platform,
          paymentMethod,
        },
      };
    }

    if (matchedClients.length > 1) {
      return {
        reply: `Encontré varios clientes (${matchedClients
          .slice(0, 4)
          .map((c) => c.name)
          .join(', ')}). ¿De quién registro el pago?`,
        suggestions: matchedClients.slice(0, 4).map((c) => ({
          label: `Cobrar a ${c.name}`,
          prompt: `Cobra la deuda de ${c.name}`,
        })),
      };
    }
  }

  // 0E. Generar ticket / comprobante de un cliente
  if (p.includes('ticket') || p.includes('comprobante')) {
    const platform = extractPlatformHint(p);
    const matchedClients = findClientMentionedInText(ctx.clients, p);
    if (matchedClients.length === 1) {
      return {
        reply: '',
        action: {
          type: 'OPEN_TICKET',
          clientId: matchedClients[0].id,
          clientName: matchedClients[0].name,
          platform,
          mode: p.includes('renov') ? 'renewal' : 'delivery',
        },
      };
    }
  }

  // 1. Limpiar búsqueda
  if (
    (p.includes('limpia') || p.includes('borra') || p.includes('quita')) &&
    (p.includes('busqueda') || p.includes('filtro'))
  ) {
    return {
      reply: 'Búsqueda limpiada. Mostrando todos los registros.',
      action: { type: 'CLEAR_SEARCH' },
    };
  }

  // 2. Búsquedas explícitas: "busca a Carlos", "buscar Netflix", "encuentra juan@..."
  const searchMatch = rawPrompt
    .trim()
    .match(/^(?:busca|buscar|encuentra|encontrar|filtra|filtrar)\s+(?:a|por|el|la|los|las|cuenta|cliente|de)?\s*(.+)$/i);
  if (searchMatch && searchMatch[1]) {
    const cleanTerm = searchMatch[1]
      .replace(/^(?:a|por|el|la|cuenta|cliente)\s+/i, '')
      .trim();
    if (cleanTerm.length > 0) {
      return {
        reply: `Buscando "${cleanTerm}" en tus clientes y suscripciones.`,
        action: { type: 'SEARCH', query: cleanTerm },
      };
    }
  }

  // 3. Crear / Añadir nuevo cliente
  if (
    (p.includes('nuevo') ||
      p.includes('crear') ||
      p.includes('anadir') ||
      p.includes('agregar') ||
      p.includes('registrar')) &&
    (p.includes('cliente') || p.includes('suscripcion') || p.includes('cuenta') || p.includes('servicio'))
  ) {
    return {
      reply: 'Abriendo la ventana para registrar un nuevo cliente y servicio.',
      action: { type: 'OPEN_MODAL', modal: 'new_client' },
    };
  }

  // 4. Ajustes / Configuración / Bóveda / Contraseña
  if (
    p.includes('ajuste') ||
    p.includes('configura') ||
    p.includes('boveda') ||
    p.includes('seguridad') ||
    p.includes('contrasena')
  ) {
    return {
      reply: 'Abriendo la ventana de Configuración y Seguridad.',
      action: { type: 'OPEN_MODAL', modal: 'settings' },
    };
  }

  // 5. Consultas de vencimientos / alertas / por vencer
  if (
    p.includes('vence') ||
    p.includes('vencen') ||
    p.includes('vencido') ||
    p.includes('vencimiento') ||
    p.includes('caduc') ||
    p.includes('alerta') ||
    p.includes('corte')
  ) {
    const expiringItems: Array<{ client: string; service: string; days: number }> = [];
    for (const client of activeClients) {
      for (const sub of client.subscriptions || []) {
        if (!sub.cutDate) continue;
        const days = getDaysRemaining(sub.cutDate);
        if (days <= 5) {
          expiringItems.push({
            client: client.name,
            service: sub.serviceName,
            days,
          });
        }
      }
    }
    expiringItems.sort((a, b) => a.days - b.days);

    const expired = expiringItems.filter((i) => i.days <= 0);
    const soon = expiringItems.filter((i) => i.days > 0);

    const isNavigationCommand =
      p.startsWith('ir ') ||
      p.startsWith('ve ') ||
      p.startsWith('abre') ||
      p.startsWith('abrir') ||
      p.startsWith('ver ') ||
      p.startsWith('muestra') ||
      p.startsWith('mostrar') ||
      p === 'alertas';

    if (expiringItems.length === 0) {
      return {
        reply: 'No tienes suscripciones vencidas ni próximas a vencer en los siguientes 5 días.',
        action: isNavigationCommand ? { type: 'NAVIGATE', tab: 'alerts' } : undefined,
      };
    }

    const preview = expiringItems
      .slice(0, 4)
      .map((item) => {
        if (item.days < 0) return `${item.client} (${item.service}, vencido hace ${Math.abs(item.days)}d)`;
        if (item.days === 0) return `${item.client} (${item.service}, vence HOY)`;
        return `${item.client} (${item.service}, en ${item.days}d)`;
      })
      .join(', ');

    return {
      reply: `Tienes ${expired.length} suscripciones vencidas o que vencen hoy y ${soon.length} próximas a vencer (en ≤5 días): ${preview}.`,
      action: { type: 'NAVIGATE', tab: 'alerts' },
    };
  }

  // 6. Consultas sobre perfiles libres / inventario / stock
  if (p.includes('libre') || p.includes('disponible') || p.includes('inventario') || p.includes('stock')) {
    const totalSlots = ctx.freeProfiles.reduce((acc, fp) => acc + (Number(fp.quantity) || 0), 0);
    const byPlatform = new Map<string, number>();
    for (const fp of ctx.freeProfiles) {
      const qty = Number(fp.quantity) || 0;
      if (qty > 0) {
        byPlatform.set(fp.serviceName, (byPlatform.get(fp.serviceName) || 0) + qty);
      }
    }
    const breakdown = Array.from(byPlatform.entries())
      .slice(0, 5)
      .map(([name, qty]) => `${name}: ${qty}`)
      .join(', ');

    const isQuestion = p.includes('cuanto') || p.includes('que ') || p.includes('tengo') || p.includes('?');
    return {
      reply:
        totalSlots > 0
          ? `Tienes ${totalSlots} espacios libres en ${ctx.freeProfiles.length} cuentas (${breakdown}).`
          : 'Actualmente no tienes perfiles libres disponibles en inventario.',
      action: isQuestion ? undefined : { type: 'NAVIGATE', tab: 'free_profiles' },
    };
  }

  // 7. Navegación a secciones específicas
  if (p.includes('proveedor')) {
    const isCountQuestion = p.includes('cuanto') || p.includes('cuales') || p.includes('quienes');
    if (isCountQuestion) {
      const names = ctx.suppliers.map((s) => s.name).slice(0, 6).join(', ');
      return {
        reply:
          ctx.suppliers.length > 0
            ? `Tienes ${ctx.suppliers.length} proveedores registrados${names ? `: ${names}` : ''}.`
            : 'Aún no tienes proveedores registrados.',
      };
    }
    return {
      reply: `Abriendo Proveedores de Streaming (${ctx.suppliers.length} registrados).`,
      action: { type: 'NAVIGATE', tab: 'suppliers' },
    };
  }

  if (p.includes('inactiv')) {
    return {
      reply: `Abriendo Clientes Inactivos (${inactiveClients.length} registros).`,
      action: { type: 'NAVIGATE', tab: 'clients_inactive' },
    };
  }

  if (p.includes('plantilla') || p.includes('whatsapp') || p.includes('mensaje')) {
    return {
      reply: 'Abriendo tus Plantillas de Mensajes para WhatsApp.',
      action: { type: 'NAVIGATE', tab: 'templates' },
    };
  }

  if (p.includes('enlace') || p.includes('link')) {
    return {
      reply: 'Abriendo la sección de Enlaces Rápidos.',
      action: { type: 'NAVIGATE', tab: 'links' },
    };
  }

  if (p.includes('mi perfil') || p.includes('mi cuenta')) {
    return {
      reply: 'Abriendo tu perfil de usuario.',
      action: { type: 'NAVIGATE', tab: 'profile' },
    };
  }

  if (
    p.includes('resumen') ||
    p.includes('inicio') ||
    p.includes('dashboard') ||
    p.includes('panel') ||
    p.includes('metrica')
  ) {
    return {
      reply: 'Regresando al Resumen General y panel de métricas.',
      action: { type: 'NAVIGATE', tab: 'dashboard' },
    };
  }

  // 8. Consultas de Caja Histórica, pagos, deudas, ingresos reales o egresos
  if (
    p.includes('caja') ||
    p.includes('deuda') ||
    p.includes('debe') ||
    p.includes('por cobrar') ||
    p.includes('pago') ||
    p.includes('finanza') ||
    p.includes('egreso') ||
    p.includes('gasto') ||
    p.includes('ingreso') ||
    p.includes('ganancia') ||
    p.includes('dinero') ||
    p.includes('cobro') ||
    p.includes('factur') ||
    p.includes('total de ventas')
  ) {
    const summary = buildAssistantServerContext(ctx);
    const receivables = getTotalReceivables(ctx.clients);
    const debtPreview = receivables.items
      .slice(0, 3)
      .map((i) => `${i.client.name} (${i.sub.serviceName}: S/ ${i.pendingAmount.toFixed(2)})`)
      .join(', ');

    if (p.includes('deuda') || p.includes('debe') || p.includes('por cobrar')) {
      return {
        reply:
          receivables.debtorSubscriptionsCount > 0
            ? `Tienes ${receivables.debtorSubscriptionsCount} servicios por cobrar por un total de S/ ${receivables.totalDebt.toFixed(2)}${debtPreview ? `: ${debtPreview}` : ''}. Abriendo Caja y Cobros.`
            : '¡Excelente! No tienes deudas pendientes por cobrar en este momento.',
        action: { type: 'NAVIGATE', tab: 'finance' },
      };
    }

    return {
      reply: `En Caja este mes llevas S/ ${summary.realIncomeThisMonth.toFixed(2)} en ingresos reales y S/ ${summary.realExpenseThisMonth.toFixed(2)} en egresos (balance neto real: S/ ${summary.realNetThisMonth.toFixed(2)}). Por cobrar: S/ ${summary.pendingDebtTotal.toFixed(2)}.`,
      action: { type: 'NAVIGATE', tab: 'finance' },
    };
  }

  // 9. Consultas de estado general o conteo de clientes/cuentas
  if (
    p.includes('cuanto') ||
    p.includes('estado') ||
    p.includes('estadistica') ||
    p.includes('total') ||
    p.includes('cuentas tengo')
  ) {
    const summary = buildAssistantServerContext(ctx);
    return {
      reply: `Resumen actual: tienes ${summary.totalActiveClients} clientes activos (${summary.totalActiveSubscriptions} suscripciones), ${summary.totalInactiveClients} inactivos, ${summary.totalSuppliers} proveedores y ${summary.totalFreeSlots} perfiles libres disponibles. Hay ${summary.expiredCount} vencidos y ${summary.expiringSoonCount} por vencer en los próximos 5 días.`,
    };
  }

  // 10. Navegación a clientes activos
  if (p.includes('cliente')) {
    return {
      reply: `Abriendo Clientes Activos (${activeClients.length} clientes).`,
      action: { type: 'NAVIGATE', tab: 'clients_active' },
    };
  }

  // 11. Búsqueda por coincidencia directa con algún nombre de cliente
  const matchedClient = ctx.clients.find((c) => {
    const nameNorm = normalizeText(c.name);
    return nameNorm.length >= 3 && p.includes(nameNorm);
  });
  if (matchedClient) {
    const subsSummary = (matchedClient.subscriptions || [])
      .map((s) => `${s.serviceName}${s.cutDate ? ` (corte: ${s.cutDate})` : ''}`)
      .join(', ');
    return {
      reply: `Encontré a ${matchedClient.name} (${matchedClient.status === 'active' ? 'Activo' : 'Inactivo'})${subsSummary ? `: ${subsSummary}` : ''}.`,
      action: { type: 'SEARCH', query: matchedClient.name },
    };
  }

  // 12. Saludo o ayuda general
  if (p.includes('hola') || p.includes('buenos') || p.includes('buenas') || p.includes('ayuda')) {
    return {
      reply:
        '¡Hola! Ahora puedo ejecutar acciones reales por ti. Prueba decir o escribir:\n• "Renueva Netflix de Carlos por 1 mes"\n• "Envíale aviso de vencimiento a María"\n• "Dime quiénes usan el correo ejemplo@gmail.com"\n• "Cobra la deuda de Pedro por Yape"',
    };
  }

  return {
    reply:
      'Puedo navegar, consultar correos o ejecutar acciones reales. Prueba con: "Renueva Netflix de [cliente] por 1 mes", "Envíale aviso a [cliente]" o "¿Quiénes usan el correo [email]?".',
  };
}
