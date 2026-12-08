import React, { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Mic,
  MicOff,
  Send,
  X,
  Volume2,
  VolumeX,
  Trash2,
  Sparkles,
  CheckCircle2,
  RotateCcw,
  Receipt,
  MessageSquare,
} from 'lucide-react';
import { useDataStore } from '../../store/dataStore';
import {
  AssistantAction,
  AssistantDataContext,
  AssistantSuggestionChip,
  buildAssistantServerContext,
  buildRenewedClientSnapshot,
  findMatchingClients,
  findMatchingSubscriptions,
  resolveEmailUsageSummary,
  runLocalAssistant,
} from '../../utils/assistantEngine';
import {
  formatDisplayDate,
  getPaymentMethodLabel,
  getSubPaymentInfo,
  getTodayISODate,
} from '../../utils/financeHelpers';
import {
  getDaysRemaining,
  getPlatformDisplayName,
} from '../../utils/platformHelpers';
import { Client, ClientSubscription, PaymentMethod } from '../../types';
import { WhatsAppModal } from '../WhatsAppModal';
import { DeliveryTicketModal } from '../common/DeliveryTicketModal';

interface ChatMutationMeta {
  kind: 'renewed' | 'paid';
  previousClient: Client;
  createdTxIds: string[];
  ticketClient: Client;
  ticketSubs: ClientSubscription[];
  whatsappSub: ClientSubscription;
  undone?: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isVoice?: boolean;
  action?: AssistantAction;
  suggestions?: AssistantSuggestionChip[];
  mutationMeta?: ChatMutationMeta;
  whatsappShortcut?: {
    client: Client;
    sub: ClientSubscription;
    isRenewal?: boolean;
  };
  ticketShortcut?: {
    client: Client;
    subs: ClientSubscription[];
    mode: 'delivery' | 'renewal';
  };
}

interface AIAssistantModalProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onOpenAddClientModal: () => void;
  onOpenSettingsModal: () => void;
}

export const AIAssistantModal: React.FC<AIAssistantModalProps> = ({
  activeTab,
  setActiveTab,
  setSearchQuery,
  onOpenAddClientModal,
  onOpenSettingsModal,
}) => {
  const {
    clients,
    suppliers,
    freeProfiles,
    transactions,
    saveClient,
    saveTransaction,
    deleteTransaction,
  } = useDataStore();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      text: '¡Hola! Soy StreamBot. Además de navegar y consultar totales, ahora puedo ejecutar acciones por voz o texto como:\n• "Renueva Netflix de Carlos por 1 mes"\n• "Envíale aviso de vencimiento a María"\n• "Dime quiénes usan el correo x@gmail.com"',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isSpeechSynthesisEnabled, setIsSpeechSynthesisEnabled] = useState(true);
  const [voiceSupported, setVoiceSupported] = useState(true);

  const [whatsAppTarget, setWhatsAppTarget] = useState<{
    client: Client;
    sub: ClientSubscription;
    isRenewal?: boolean;
    allRenewedSubs?: ClientSubscription[];
  } | null>(null);
  const [ticketTarget, setTicketTarget] = useState<{
    client: Client;
    subs: ClientSubscription[];
    mode: 'delivery' | 'renewal';
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const latestTranscriptRef = useRef('');
  const finalSubmittedRef = useRef(false);
  const handleSendMessageRef = useRef<(textToSend?: string, isVoice?: boolean) => Promise<void>>(
    async () => {},
  );

  // Auto-scroll to bottom of chat
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen, isLoading]);

  // Text to speech helper
  const speakText = (text: string) => {
    if (!isSpeechSynthesisEnabled || typeof window === 'undefined' || !window.speechSynthesis) {
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*#_`•✅↩️]/g, '').trim();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = 'es-ES';
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis error:', e);
    }
  };

  const markClientNotifiedToday = async (client: Client, sub: ClientSubscription) => {
    const todayISO = getTodayISODate();
    if (sub.lastNotifiedAt === todayISO) return;
    await saveClient({
      ...client,
      subscriptions: (client.subscriptions || []).map((s) =>
        s.id === sub.id ? { ...s, lastNotifiedAt: todayISO } : s,
      ),
    });
  };

  // Execute UI-only Action
  const executeUIAction = (action?: ChatMessage['action']) => {
    if (!action) return;

    if (action.type === 'NAVIGATE' && action.tab) {
      setActiveTab(action.tab);
    } else if (action.type === 'SEARCH' && typeof action.query === 'string') {
      setSearchQuery(action.query);
      if (activeTab !== 'clients_active' && activeTab !== 'clients_inactive') {
        setActiveTab('clients_active');
      }
    } else if (action.type === 'CLEAR_SEARCH') {
      setSearchQuery('');
    } else if (action.type === 'OPEN_MODAL') {
      if (action.modal === 'new_client') {
        onOpenAddClientModal();
      } else if (action.modal === 'settings') {
        onOpenSettingsModal();
      }
    }
  };

  // Execute Domain Data Actions (Renew, WhatsApp, Debt collection, Ticket, Email lookup)
  const resolveAndExecuteAction = async (
    action: AssistantAction | undefined,
    fallbackReply: string,
    dataContext: AssistantDataContext,
    suggestionsFromLocal?: AssistantSuggestionChip[],
  ): Promise<Partial<ChatMessage> & { text: string }> => {
    if (!action) {
      return { text: fallbackReply, suggestions: suggestionsFromLocal };
    }

    // 1. Consulta por correo electrónico
    if (action.type === 'QUERY_EMAIL') {
      const emailRes = resolveEmailUsageSummary(action.email || '', dataContext);
      return {
        text: emailRes.reply,
        action: emailRes.action,
        suggestions: emailRes.suggestions,
      };
    }

    // 2. Renovar suscripción
    if (action.type === 'RENEW_SUBSCRIPTION') {
      const matchedClients = action.clientId
        ? clients.filter((c) => c.id === action.clientId)
        : findMatchingClients(clients, action.clientName || '');

      if (matchedClients.length === 0) {
        return {
          text: `No encontré ningún cliente con el nombre "${action.clientName || ''}". Verifica el nombre e inténtalo otra vez.`,
        };
      }

      if (matchedClients.length > 1) {
        return {
          text: `Encontré varios clientes que coinciden (${matchedClients
            .slice(0, 4)
            .map((c) => c.name)
            .join(', ')}). Elige cuál deseas renovar:`,
          suggestions: matchedClients.slice(0, 4).map((c) => ({
            label: `Renovar a ${c.name}`,
            prompt: `Renueva ${action.platform || ''} de ${c.name} por ${action.periodValue || 1} ${
              action.periodUnit === 'days'
                ? 'días'
                : action.periodUnit === 'years'
                  ? 'año'
                  : 'mes'
            }`.replace(/\s+/g, ' '),
          })),
        };
      }

      const targetClient = matchedClients[0];
      const subs = targetClient.subscriptions || [];
      if (subs.length === 0) {
        return {
          text: `${targetClient.name} no tiene suscripciones registradas para renovar.`,
        };
      }

      const matchedSubs = findMatchingSubscriptions(targetClient, action.platform);
      if (matchedSubs.length === 0) {
        return {
          text: `${targetClient.name} no tiene ninguna suscripción de "${action.platform}". Sus servicios actuales son: ${subs
            .map((s) => getPlatformDisplayName(s.serviceName))
            .join(', ')}.`,
          suggestions: subs.map((s) => ({
            label: `Renovar ${getPlatformDisplayName(s.serviceName)}`,
            prompt: `Renueva ${getPlatformDisplayName(s.serviceName)} de ${targetClient.name} por ${
              action.periodValue || 1
            } ${action.periodUnit === 'days' ? 'días' : action.periodUnit === 'years' ? 'año' : 'mes'}`,
          })),
        };
      }

      if (!action.platform && matchedSubs.length > 1) {
        return {
          text: `${targetClient.name} tiene ${matchedSubs.length} servicios activos. ¿Cuál deseas renovar?`,
          suggestions: matchedSubs.map((s) => ({
            label: `Renovar ${getPlatformDisplayName(s.serviceName)}`,
            prompt: `Renueva ${getPlatformDisplayName(s.serviceName)} de ${targetClient.name} por ${
              action.periodValue || 1
            } ${action.periodUnit === 'days' ? 'días' : action.periodUnit === 'years' ? 'año' : 'mes'}`,
          })),
        };
      }

      const targetSub = matchedSubs[0];
      const previousClient: Client = JSON.parse(JSON.stringify(targetClient));
      const { updatedClient, updatedSub, collectedAmount, transactionToCreate } =
        buildRenewedClientSnapshot({
          client: targetClient,
          sub: targetSub,
          periodValue: action.periodValue,
          periodUnit: action.periodUnit,
          paymentMethod: action.paymentMethod,
          markUnpaid: action.markUnpaid,
        });

      const saved = await saveClient(updatedClient);
      if (!saved) {
        return {
          text: `No se pudo guardar la renovación de ${targetClient.name}. Verifica tu conexión e inténtalo de nuevo.`,
        };
      }

      const createdTxIds: string[] = [];
      if (transactionToCreate) {
        const txSaved = await saveTransaction(transactionToCreate);
        if (txSaved) {
          createdTxIds.push(transactionToCreate.id);
        }
      }

      const unitLabel =
        updatedSub.periodUnit === 'days'
          ? updatedSub.periodValue === 1
            ? 'día'
            : 'días'
          : updatedSub.periodUnit === 'years'
            ? updatedSub.periodValue === 1
              ? 'año'
              : 'años'
            : updatedSub.periodValue === 1
              ? 'mes'
              : 'meses';
      const platName = getPlatformDisplayName(updatedSub.serviceName);
      const payText = action.markUnpaid
        ? `Quedó marcado como Por cobrar (S/ ${(updatedSub.price || 0).toFixed(2)}).`
        : collectedAmount > 0
          ? `Cobrado S/ ${collectedAmount.toFixed(2)} (${getPaymentMethodLabel(
              updatedSub.paymentMethod,
              'es',
            )}) en Caja.`
          : '';

      return {
        text: `✅ Renovado ${platName} de ${targetClient.name} por ${updatedSub.periodValue || 1} ${unitLabel}. Nueva fecha de corte: ${updatedSub.cutDate}. ${payText}`.trim(),
        mutationMeta: {
          kind: 'renewed',
          previousClient,
          createdTxIds,
          ticketClient: updatedClient,
          ticketSubs: [updatedSub],
          whatsappSub: updatedSub,
        },
        action: { type: 'SEARCH', query: targetClient.name },
      };
    }

    // 3. Enviar aviso / WhatsApp a un cliente
    if (action.type === 'WHATSAPP_REMINDER') {
      const matchedClients = action.clientId
        ? clients.filter((c) => c.id === action.clientId)
        : findMatchingClients(clients, action.clientName || '');

      if (matchedClients.length === 0) {
        return {
          text: `No encontré al cliente "${action.clientName || ''}" para enviarle aviso por WhatsApp.`,
        };
      }

      if (matchedClients.length > 1) {
        return {
          text: `Encontré varios clientes (${matchedClients
            .slice(0, 4)
            .map((c) => c.name)
            .join(', ')}). Elige a quién enviar el aviso:`,
          suggestions: matchedClients.slice(0, 4).map((c) => ({
            label: `WhatsApp a ${c.name}`,
            prompt: `Envíale aviso de vencimiento a ${c.name}`,
          })),
        };
      }

      const targetClient = matchedClients[0];
      const subs = targetClient.subscriptions || [];
      if (subs.length === 0) {
        return {
          text: `${targetClient.name} no tiene suscripciones registradas para enviar aviso.`,
        };
      }

      let matchedSubs = findMatchingSubscriptions(targetClient, action.platform);
      if (matchedSubs.length === 0) {
        matchedSubs = subs;
      }

      let chosenSub = matchedSubs[0];
      if (!action.platform && matchedSubs.length > 1) {
        // Priorizar la suscripción más próxima a vencer o ya vencida
        const sortedByUrgency = [...matchedSubs].sort(
          (a, b) => getDaysRemaining(a.cutDate) - getDaysRemaining(b.cutDate),
        );
        chosenSub = sortedByUrgency[0];
      }

      setWhatsAppTarget({
        client: targetClient,
        sub: chosenSub,
        isRenewal: action.templateType === 'renewal',
      });

      const platName = getPlatformDisplayName(chosenSub.serviceName);
      return {
        text: `📲 Listo: abrí el mensaje de WhatsApp para ${targetClient.name} (${platName}, corte ${chosenSub.cutDate || 'N/A'}).`,
        whatsappShortcut: {
          client: targetClient,
          sub: chosenSub,
          isRenewal: action.templateType === 'renewal',
        },
        suggestions:
          !action.platform && matchedSubs.length > 1
            ? matchedSubs.slice(0, 4).map((s) => ({
                label: `Enviar sobre ${getPlatformDisplayName(s.serviceName)}`,
                prompt: `Envíale aviso de ${getPlatformDisplayName(s.serviceName)} a ${targetClient.name}`,
              }))
            : undefined,
      };
    }

    // 4. Registrar cobro / marcar pagado
    if (action.type === 'RECORD_PAYMENT') {
      const matchedClients = action.clientId
        ? clients.filter((c) => c.id === action.clientId)
        : findMatchingClients(clients, action.clientName || '');

      if (matchedClients.length === 0) {
        return {
          text: `No encontré al cliente "${action.clientName || ''}" para registrar el pago.`,
        };
      }

      const targetClient = matchedClients[0];
      const candidates = findMatchingSubscriptions(targetClient, action.platform).filter(
        (s) => getSubPaymentInfo(s).hasDebt,
      );

      if (candidates.length === 0) {
        return {
          text: `${targetClient.name} no tiene saldos pendientes por cobrar en este momento.`,
        };
      }

      if (!action.platform && candidates.length > 1) {
        return {
          text: `${targetClient.name} tiene ${candidates.length} servicios con saldo pendiente. ¿Cuál deseas cobrar?`,
          suggestions: candidates.map((s) => ({
            label: `Cobrar ${getPlatformDisplayName(s.serviceName)} (S/ ${getSubPaymentInfo(s).pendingAmount.toFixed(2)})`,
            prompt: `Cobra ${getPlatformDisplayName(s.serviceName)} de ${targetClient.name}`,
          })),
        };
      }

      const targetSub = candidates[0];
      const payInfo = getSubPaymentInfo(targetSub);
      const collected = payInfo.pendingAmount > 0 ? payInfo.pendingAmount : payInfo.price;
      const payMethod: PaymentMethod = action.paymentMethod || targetSub.paymentMethod || 'yape';
      const todayISO = getTodayISODate();
      const previousClient: Client = JSON.parse(JSON.stringify(targetClient));

      const updatedSub: ClientSubscription = {
        ...targetSub,
        paymentStatus: 'paid',
        amountPaid: payInfo.price,
        paymentMethod: payMethod,
        lastPaidAt: todayISO,
      };
      const updatedClient: Client = {
        ...targetClient,
        subscriptions: targetClient.subscriptions.map((s) =>
          s.id === targetSub.id ? updatedSub : s,
        ),
      };

      const saved = await saveClient(updatedClient);
      if (!saved) {
        return {
          text: `No se pudo registrar el pago de ${targetClient.name}. Verifica tu conexión.`,
        };
      }

      const createdTxIds: string[] = [];
      if (collected > 0) {
        const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const txSaved = await saveTransaction({
          id: txId,
          type: 'income',
          category: 'debt_collection',
          amount: collected,
          date: todayISO,
          createdAt: new Date().toISOString(),
          paymentMethod: payMethod,
          description: `Cobro deuda: ${targetSub.serviceName} — ${targetClient.name}`,
          clientId: targetClient.id,
          clientName: targetClient.name,
          subscriptionId: targetSub.id,
          serviceName: targetSub.serviceName,
        });
        if (txSaved) createdTxIds.push(txId);
      }

      return {
        text: `✅ Cobro registrado para ${targetClient.name} (${getPlatformDisplayName(
          targetSub.serviceName,
        )}): S/ ${collected.toFixed(2)} vía ${getPaymentMethodLabel(
          payMethod,
          'es',
        )} el ${formatDisplayDate(todayISO)}.`,
        mutationMeta: {
          kind: 'paid',
          previousClient,
          createdTxIds,
          ticketClient: updatedClient,
          ticketSubs: [updatedSub],
          whatsappSub: updatedSub,
        },
      };
    }

    // 5. Generar ticket / comprobante de entrega
    if (action.type === 'OPEN_TICKET') {
      const matchedClients = action.clientId
        ? clients.filter((c) => c.id === action.clientId)
        : findMatchingClients(clients, action.clientName || '');

      if (matchedClients.length === 0 || (matchedClients[0].subscriptions || []).length === 0) {
        return {
          text: `No encontré suscripciones para generar el comprobante de "${action.clientName || ''}".`,
        };
      }

      const targetClient = matchedClients[0];
      const matchedSubs = findMatchingSubscriptions(targetClient, action.platform);
      const subsToShow = matchedSubs.length > 0 ? matchedSubs : targetClient.subscriptions;

      setTicketTarget({
        client: targetClient,
        subs: subsToShow,
        mode: action.mode || 'delivery',
      });

      return {
        text: `🧾 Abriendo el ticket de entrega de ${targetClient.name}.`,
        ticketShortcut: {
          client: targetClient,
          subs: subsToShow,
          mode: action.mode || 'delivery',
        },
      };
    }

    // 6. Acciones estándar de UI
    executeUIAction(action);
    return {
      text: fallbackReply,
      action,
      suggestions: suggestionsFromLocal,
    };
  };

  // Handle Undo of a mutation executed by StreamBot
  const handleUndoMutation = async (msgId: string, meta: ChatMutationMeta) => {
    await saveClient(meta.previousClient);
    for (const txId of meta.createdTxIds) {
      await deleteTransaction(txId);
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.mutationMeta
          ? {
              ...m,
              mutationMeta: { ...m.mutationMeta, undone: true },
            }
          : m,
      ),
    );
    const undoNotice: ChatMessage = {
      id: `assistant-undo-${Date.now()}`,
      role: 'assistant',
      text: `↩️ Acción deshecha. Se restauró la suscripción anterior de ${meta.previousClient.name}.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, undoNotice]);
  };

  // Handle Send Message
  const handleSendMessage = async (textToSend?: string, isVoice = false) => {
    const text = (textToSend !== undefined ? textToSend : inputValue).trim();
    if (!text || isLoading) return;

    setInputValue('');
    setTranscriptPreview('');
    setVoiceError(null);

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isVoice,
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setIsLoading(true);

    const dataContext: AssistantDataContext = {
      activeTab,
      clients,
      suppliers,
      freeProfiles,
      transactions,
    };
    const context = buildAssistantServerContext(dataContext);

    let replyText = '';
    let action: AssistantAction | undefined;
    let suggestions: AssistantSuggestionChip[] | undefined;
    let usedGemini = false;

    try {
      const payloadMessages = newMessages.map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          context,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data && data.source === 'gemini' && (typeof data.reply === 'string' || data.action)) {
          usedGemini = true;
          replyText = (data.reply || '').trim();
          action = data.action || undefined;
        }
      }
    } catch {
      // Network error or static deployment without /api backend -> handled cleanly by local engine below
    }

    // Use rich client-side engine when deployed statically, when GEMINI_API_KEY is absent, or when Gemini returned text without a structured action
    if (!usedGemini || (!replyText && !action)) {
      const localResult = runLocalAssistant(text, dataContext);
      replyText = localResult.reply;
      action = localResult.action;
      suggestions = localResult.suggestions;
    } else if (!action) {
      const localResult = runLocalAssistant(text, dataContext);
      if (localResult.action) {
        action = localResult.action;
        suggestions = localResult.suggestions;
        if (!replyText) replyText = localResult.reply;
      } else if (localResult.suggestions?.length) {
        suggestions = localResult.suggestions;
      }
    }

    const resolved = await resolveAndExecuteAction(
      action,
      replyText,
      dataContext,
      suggestions,
    );

    const botMsg: ChatMessage = {
      id: `assistant-${Date.now()}`,
      role: 'assistant',
      text: resolved.text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      action: resolved.action,
      suggestions: resolved.suggestions,
      mutationMeta: resolved.mutationMeta,
      whatsappShortcut: resolved.whatsappShortcut,
      ticketShortcut: resolved.ticketShortcut,
    };

    setMessages((prev) => [...prev, botMsg]);
    speakText(resolved.text);
    setIsLoading(false);
  };

  // Always keep latest handleSendMessage in ref so SpeechRecognition callbacks never read stale state
  handleSendMessageRef.current = handleSendMessage;

  // Initialize Speech Recognition once if supported
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-ES';
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      latestTranscriptRef.current = '';
      finalSubmittedRef.current = false;
      setVoiceError(null);
      setIsListening(true);
      setTranscriptPreview('');
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      let final = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          final += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      const text = (final || interim).trim();
      latestTranscriptRef.current = text;
      setTranscriptPreview(text);

      if (final.trim().length > 0) {
        finalSubmittedRef.current = true;
        setIsListening(false);
        handleSendMessageRef.current(final.trim(), true);
      }
    };

    recognition.onerror = (event: any) => {
      const code = event?.error;
      console.warn('Speech recognition error:', code);
      setIsListening(false);

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setVoiceError(
          'Permiso de micrófono denegado. Habilita el micrófono en tu navegador o escribe tu comando abajo.',
        );
      } else if (code === 'audio-capture') {
        setVoiceError('No se detectó ningún micrófono disponible en este dispositivo.');
      } else if (code === 'no-speech') {
        setVoiceError('No se detectó voz. Intenta hablar más cerca del micrófono.');
      } else if (code === 'network') {
        setVoiceError(
          'El servicio de reconocimiento de voz del navegador falló por red. Puedes escribir tu comando abajo.',
        );
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const pending = latestTranscriptRef.current.trim();
      if (pending && !finalSubmittedRef.current) {
        finalSubmittedRef.current = true;
        handleSendMessageRef.current(pending, true);
      }
    };

    recognitionRef.current = recognition;

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Toggle voice recognition
  const toggleListening = () => {
    setVoiceError(null);

    if (!voiceSupported) {
      setVoiceError(
        'Tu navegador no soporta reconocimiento de voz nativo. Puedes usar el campo de texto.',
      );
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        setIsListening(false);
      }
    } else {
      try {
        window.speechSynthesis?.cancel();
        recognitionRef.current?.start();
      } catch (err) {
        console.warn('Could not start recognition:', err);
        setVoiceError('No se pudo iniciar el micrófono. Verifica los permisos del navegador.');
      }
    }
  };

  const handleClearHistory = () => {
    window.speechSynthesis?.cancel();
    setMessages([
      {
        id: 'welcome-msg',
        role: 'assistant',
        text: 'Historial reiniciado. ¿En qué puedo ayudarte hoy?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const handleQuickCommand = (prompt: string) => {
    handleSendMessage(prompt, false);
  };

  return (
    <>
      {/* Floating Action Button (Bottom Right) */}
      <div className="fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-40 select-none">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`relative group p-3.5 sm:p-4 rounded-2xl flex items-center justify-center transition-all duration-300 shadow-xl cursor-pointer ${
            isOpen
              ? 'bg-[#18181C] text-[#dada28] border-2 border-[#c9c918] scale-105 shadow-[#c9c918]/25'
              : 'bg-[#18181C] hover:bg-[#202026] text-white border-2 border-[#c9c918]/70 hover:border-[#c9c918] shadow-black/40 hover:scale-105 active:scale-95'
          }`}
          title="Asistente Inteligente y Comandos de Voz"
          aria-label="Asistente Inteligente y Comandos de Voz"
        >
          {/* Animated pulse halo */}
          {!isOpen && (
            <span className="absolute -inset-1 rounded-2xl bg-[#c9c918]/25 animate-ping pointer-events-none opacity-60" />
          )}

          <div className="relative flex items-center justify-center">
            <Bot className="w-6 h-6 text-[#dada28] transition-transform group-hover:scale-110" />
            <div className="absolute -bottom-1 -right-1 p-0.5 rounded-full bg-[#1A1A1A] border border-[#c9c918]">
              <Mic className="w-2.5 h-2.5 text-[#c9c918]" />
            </div>
          </div>

          {/* Quick Tooltip on Hover for desktop */}
          <span className="hidden lg:group-hover:inline-block absolute right-full mr-3 px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md text-white text-xs font-semibold whitespace-nowrap border border-white/10 shadow-lg animate-fade-in pointer-events-none">
            Asistente IA & Voz
          </span>
        </button>
      </div>

      {/* Floating Chat & Voice Assistant Drawer/Modal */}
      {isOpen && (
        <div className="fixed inset-x-3 bottom-20 sm:bottom-24 sm:right-6 sm:left-auto sm:w-[420px] max-h-[82vh] sm:max-h-[640px] h-[580px] z-50 flex flex-col rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-[#26262E] shadow-2xl overflow-hidden animate-slide-in-up">
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between border-b border-black/30 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="relative p-2 rounded-xl bg-[#c9c918]/20 border border-[#c9c918]/40">
                <Bot className="w-5 h-5 text-[#dada28]" />
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-bold text-sm tracking-tight text-white leading-none">
                    StreamBot AI
                  </h3>
                  <span className="px-1.5 py-0.2 text-[9px] font-black uppercase tracking-wider rounded bg-[#c9c918] text-slate-950">
                    Voz
                  </span>
                </div>
                <p className="text-[11px] text-white/60 mt-0.5">
                  {isListening ? '🎙️ Escuchando tu voz...' : 'Control por voz y chat multi-turno'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* Voice playback toggle */}
              <button
                type="button"
                onClick={() => {
                  const next = !isSpeechSynthesisEnabled;
                  setIsSpeechSynthesisEnabled(next);
                  if (!next) window.speechSynthesis?.cancel();
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isSpeechSynthesisEnabled
                    ? 'text-[#dada28] bg-white/10 hover:bg-white/20'
                    : 'text-white/40 hover:text-white/80'
                }`}
                title={isSpeechSynthesisEnabled ? 'Voz activada (silenciar)' : 'Voz silenciada (activar)'}
              >
                {isSpeechSynthesisEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              {/* Clear chat history */}
              <button
                type="button"
                onClick={handleClearHistory}
                className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Limpiar conversación"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              {/* Close Drawer */}
              <button
                type="button"
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  if (isListening) {
                    try {
                      recognitionRef.current?.stop();
                    } catch {
                      // ignore
                    }
                  }
                  setIsOpen(false);
                }}
                className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Cerrar asistente"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Action Chips */}
          <div className="px-3 py-2 bg-slate-50 dark:bg-[#101014] border-b border-slate-200/80 dark:border-[#1F1F24] overflow-x-auto no-scrollbar flex items-center gap-1.5 shrink-0 select-none">
            <button
              onClick={() => handleQuickCommand('Ir a Clientes Activos')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2D2D33] hover:border-[#c9c918] hover:text-[#7a7a08] dark:hover:text-[#dada28] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
            >
              👥 Clientes Activos
            </button>
            <button
              onClick={() => handleQuickCommand('Ver Proveedores')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2D2D33] hover:border-[#c9c918] hover:text-[#7a7a08] dark:hover:text-[#dada28] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
            >
              🚚 Proveedores
            </button>
            <button
              onClick={() => handleQuickCommand('Abrir nuevo cliente')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2D2D33] hover:border-[#c9c918] hover:text-[#7a7a08] dark:hover:text-[#dada28] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
            >
              ➕ Nuevo Cliente
            </button>
            <button
              onClick={() => handleQuickCommand('Ver Caja y Deudas')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2D2D33] hover:border-[#c9c918] hover:text-[#7a7a08] dark:hover:text-[#dada28] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
            >
              💰 Caja y Deudas
            </button>
            <button
              onClick={() => handleQuickCommand('Ver Alertas de vencimiento')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2D2D33] hover:border-[#c9c918] hover:text-[#7a7a08] dark:hover:text-[#dada28] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
            >
              ⚠️ Alertas
            </button>
            <button
              onClick={() => handleQuickCommand('¿Cuántos clientes y cuentas tengo en total?')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-[#1A1A1E] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2D2D33] hover:border-[#c9c918] hover:text-[#7a7a08] dark:hover:text-[#dada28] transition-colors whitespace-nowrap cursor-pointer shadow-2xs"
            >
              📊 Estado general
            </button>
          </div>

          {/* Conversation Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-white dark:bg-[#141418]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1 animate-fade-in`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 px-1">
                    {isUser && msg.isVoice && (
                      <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <Mic className="w-2.5 h-2.5" /> Voz
                      </span>
                    )}
                    <span>{isUser ? 'Tú' : 'StreamBot'}</span>
                    <span>•</span>
                    <span>{msg.timestamp}</span>
                  </div>

                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                      isUser
                        ? 'bg-slate-900 text-white dark:bg-[#1E1E26] dark:text-[#E4E4E7] border border-transparent dark:border-[#2D2D36] rounded-tr-xs'
                        : 'bg-slate-100 text-slate-900 dark:bg-[#1C1C22] dark:text-[#E4E4E7] border border-slate-200/80 dark:border-[#26262E] rounded-tl-xs'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {/* Action Execution Badge */}
                    {msg.action && (
                      <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-[#2A2A34] flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {msg.action.type === 'NAVIGATE' && `Navegó a: ${msg.action.tab}`}
                            {msg.action.type === 'SEARCH' && `Filtró: "${msg.action.query}"`}
                            {msg.action.type === 'CLEAR_SEARCH' && 'Búsqueda limpiada'}
                            {msg.action.type === 'OPEN_MODAL' && `Abrió: ${msg.action.modal}`}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => executeUIAction(msg.action)}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#c9c918] text-slate-950 hover:bg-[#b5b514] transition-colors cursor-pointer"
                        >
                          Ejecutar de nuevo
                        </button>
                      </div>
                    )}

                    {/* Mutation Result Toolbar (Ticket / WhatsApp / Undo) */}
                    {msg.mutationMeta && (
                      <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-[#2A2A34] flex flex-wrap items-center gap-1.5">
                        {msg.mutationMeta.undone ? (
                          <span className="text-[10px] font-semibold text-slate-400 italic">
                            Acción deshecha
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setTicketTarget({
                                  client: msg.mutationMeta!.ticketClient,
                                  subs: msg.mutationMeta!.ticketSubs,
                                  mode:
                                    msg.mutationMeta!.kind === 'renewed'
                                      ? 'renewal'
                                      : 'delivery',
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>Ver Ticket</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setWhatsAppTarget({
                                  client: msg.mutationMeta!.ticketClient,
                                  sub: msg.mutationMeta!.whatsappSub,
                                  isRenewal: msg.mutationMeta!.kind === 'renewed',
                                  allRenewedSubs: msg.mutationMeta!.ticketSubs,
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleUndoMutation(msg.id, msg.mutationMeta!)
                              }
                              className="px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ml-auto"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Deshacer</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Re-open WhatsApp or Ticket shortcut */}
                    {msg.whatsappShortcut && (
                      <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-[#2A2A34]">
                        <button
                          type="button"
                          onClick={() => setWhatsAppTarget(msg.whatsappShortcut!)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>Abrir WhatsApp</span>
                        </button>
                      </div>
                    )}

                    {msg.ticketShortcut && (
                      <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-[#2A2A34]">
                        <button
                          type="button"
                          onClick={() => setTicketTarget(msg.ticketShortcut!)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Receipt className="w-3 h-3" />
                          <span>Abrir Ticket</span>
                        </button>
                      </div>
                    )}

                    {/* Disambiguation / Follow-up Suggestion Chips */}
                    {msg.suggestions && msg.suggestions.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-[#2A2A34] flex flex-wrap gap-1.5">
                        {msg.suggestions.map((s) => (
                          <button
                            key={s.label + s.prompt}
                            type="button"
                            onClick={() => handleSendMessage(s.prompt, false)}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#121217] border border-slate-200 dark:border-[#2D2D36] hover:border-[#c9c918] text-slate-800 dark:text-slate-100 text-[10.5px] font-semibold transition-colors cursor-pointer"
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Thinking indicator */}
            {isLoading && (
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-slate-100 dark:bg-[#1C1C22] max-w-[70%] border border-slate-200/80 dark:border-[#26262E] text-slate-500 dark:text-slate-400 text-xs animate-pulse">
                <Sparkles className="w-3.5 h-3.5 text-[#c9c918] animate-spin" />
                <span>StreamBot está pensando...</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Live Voice Transcript Banner (When listening) */}
          {isListening && (
            <div className="px-4 py-2.5 bg-emerald-500/10 dark:bg-emerald-950/20 border-t border-emerald-500/30 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-300 animate-fade-in shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
                <span className="truncate italic">
                  {transcriptPreview || 'Habla ahora: "Renueva Netflix de Carlos por 1 mes"...'}
                </span>
              </div>
              <button
                type="button"
                onClick={toggleListening}
                className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10px] hover:bg-emerald-700 transition-colors shrink-0 cursor-pointer"
              >
                Detener
              </button>
            </div>
          )}

          {/* Voice Error Banner */}
          {voiceError && !isListening && (
            <div className="px-4 py-2 bg-amber-500/10 dark:bg-amber-950/30 border-t border-amber-500/30 flex items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300 animate-fade-in shrink-0">
              <span className="flex-1">{voiceError}</span>
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                className="p-1 rounded hover:bg-amber-500/20 cursor-pointer shrink-0"
                aria-label="Cerrar aviso de micrófono"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bottom Input Area */}
          <div className="p-3 bg-slate-50 dark:bg-[#101014] border-t border-slate-200/80 dark:border-[#1F1F24] shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-2"
            >
              {/* Big Voice Microphone Button */}
              <button
                type="button"
                onClick={toggleListening}
                className={`p-2.5 rounded-xl transition-all cursor-pointer shrink-0 flex items-center justify-center ${
                  isListening
                    ? 'bg-red-500 text-white animate-pulse shadow-md shadow-red-500/30'
                    : 'bg-[#c9c918] hover:bg-[#b5b514] active:bg-[#a1a110] text-slate-950 shadow-md shadow-[#c9c918]/20'
                }`}
                title={isListening ? 'Detener micrófono' : 'Hablar con comando de voz'}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {/* Text Input */}
              <input
                type="text"
                placeholder='Ej: "Renueva Netflix de Carlos por 1 mes"...'
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-[#2D2D33] bg-white dark:bg-[#1A1A1E] text-slate-900 dark:text-[#E4E4E7] focus:outline-none focus:border-[#c9c918] focus:ring-0 transition-colors"
                disabled={isLoading}
              />

              {/* Send Button */}
              <button
                type="submit"
                disabled={!inputValue.trim() || isLoading}
                className="p-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 disabled:opacity-40 hover:bg-black dark:hover:bg-slate-200 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                title="Enviar mensaje"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Modal triggered from StreamBot */}
      {whatsAppTarget && (
        <WhatsAppModal
          isOpen={!!whatsAppTarget}
          onClose={() => setWhatsAppTarget(null)}
          clientName={whatsAppTarget.client.name}
          serviceName={whatsAppTarget.sub.serviceName}
          cutDate={whatsAppTarget.sub.cutDate}
          email={whatsAppTarget.sub.email}
          password={whatsAppTarget.sub.password}
          profileName={whatsAppTarget.sub.profileName}
          pin={whatsAppTarget.sub.pin}
          phone={whatsAppTarget.client.phone}
          price={whatsAppTarget.sub.price}
          isRenewal={whatsAppTarget.isRenewal}
          renewedSubs={whatsAppTarget.allRenewedSubs}
          onSent={() =>
            markClientNotifiedToday(whatsAppTarget.client, whatsAppTarget.sub)
          }
        />
      )}

      {/* Delivery Ticket Modal triggered from StreamBot */}
      {ticketTarget && (
        <DeliveryTicketModal
          isOpen={!!ticketTarget}
          onClose={() => setTicketTarget(null)}
          client={ticketTarget.client}
          subscriptions={ticketTarget.subs}
          mode={ticketTarget.mode}
        />
      )}
    </>
  );
};
