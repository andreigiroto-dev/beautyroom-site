<script lang="ts">
  import { onMount } from "svelte";
  import { fade, fly, scale, slide } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import {
    Calendar,
    Clock,
    User,
    CreditCard,
    QrCode,
    Copy,
    Check,
    Send,
    Shield,
    Sparkles,
    ArrowRight,
    ArrowLeft,
    X,
    FileText,
    ChevronDown,
    ChevronUp,
    Search,
  } from "lucide-svelte";
  import {
    SERVICES,
    CATEGORIES,
    GOOGLE_CALENDAR_WEBHOOK_URL,
    PIX_CONFIG,
    MP_PUBLIC_KEY,
    type Service,
  } from "$lib/config";
  import { generatePixPayload } from "$lib/pix";
  import {
    isValidCPF,
    isValidEmail,
    isValidPhoneBR,
    sanitizeText,
  } from "$lib/security";

  interface OptionalLoggedUser {
    name: string;
    email: string;
    phone?: string;
    phoneFormatted?: string;
    cpf?: string;
    pointsBalance: number;
  }

  let {
    isOpen = $bindable(false),
    selectedServiceId = $bindable(""),
    loggedUser = null,
    pointsPerReward = 10,
  }: {
    isOpen: boolean;
    selectedServiceId: string;
    loggedUser?: OptionalLoggedUser | null;
    pointsPerReward?: number;
  } = $props();

  // Lista de procedimentos selecionados (permite marcar e desmarcar qualquer item, inclusive o 1º)
  let selectedServiceIds = $state<string[]>([]);
  let serviceSearch = $state("");
  let stepError = $state<string | null>(null);
  let wasOpen = false;

  function normalizeSearchText(text: string): string {
    return text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  let isSearchingServices = $derived(serviceSearch.trim().length > 0);
  let filteredCategories = $derived.by(() => {
    const q = normalizeSearchText(serviceSearch);
    if (!q) return CATEGORIES;

    return CATEGORIES.map((cat) => {
      const catMatches =
        normalizeSearchText(cat.title).includes(q) ||
        normalizeSearchText(cat.subtitle).includes(q);

      if (!cat.isExpandable) {
        const directSvc = cat.directServiceId ? SERVICES[cat.directServiceId] : null;
        const directMatches = directSvc
          ? normalizeSearchText(directSvc.name).includes(q) ||
            normalizeSearchText(directSvc.description || "").includes(q)
          : false;
        return catMatches || directMatches ? cat : null;
      }

      if (catMatches) return cat;

      const matchingServices = cat.services.filter(
        (s) =>
          normalizeSearchText(s.name).includes(q) ||
          normalizeSearchText(s.description || "").includes(q) ||
          normalizeSearchText(s.badge || "").includes(q),
      );
      if (matchingServices.length === 0) return null;
      return { ...cat, services: matchingServices };
    }).filter((cat): cat is (typeof CATEGORIES)[number] => cat !== null);
  });

  // Sincroniza o estado apenas na transição de abertura/fechamento do modal (sem loop reativo)
  $effect(() => {
    if (isOpen && !wasOpen) {
      wasOpen = true;
      currentStep = 1;
      serviceSearch = "";
      selectedTime = null;
      calendarSynced = false;
      stepError = null;
      cardMessage = null;
      cardApprovedId = null;
      clearSensitiveCardFields();

      if (selectedServiceId && Object.prototype.hasOwnProperty.call(SERVICES, selectedServiceId)) {
        selectedServiceIds = [selectedServiceId];
        expandedCategory = SERVICES[selectedServiceId].category;
      } else {
        selectedServiceIds = [];
        expandedCategory = null;
      }

      // Autopreenchimento opcional caso a cliente esteja logada no Clube Fidelidade
      if (loggedUser) {
        if (!clientName && loggedUser.name) clientName = loggedUser.name;
        if (!clientPhone && (loggedUser.phoneFormatted || loggedUser.phone)) {
          clientPhone = loggedUser.phoneFormatted || loggedUser.phone || "";
        }
        if (!clientEmail && loggedUser.email) clientEmail = loggedUser.email;
        if (!clientCpf && loggedUser.cpf) {
          const d = loggedUser.cpf.replace(/\D/g, "").slice(0, 11);
          clientCpf =
            d.length === 11
              ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
              : d;
        }
      }

      initFirstAvailableDate();
      if (typeof document !== "undefined") {
        document.body.style.overflow = "hidden";
      }
    } else if (!isOpen && wasOpen) {
      wasOpen = false;
      serviceSearch = "";
      clearSensitiveCardFields();
      if (typeof document !== "undefined") {
        document.body.style.overflow = "";
      }
    }
  });

  function clearSensitiveCardFields() {
    cardNumber = "";
    cardholderName = "";
    cardExp = "";
    cardCvv = "";
    installments = "1";
    installmentOptions = [
      { installments: 1, recommended_message: "1x (À vista no cartão)" },
    ];
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && isOpen) {
      closeModal();
    }
  }

  function toggleServiceSelection(serviceId: string) {
    if (!Object.prototype.hasOwnProperty.call(SERVICES, serviceId)) return;
    stepError = null;
    if (selectedServiceIds.includes(serviceId)) {
      selectedServiceIds = selectedServiceIds.filter((id) => id !== serviceId);
    } else {
      selectedServiceIds = [...selectedServiceIds, serviceId];
    }
    selectedServiceId = selectedServiceIds[0] || "";
    selectedTime = null;
    calendarSynced = false;
  }

  // Categoria expandida na Etapa 1 (inicia fechada para mostrar todos os botões flutuantes)
  let expandedCategory = $state<
    "cilios" | "sobrancelha" | "labios" | "combo" | null
  >(null);

  function toggleCategory(
    catId: "cilios" | "sobrancelha" | "labios" | "combo",
    isExpandable: boolean,
    directId?: string,
  ) {
    if (!isExpandable && directId) {
      toggleServiceSelection(directId);
      expandedCategory = null;
      return;
    }
    expandedCategory = expandedCategory === catId ? null : catId;
  }

  // Estado do Stepper e Formulário
  let currentStep = $state(1);
  let selectedDate = $state<Date | null>(null);
  let selectedTime = $state<string | null>(null);
  let clientName = $state("");
  let clientPhone = $state("");
  let clientEmail = $state("");
  let clientCpf = $state("");
  let clientNotes = $state("");
  let paymentMethod = $state<"pix" | "card">("pix");

  // Estado do Calendário
  let viewDate = $state(new Date());
  const MONTHS_PT = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];
  // Ordem para date.getDay() (0 = Dom .. 6 = Sáb)
  const WEEKDAYS_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  // Ordem das colunas do calendário (começa na Segunda-feira, alinhado com adjustedFirstDay)
  const CALENDAR_WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

  let canGoPrevMonth = $derived.by(() => {
    const now = new Date();
    const viewYear = viewDate.getFullYear();
    const viewMonth = viewDate.getMonth();
    return (
      viewYear > now.getFullYear() ||
      (viewYear === now.getFullYear() && viewMonth > now.getMonth())
    );
  });

  // Horários dinâmicos conforme o mês escolhido:
  // Dezembro: das 08h00 às 20h00 (intervalos de 30min)
  // Demais meses (Janeiro em diante): das 09h00 às 17h30 (intervalos de 30min)
  function getAvailableHoursForDate(date: Date | null): string[] {
    const isDecember = date ? date.getMonth() === 11 : new Date().getMonth() === 11;
    const startHour = isDecember ? 8 : 9;
    const endMinutesMax = isDecember ? 20 * 60 : 17 * 60 + 30;

    const slots: string[] = [];
    for (let m = startHour * 60; m <= endMinutesMax; m += 30) {
      const h = Math.floor(m / 60);
      const min = m % 60;
      slots.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
    }
    return slots;
  }

  // Calcula o horário de término previsto baseado na soma das durações
  function getSlotEndTime(startHour: string): string {
    const parts = startHour.split(":");
    const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const endMin = startMin + Math.max(totalDurationMinutes, 30);
    const h = Math.floor(endMin / 60);
    const m = endMin % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  // Separa os horários em Manhã (antes das 12h) e Tarde/Noite (12h em diante)
  function groupSlotsByPeriod(hours: string[]) {
    const morning: string[] = [];
    const afternoon: string[] = [];
    hours.forEach((h) => {
      const hourNum = parseInt(h.split(":")[0], 10);
      if (hourNum < 12) {
        morning.push(h);
      } else {
        afternoon.push(h);
      }
    });
    return { morning, afternoon };
  }

  type LocalBookedEntry =
    | string
    | { date: string; startMin: number; endMin: number };

  let bookedSlots = $state<LocalBookedEntry[]>([]);

  // Estado do Cartão / Mercado Pago
  let cardNumber = $state("");
  let cardholderName = $state("");
  let cardExp = $state("");
  let cardCvv = $state("");
  let installments = $state("1");
  let installmentOptions = $state<
    Array<{ installments: number; recommended_message: string }>
  >([{ installments: 1, recommended_message: "1x (À vista no cartão)" }]);
  let isProcessingCard = $state(false);
  let cardMessage = $state<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  let cardApprovedId = $state<string | null>(null);
  let mpInstance: any = null;

  // PIX State
  let pixPayload = $state("");
  let isCopied = $state(false);
  let qrLoading = $state(true);

  // Live Google Calendar busy slots com proteção contra race condition
  let liveBusySlots = $state<
    Array<{ startMinutes: number; endMinutes: number; allDay: boolean }>
  >([]);
  let isFetchingLiveSlots = $state(false);
  let liveSlotsFetchToken = 0;

  async function fetchLiveGoogleSlots(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const isoDate = `${year}-${month}-${day}`;

    const requestToken = ++liveSlotsFetchToken;
    isFetchingLiveSlots = true;
    liveBusySlots = [];

    try {
      const res = await fetch(
        `${GOOGLE_CALENDAR_WEBHOOK_URL}?action=getBusySlots&date=${encodeURIComponent(isoDate)}`,
      );
      const data = await res.json();
      if (requestToken !== liveSlotsFetchToken) return; // Ignora resposta antiga
      if (data && data.status === "success" && Array.isArray(data.busySlots)) {
        liveBusySlots = data.busySlots;
      } else {
        liveBusySlots = [];
      }
    } catch {
      if (requestToken === liveSlotsFetchToken) {
        liveBusySlots = [];
      }
    } finally {
      if (requestToken === liveSlotsFetchToken) {
        isFetchingLiveSlots = false;
      }
    }
  }

  // Verifica se o horário já passou (quando a data selecionada é hoje)
  function isSlotPastToday(hour: string): boolean {
    if (!selectedDate) return false;
    const now = new Date();
    const isToday =
      selectedDate.getFullYear() === now.getFullYear() &&
      selectedDate.getMonth() === now.getMonth() &&
      selectedDate.getDate() === now.getDate();
    if (!isToday) return false;

    const parts = hour.split(":");
    const slotStartMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    // Exige antecedência mínima de 30 minutos para o mesmo dia
    return slotStartMin <= nowMin + 30;
  }

  // Verifica colisão com reservas locais já salvas no navegador
  function isSlotLocallyBooked(hour: string, datePrefix: string): boolean {
    const parts = hour.split(":");
    const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const endMin = startMin + Math.max(totalDurationMinutes, 30);

    return bookedSlots.some((entry) => {
      if (typeof entry === "string") {
        return entry === `${datePrefix}_${hour}`;
      }
      if (entry && entry.date === datePrefix) {
        return startMin < entry.endMin && endMin > entry.startMin;
      }
      return false;
    });
  }

  // Verifica se o slot de horário colide com a Google Agenda ou passa do horário de fechamento
  function isSlotGoogleBusy(hour: string): boolean {
    const parts = hour.split(":");
    const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const endMin = startMin + Math.max(totalDurationMinutes, 30);

    // Não permite agendar se a finalização passar do horário máximo de atendimento
    const isDecember = selectedDate ? selectedDate.getMonth() === 11 : false;
    const closeMin = isDecember ? 20 * 60 : 17 * 60 + 30;
    if (endMin > closeMin) return true;

    if (!liveBusySlots.length) return false;

    // Colisão de intervalos de tempo: (startMin < ev.endMinutes && endMin > ev.startMinutes)
    return liveBusySlots.some((ev) => {
      if (ev.allDay) return true;
      return startMin < ev.endMinutes && endMin > ev.startMinutes;
    });
  }

  // Serviços selecionados reativos (soma de valores e tempos)
  let selectedServicesList = $derived(
    selectedServiceIds
      .map((id) => SERVICES[id])
      .filter((s): s is Service => !!s),
  );

  let priceTotal = $derived(
    selectedServicesList.reduce((acc, s) => acc + s.price, 0),
  );
  let priceSinal = $derived(
    selectedServicesList.reduce((acc, s) => acc + s.sinal, 0),
  );
  let priceBalance = $derived(Math.max(0, priceTotal - priceSinal));

  let totalDurationMinutes = $derived(
    selectedServicesList.reduce(
      (acc, s) =>
        acc +
        (s.durationMinutes || (s.durationHours ? s.durationHours * 60 : 120)),
      0,
    ),
  );

  let totalDurationFormatted = $derived.by(() => {
    const hours = Math.floor(totalDurationMinutes / 60);
    const mins = totalDurationMinutes % 60;
    if (hours > 0 && mins > 0) return `${hours}h${mins}m`;
    if (hours > 0) return `${hours}h`;
    return `${mins}m`;
  });

  let selectedServicesNames = $derived(
    selectedServicesList.map((s) => s.name).join(" + "),
  );

  onMount(() => {
    loadBookedSlots();
    if (typeof (window as any).MercadoPago !== "undefined") {
      mpInstance = new (window as any).MercadoPago(MP_PUBLIC_KEY, {
        locale: "pt-BR",
      });
    }
    return () => {
      if (typeof document !== "undefined") {
        document.body.style.overflow = "";
      }
    };
  });

  function loadBookedSlots() {
    try {
      const data = localStorage.getItem("br_booked_slots");
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) bookedSlots = parsed;
      }
    } catch {}
  }

  function saveBookedSlot(datePrefix: string, startHour: string) {
    const parts = startHour.split(":");
    const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const endMin = startMin + Math.max(totalDurationMinutes, 30);
    const entry = { date: datePrefix, startMin, endMin };

    const exists = bookedSlots.some(
      (item) =>
        typeof item !== "string" &&
        item.date === datePrefix &&
        item.startMin === startMin &&
        item.endMin === endMin,
    );

    if (!exists) {
      bookedSlots = [...bookedSlots, entry];
      try {
        localStorage.setItem("br_booked_slots", JSON.stringify(bookedSlots));
      } catch {}
    }
  }

  function initFirstAvailableDate() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    viewDate = new Date(today.getFullYear(), today.getMonth(), 1);
    selectedDate = new Date(today);
    fetchLiveGoogleSlots(selectedDate);
  }

  function closeModal() {
    isOpen = false;
    currentStep = 1;
    stepError = null;
    cardMessage = null;
    cardApprovedId = null;
    clearSensitiveCardFields();
  }

  // Máscaras de Input
  function handlePhoneInput(e: Event) {
    let val = (e.target as HTMLInputElement).value.replace(/\D/g, "");
    if (val.length > 11) val = val.substring(0, 11);
    if (val.length > 6) {
      clientPhone = `(${val.substring(0, 2)}) ${val.substring(2, 7)}-${val.substring(7)}`;
    } else if (val.length > 2) {
      clientPhone = `(${val.substring(0, 2)}) ${val.substring(2)}`;
    } else if (val.length > 0) {
      clientPhone = `(${val}`;
    } else {
      clientPhone = "";
    }
  }

  function handleCpfInput(e: Event) {
    let val = (e.target as HTMLInputElement).value.replace(/\D/g, "");
    if (val.length > 11) val = val.substring(0, 11);
    if (val.length > 9) {
      clientCpf = `${val.substring(0, 3)}.${val.substring(3, 6)}.${val.substring(6, 9)}-${val.substring(9)}`;
    } else if (val.length > 6) {
      clientCpf = `${val.substring(0, 3)}.${val.substring(3, 6)}.${val.substring(6)}`;
    } else if (val.length > 3) {
      clientCpf = `${val.substring(0, 3)}.${val.substring(3)}`;
    } else {
      clientCpf = val;
    }
  }

  async function handleCardNumberInput(e: Event) {
    let val = (e.target as HTMLInputElement).value.replace(/\D/g, "");
    if (val.length > 16) val = val.substring(0, 16);
    cardNumber = val.replace(/(\d{4})(?=\d)/g, "$1 ");

    if (val.length >= 6 && mpInstance && priceSinal > 0) {
      try {
        const bin = val.substring(0, 6);
        const res = await mpInstance.getInstallments({
          amount: String(priceSinal.toFixed(2)),
          bin,
        });
        if (res && res[0] && res[0].payer_costs) {
          installmentOptions = res[0].payer_costs;
        }
      } catch {}
    }
  }

  function handleCardExpInput(e: Event) {
    let val = (e.target as HTMLInputElement).value.replace(/\D/g, "");
    if (val.length > 4) val = val.substring(0, 4);
    if (val.length >= 3) {
      cardExp = `${val.substring(0, 2)}/${val.substring(2)}`;
    } else {
      cardExp = val;
    }
  }

  function nextStep() {
    stepError = null;
    if (currentStep === 1) {
      if (selectedServicesList.length === 0) {
        stepError = "Selecione ao menos um procedimento para continuar.";
        return;
      }
      if (selectedDate) {
        fetchLiveGoogleSlots(selectedDate);
      }
      currentStep = 2;
    } else if (currentStep === 2) {
      if (!selectedDate || !selectedTime) {
        stepError = "Por favor, selecione uma data e um horário disponível.";
        return;
      }
      if (isSlotPastToday(selectedTime) || isSlotGoogleBusy(selectedTime)) {
        selectedTime = null;
        stepError = "O horário escolhido não está mais disponível. Selecione outro.";
        return;
      }
      currentStep = 3;
    } else if (currentStep === 3) {
      const cleanName = sanitizeText(clientName, 60);
      const cleanEmail = sanitizeText(clientEmail, 100).toLowerCase();
      const cleanNotes = sanitizeText(clientNotes, 200);

      if (cleanName.length < 3) {
        stepError = "Por favor, preencha o seu nome completo (mínimo 3 caracteres).";
        return;
      }
      if (!isValidPhoneBR(clientPhone)) {
        stepError = "Por favor, informe um número de WhatsApp válido com DDD.";
        return;
      }
      if (!isValidEmail(cleanEmail)) {
        stepError = "Por favor, informe um e-mail válido para envio do comprovante.";
        return;
      }
      if (!isValidCPF(clientCpf)) {
        stepError = "Por favor, informe um CPF válido.";
        return;
      }

      clientName = cleanName;
      clientEmail = cleanEmail;
      clientNotes = cleanNotes;

      setupPixData();
      currentStep = 4;
    }
  }

  function prevStep() {
    stepError = null;
    if (currentStep > 1) currentStep--;
  }

  function setupPixData() {
    const txid = `SINAL${Date.now().toString().slice(-6)}`;
    pixPayload = generatePixPayload({
      key: PIX_CONFIG.key,
      name: PIX_CONFIG.name,
      city: PIX_CONFIG.city,
      amount: priceSinal,
      txid,
    });
    qrLoading = true;
    syncWithGoogleCalendar();
  }

  function copyPix() {
    if (!pixPayload) return;
    navigator.clipboard.writeText(pixPayload).then(() => {
      isCopied = true;
      setTimeout(() => (isCopied = false), 2500);
    });
  }

  let calendarSynced = false;
  let lastSyncTimestamp = 0;
  function syncWithGoogleCalendar() {
    const now = Date.now();
    if (
      calendarSynced ||
      !selectedDate ||
      !selectedTime ||
      selectedServicesList.length === 0 ||
      now - lastSyncTimestamp < 8000
    ) {
      return;
    }
    lastSyncTimestamp = now;
    const d = selectedDate;
    const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    const payload = {
      date: isoDate,
      time: selectedTime,
      durationHours: (totalDurationMinutes / 60).toFixed(2),
      serviceName: sanitizeText(selectedServicesNames, 160),
      clientName: sanitizeText(clientName, 60),
      clientPhone: clientPhone.replace(/[^\d()\-\s]/g, "").slice(0, 16),
      clientNotes: sanitizeText(clientNotes, 200),
      priceTotal: priceTotal.toFixed(2).replace(".", ","),
      sinalValue: priceSinal.toFixed(2).replace(".", ","),
      balanceValue: priceBalance.toFixed(2).replace(".", ","),
    };

    const chosenTime = selectedTime;
    const isCardConfirmed = Boolean(cardApprovedId);
    fetch(GOOGLE_CALENDAR_WEBHOOK_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })
      .then(() => {
        calendarSynced = true;
        saveBookedSlot(isoDate, chosenTime);
      })
      .catch(() => {});

    // Salva também no banco para exibição na área da cliente (/conta) — fire-and-forget
    fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: isoDate,
        time: chosenTime,
        serviceIds: selectedServiceIds,
        clientName: sanitizeText(clientName, 80),
        clientPhone,
        clientEmail,
        notes: sanitizeText(clientNotes, 200),
        paymentMethod: isCardConfirmed ? "card" : "pix",
        paymentStatus: isCardConfirmed ? "confirmed" : "pending_pix",
      }),
    }).catch(() => {});
  }

  async function processCard() {
    if (isProcessingCard || cardApprovedId) return;
    isProcessingCard = true;
    cardMessage = null;

    try {
      if (!mpInstance && typeof (window as any).MercadoPago !== "undefined") {
        mpInstance = new (window as any).MercadoPago(MP_PUBLIC_KEY, {
          locale: "pt-BR",
        });
      }
      if (!mpInstance) {
        throw new Error("Serviço de pagamento indisponível. Recarregue a página ou utilize PIX.");
      }

      const rawNum = cardNumber.replace(/\D/g, "");
      const [expM, expYRaw] = cardExp.split("/");
      const expY = expYRaw?.length === 2 ? `20${expYRaw}` : expYRaw;
      const cleanCardholder = sanitizeText(cardholderName, 60);
      const cleanCvv = cardCvv.replace(/\D/g, "");

      if (
        rawNum.length < 13 ||
        cleanCardholder.length < 3 ||
        !expM ||
        Number(expM) < 1 ||
        Number(expM) > 12 ||
        !expY ||
        cleanCvv.length < 3
      ) {
        throw new Error("Verifique os dados do cartão preenchidos.");
      }

      let paymentMethodId = null;
      let issuerId = null;
      const bin = rawNum.substring(0, 6);
      const pMethods = await mpInstance.getPaymentMethods({ bin });
      if (pMethods?.results?.length > 0)
        paymentMethodId = pMethods.results[0].id;
      if (paymentMethodId) {
        const issuers = await mpInstance.getIssuers({ paymentMethodId, bin });
        if (issuers?.length > 0) issuerId = issuers[0].id;
      }

      const tokenRes = await mpInstance.createCardToken({
        cardNumber: rawNum,
        cardholderName: cleanCardholder,
        cardExpirationMonth: expM.padStart(2, "0"),
        cardExpirationYear: expY,
        securityCode: cleanCvv,
        identificationType: "CPF",
        identificationNumber: clientCpf.replace(/\D/g, ""),
      });

      // Limpa CVV e número do cartão imediatamente após tokenização (boas práticas PCI-DSS)
      cardCvv = "";
      cardNumber = "";

      if (!tokenRes?.id)
        throw new Error("Não foi possível validar os dados do cartão.");

      const deviceId =
        typeof window !== "undefined" && typeof (window as any).MP_DEVICE_SESSION_ID === "string"
          ? (window as any).MP_DEVICE_SESSION_ID
          : undefined;

      const res = await fetch("/api/process_payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMethod: "card",
          serviceIds: selectedServiceIds,
          token: tokenRes.id,
          installments: Math.min(12, Math.max(1, Number(installments) || 1)),
          paymentMethodId,
          issuerId,
          deviceId,
          payer: {
            email: clientEmail,
            firstName: clientName.split(" ")[0],
            lastName: clientName.split(" ").slice(1).join(" ") || "Beauty Room",
            identification: {
              type: "CPF",
              number: clientCpf.replace(/\D/g, ""),
            },
          },
        }),
      });

      const data = await res.json();
      if (
        res.ok &&
        (data.status === "approved" || data.status === "in_process")
      ) {
        cardApprovedId = String(data.id);
        cardMessage = {
          type: "success",
          text: "✓ Pagamento do sinal aprovado com sucesso!",
        };
        clearSensitiveCardFields();
        syncWithGoogleCalendar();
      } else {
        throw new Error(data.error || "Pagamento recusado pelo banco emissor.");
      }
    } catch (err: any) {
      cardMessage = {
        type: "error",
        text: `❌ ${err.message || "Erro ao processar cartão."}`,
      };
    } finally {
      isProcessingCard = false;
    }
  }

  let formattedDateStr = $derived(
    selectedDate
      ? `${String(selectedDate.getDate()).padStart(2, "0")}/${String(selectedDate.getMonth() + 1).padStart(2, "0")}/${selectedDate.getFullYear()}`
      : "",
  );

  let bookingVoucherUrl = $derived.by(() => {
    const id = cardApprovedId || `BR-${Date.now().toString().slice(-6)}`;
    const params = new URLSearchParams({
      servico: selectedServiceIds.join(","),
      cliente: clientName,
      data: formattedDateStr,
      hora: selectedTime || "",
      pagamento: paymentMethod,
    });
    return `/comprovante/${id}?${params.toString()}`;
  });

  let pixWhatsAppUrl = $derived.by(() => {
    const text = [
      "Olá! Realizei o agendamento no site da Beauty Room:",
      "",
      `• *Procedimento(s):* ${selectedServicesNames}`,
      `• *Duração Estimada:* ${totalDurationFormatted}`,
      `• *Data e Horário:* ${formattedDateStr} às ${selectedTime}`,
      `• *Cliente:* ${clientName}`,
      `• *WhatsApp:* ${clientPhone}`,
      clientNotes ? `• *Observação:* ${clientNotes}` : "",
      "",
      `• *Valor Total:* R$ ${priceTotal.toFixed(2).replace(".", ",")}`,
      `• *Sinal de 30%:* R$ ${priceSinal.toFixed(2).replace(".", ",")} (Pago via PIX)`,
      `• *Saldo no atendimento:* R$ ${priceBalance.toFixed(2).replace(".", ",")}`,
      "",
      "Estou enviando o comprovante do sinal aqui para confirmar meu horário!",
    ]
      .filter(Boolean)
      .join("\n");
    return `https://api.whatsapp.com/send?phone=${PIX_CONFIG.whatsappPhone}&text=${encodeURIComponent(text)}`;
  });

  let cardWhatsAppUrl = $derived.by(() => {
    const text = [
      "Olá, Thais! Acabei de pagar o sinal pelo cartão de crédito na Beauty Room.",
      "",
      `*Cliente:* ${clientName}`,
      `*Procedimento(s):* ${selectedServicesNames}`,
      `*Duração Estimada:* ${totalDurationFormatted}`,
      `*Data:* ${formattedDateStr} às ${selectedTime}`,
      `*Valor Total:* R$ ${priceTotal.toFixed(2).replace(".", ",")}`,
      `*Sinal Pago no Cartão:* R$ ${priceSinal.toFixed(2).replace(".", ",")} (ID: ${cardApprovedId || "MP"})`,
      `*Saldo a pagar no dia:* R$ ${priceBalance.toFixed(2).replace(".", ",")}`,
      "",
      "Poderia me confirmar o agendamento? Aguardo as orientações!",
    ].join("\n");
    return `https://api.whatsapp.com/send?phone=${PIX_CONFIG.whatsappPhone}&text=${encodeURIComponent(text)}`;
  });

  let calendarDays = $derived.by(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const adjustedFirstDay = firstDayIndex === 0 ? 6 : firstDayIndex - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days: Array<{
      day: number;
      date: Date;
      isPast: boolean;
      isClosed: boolean;
      isSelected: boolean;
    }> = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      const isPast = d < today;
      // Aberto todos os dias (inclusive segundas e domingos)
      const isClosed = false;
      const isSelected =
        !!selectedDate && d.toDateString() === selectedDate.toDateString();
      days.push({ day, date: d, isPast, isClosed, isSelected });
    }
    return { adjustedFirstDay, days };
  });
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if isOpen}
  <div
    class="booking-modal open"
    role="dialog"
    aria-modal="true"
    transition:fade={{ duration: 250 }}
  >
    <button
      type="button"
      class="booking-backdrop"
      onclick={closeModal}
      aria-label="Fechar"
    ></button>
    <div
      class="booking-dialog"
      transition:scale={{ start: 0.96, duration: 300 }}
    >
      <button class="booking-close" onclick={closeModal} aria-label="Fechar">
        <X size={18} />
      </button>

      <!-- Header & Stepper -->
      <div class="booking-header">
        <div class="booking-kicker">BEAUTY ROOM · AGENDAMENTO ONLINE</div>
        <h2>Reserve seu <em>horário</em></h2>
        <p>
          Garanta seu atendimento de forma rápida com confirmação de horário e
          sinal de 30%.
        </p>

        <div class="booking-stepper">
          <div
            class="step-node {currentStep === 1 ? 'active' : ''} {currentStep >
            1
              ? 'completed'
              : ''}"
          >
            <span class="step-num">{currentStep > 1 ? "✓" : "1"}</span>
            <span class="step-label">Procedimento</span>
          </div>
          <div class="step-track"></div>
          <div
            class="step-node {currentStep === 2 ? 'active' : ''} {currentStep >
            2
              ? 'completed'
              : ''}"
          >
            <span class="step-num">{currentStep > 2 ? "✓" : "2"}</span>
            <span class="step-label">Google Agenda</span>
          </div>
          <div class="step-track"></div>
          <div
            class="step-node {currentStep === 3 ? 'active' : ''} {currentStep >
            3
              ? 'completed'
              : ''}"
          >
            <span class="step-num">{currentStep > 3 ? "✓" : "3"}</span>
            <span class="step-label">Seus Dados</span>
          </div>
          <div class="step-track"></div>
          <div class="step-node {currentStep === 4 ? 'active' : ''}">
            <span class="step-num">4</span>
            <span class="step-label">Sinal (30%)</span>
          </div>
        </div>
      </div>

      <!-- Corpo do Modal com Animações Svelte -->
      <div class="booking-body">
        {#if stepError}
          <div class="step-error-banner" role="alert">
            <span>⚠️ {stepError}</span>
            <button
              type="button"
              class="step-error-close"
              onclick={() => (stepError = null)}
              aria-label="Fechar aviso"
            >×</button>
          </div>
        {/if}

        <!-- ETAPA 1: Procedimentos Organizados por Categorias Interativas -->
        {#if currentStep === 1}
          <div class="booking-step" in:fly={{ x: 20, duration: 280 }}>
            <div class="step-intro step-intro-row">
              <div class="step-intro-text">
                <h3>1. Escolha a categoria e o procedimento</h3>
                <p>
                  Toque nas categorias para expandir os procedimentos e selecione
                  o serviço desejado.
                </p>
              </div>
              <div class="service-search-box">
                <span class="service-search-icon" aria-hidden="true">
                  <Search size={15} />
                </span>
                <input
                  type="search"
                  class="service-search-input"
                  bind:value={serviceSearch}
                  placeholder="Buscar procedimento..."
                  aria-label="Pesquisar procedimento"
                  autocomplete="off"
                />
                {#if serviceSearch}
                  <button
                    type="button"
                    class="service-search-clear"
                    onclick={() => (serviceSearch = "")}
                    aria-label="Limpar busca"
                  >
                    <X size={13} />
                  </button>
                {/if}
              </div>
            </div>

            <!-- Grade dos 4 Botões Flutuantes Principais -->
            <div class="categories-accordion-list">
              {#if filteredCategories.length === 0}
                <div class="service-search-empty">
                  <p>
                    Nenhum procedimento encontrado para <strong>"{serviceSearch.trim()}"</strong>.
                  </p>
                  <button
                    type="button"
                    class="service-search-reset-btn"
                    onclick={() => (serviceSearch = "")}
                  >
                    Limpar busca
                  </button>
                </div>
              {/if}
              {#each filteredCategories as cat (cat.id)}
                {@const isCombo = !cat.isExpandable}
                {@const isExpanded = isSearchingServices ? cat.isExpandable : expandedCategory === cat.id}
                {@const isSelectedDirect =
                  isCombo && cat.directServiceId && selectedServiceIds.includes(cat.directServiceId)}
                {@const hasSelectedChild = cat.services.some(
                  (s) => selectedServiceIds.includes(s.id),
                )}

                <div
                  class="category-block {isExpanded ? 'expanded' : ''} {isCombo
                    ? 'combo-block'
                    : ''} {isSelectedDirect || hasSelectedChild
                    ? 'has-selection'
                    : ''}"
                >
                  <!-- Botão Flutuante Interativo -->
                  <button
                    type="button"
                    class="category-float-btn {isSelectedDirect
                      ? 'selected-combo'
                      : ''}"
                    onclick={() =>
                      toggleCategory(
                        cat.id,
                        cat.isExpandable,
                        cat.directServiceId,
                      )}
                  >
                    <div class="cat-btn-left">
                      <span class="cat-icon-badge">{cat.icon}</span>
                      <div class="cat-info">
                        <div class="cat-title-row">
                          <h4 class="cat-title">{cat.title}</h4>
                        </div>
                        <span class="cat-sub">{cat.subtitle}</span>
                      </div>
                    </div>

                    <div class="cat-btn-right">
                      {#if isCombo}
                        <div class="combo-direct-price">
                          <span class="combo-pill">SELEÇÃO DIRETA</span>
                          <span class="combo-price-val">R$ 180</span>
                          <span class="combo-sinal-tag">Sinal R$ 54</span>
                        </div>
                      {:else}
                        <div class="cat-toggle-action">
                          <span class="cat-count-pill"
                            >{cat.services.length} {cat.services.length === 1 ? "opção" : "opções"}</span
                          >
                          <span class="cat-chevron">
                            {#if isExpanded}
                              <ChevronUp size={16} />
                            {:else}
                              <ChevronDown size={16} />
                            {/if}
                          </span>
                        </div>
                      {/if}
                    </div>
                  </button>

                  <!-- Painel Expansível dos Procedimentos com transição suave -->
                  {#if isExpanded && cat.isExpandable}
                    <div
                      class="category-items-panel"
                      transition:slide={{ duration: 320, easing: cubicOut }}
                    >
                      <div class="category-items-grid">
                        {#each cat.services as service}
                          {@const isSelected = selectedServiceIds.includes(service.id)}
                          <div
                            class="service-item-card {isSelected
                              ? 'selected'
                              : ''}"
                            role="button"
                            tabindex="0"
                            onclick={() => toggleServiceSelection(service.id)}
                            onkeydown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                toggleServiceSelection(service.id);
                              }
                            }}
                          >
                            <div class="item-card-inner">
                              <div class="item-card-header">
                                <div class="item-name-wrap">
                                  <span class="item-checkbox {isSelected ? 'checked' : ''}">
                                    {isSelected ? "✓" : ""}
                                  </span>
                                  <span class="item-symbol"
                                    >{service.symbol || "✦"}</span
                                  >
                                  <span class="item-name">{service.name}</span>
                                </div>
                                {#if service.badge}
                                  <span class="item-badge">{service.badge}</span
                                  >
                                {/if}
                              </div>

                              {#if service.description}
                                <p class="item-desc">{service.description}</p>
                              {/if}

                              <div class="item-footer">
                                <span class="item-duration"
                                  ><Clock size={12} /> {service.duration}</span
                                >
                                <div class="item-pricing">
                                  <span class="item-total"
                                    >Total: <b
                                      >R$ {service.price
                                        .toFixed(2)
                                        .replace(".", ",")}</b
                                    ></span
                                  >
                                  <span class="item-sinal"
                                    >Sinal (30%): <b
                                      >R$ {service.sinal
                                        .toFixed(2)
                                        .replace(".", ",")}</b
                                    ></span
                                  >
                                </div>
                              </div>
                            </div>
                          </div>
                        {/each}
                      </div>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>

            <div class="booking-footer">
              <div class="selected-summary-indicator">
                {#if selectedServicesList.length > 0}
                  <span class="indicator-label">
                    {selectedServicesList.length > 1 ? `${selectedServicesList.length} Procedimentos:` : "Selecionado:"}
                  </span>
                  <span class="indicator-name">
                    <b>{selectedServicesNames}</b>
                    <span class="indicator-duration-badge">⏱ {totalDurationFormatted}</span>
                    (Total R$ {priceTotal.toFixed(2).replace(".", ",")})
                  </span>
                {:else}
                  <span class="indicator-label">Procedimento:</span>
                  <span class="indicator-empty">Nenhum procedimento selecionado</span>
                {/if}
              </div>
              <button
                type="button"
                class="btn-step btn-next"
                disabled={selectedServicesList.length === 0}
                onclick={nextStep}
              >
                Continuar para Data e Horário <ArrowRight size={14} />
              </button>
            </div>
          </div>
        {/if}

        <!-- ETAPA 2: Google Agenda -->
        {#if currentStep === 2}
          <div class="booking-step" in:fly={{ x: 20, duration: 280 }}>
            <div class="step-intro">
              <h3>2. Selecione a data e o horário desejado</h3>
              <p>Horários integrados com a Google Agenda oficial do estúdio.</p>
            </div>

            <div class="calendar-layout">
              <div class="cal-box">
                <div class="cal-nav">
                  <button
                    type="button"
                    disabled={!canGoPrevMonth}
                    aria-label="Mês anterior"
                    onclick={() => {
                      if (!canGoPrevMonth) return;
                      viewDate = new Date(
                        viewDate.getFullYear(),
                        viewDate.getMonth() - 1,
                        1,
                      );
                    }}>‹</button
                  >
                  <span
                    >{MONTHS_PT[viewDate.getMonth()]}
                    {viewDate.getFullYear()}</span
                  >
                  <button
                    type="button"
                    aria-label="Próximo mês"
                    onclick={() =>
                      (viewDate = new Date(
                        viewDate.getFullYear(),
                        viewDate.getMonth() + 1,
                        1,
                      ))}>›</button
                  >
                </div>

                <div class="cal-weekdays">
                  {#each CALENDAR_WEEKDAYS as wd}
                    <span>{wd}</span>
                  {/each}
                </div>

                <div class="cal-grid">
                  {#each Array(calendarDays.adjustedFirstDay) as _}
                    <div class="cal-day empty"></div>
                  {/each}
                  {#each calendarDays.days as d}
                    <button
                      type="button"
                      class="cal-day {d.isSelected ? 'selected' : ''}"
                      disabled={d.isPast || d.isClosed}
                      onclick={() => {
                        selectedDate = d.date;
                        selectedTime = null;
                        calendarSynced = false;
                        stepError = null;
                        fetchLiveGoogleSlots(d.date);
                      }}
                    >
                      {d.day}
                    </button>
                  {/each}
                </div>
              </div>

              <div class="slots-box">
                <h4>
                  <Clock
                    size={15}
                    style="vertical-align: middle; margin-right: 4px;"
                  />
                  {selectedDate
                    ? `${WEEKDAYS_PT[selectedDate.getDay()]}, ${String(selectedDate.getDate()).padStart(2, "0")}/${String(selectedDate.getMonth() + 1).padStart(2, "0")}`
                    : "Selecione uma data"}
                  {#if selectedDate}
                    <small class="slots-duration-hint">
                      · Duração total: <b>{totalDurationFormatted}</b>
                      {selectedDate.getMonth() === 11 ? " (Especial Dezembro: 08h às 20h)" : " (09h às 17h30)"}
                    </small>
                  {/if}
                </h4>

                {#if isFetchingLiveSlots}
                  <div class="slots-loading-bar">
                    ⏳ Consultando disponibilidade em tempo real...
                  </div>
                {/if}

                {#if selectedTime}
                  <div class="selected-time-banner">
                    <span class="banner-icon">✓</span>
                    <div class="banner-text">
                      <strong>Horário escolhido:</strong>
                      <span>{selectedTime} às {getSlotEndTime(selectedTime)}</span>
                      <small>({totalDurationFormatted})</small>
                    </div>
                  </div>
                {/if}

                {#if selectedDate}
                  {@const datePrefix = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}-${String(selectedDate.getDate()).padStart(2, "0")}`}
                  {@const dailyHours = getAvailableHoursForDate(selectedDate)}
                  {@const periods = groupSlotsByPeriod(dailyHours)}

                  <!-- Período da Manhã -->
                  {#if periods.morning.length > 0}
                    <div class="slot-period-group">
                      <div class="slot-period-header">
                        <span class="period-dot morning"></span>
                        <span class="period-title">Manhã</span>
                      </div>
                      <div class="slots-grid">
                        {#each periods.morning as hour}
                          {@const isPastHour = isSlotPastToday(hour)}
                          {@const isOccupied =
                            isPastHour ||
                            isSlotLocallyBooked(hour, datePrefix) ||
                            isSlotGoogleBusy(hour)}
                          {@const endTime = getSlotEndTime(hour)}
                          <button
                            type="button"
                            class="slot-btn {selectedTime === hour
                              ? 'active'
                              : ''} {isOccupied ? 'slot-occupied' : ''}"
                            disabled={isOccupied || isFetchingLiveSlots}
                            title={isPastHour
                              ? "Horário já encerrado para hoje"
                              : isOccupied
                                ? "Horário indisponível para o tempo total dos procedimentos"
                                : `Das ${hour} às ${endTime} (${totalDurationFormatted})`}
                            onclick={() => {
                              selectedTime = hour;
                              calendarSynced = false;
                              stepError = null;
                            }}
                          >
                            <span class="slot-start">{hour}</span>
                            <span class="slot-range">
                              {isPastHour ? "Indisponível" : isOccupied ? "Ocupado" : `até ${endTime}`}
                            </span>
                          </button>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <!-- Período da Tarde / Noite -->
                  {#if periods.afternoon.length > 0}
                    <div class="slot-period-group">
                      <div class="slot-period-header">
                        <span class="period-dot afternoon"></span>
                        <span class="period-title">Tarde / Noite</span>
                      </div>
                      <div class="slots-grid">
                        {#each periods.afternoon as hour}
                          {@const isPastHour = isSlotPastToday(hour)}
                          {@const isOccupied =
                            isPastHour ||
                            isSlotLocallyBooked(hour, datePrefix) ||
                            isSlotGoogleBusy(hour)}
                          {@const endTime = getSlotEndTime(hour)}
                          <button
                            type="button"
                            class="slot-btn {selectedTime === hour
                              ? 'active'
                              : ''} {isOccupied ? 'slot-occupied' : ''}"
                            disabled={isOccupied || isFetchingLiveSlots}
                            title={isPastHour
                              ? "Horário já encerrado para hoje"
                              : isOccupied
                                ? "Horário indisponível para o tempo total dos procedimentos"
                                : `Das ${hour} às ${endTime} (${totalDurationFormatted})`}
                            onclick={() => {
                              selectedTime = hour;
                              calendarSynced = false;
                              stepError = null;
                            }}
                          >
                            <span class="slot-start">{hour}</span>
                            <span class="slot-range">
                              {isPastHour ? "Indisponível" : isOccupied ? "Ocupado" : `até ${endTime}`}
                            </span>
                          </button>
                        {/each}
                      </div>
                    </div>
                  {/if}
                {:else}
                  <p class="no-date-selected">Selecione um dia no calendário ao lado para ver os horários livres.</p>
                {/if}
              </div>
            </div>

            <div class="booking-footer">
              <button
                type="button"
                class="btn-step btn-prev"
                onclick={prevStep}
              >
                <ArrowLeft size={14} /> Voltar
              </button>
              <button
                type="button"
                class="btn-step btn-next"
                disabled={!selectedTime}
                onclick={nextStep}
              >
                Continuar para Seus Dados <ArrowRight size={14} />
              </button>
            </div>
          </div>
        {/if}

        <!-- ETAPA 3: Dados de Contato -->
        {#if currentStep === 3}
          <div class="booking-step" in:fly={{ x: 20, duration: 280 }}>
            <div class="step-intro">
              <h3>3. Informe seus dados de contato</h3>
              <p>
                Seus dados são usados exclusivamente para confirmação do horário
                e envio do comprovante.
              </p>
            </div>

            {#if loggedUser}
              <div class="loyalty-step-note logged">
                ✦ Logada no <strong>Clube Fidelidade</strong> ({loggedUser.pointsBalance}/{pointsPerReward} pts) — seus dados foram preenchidos automaticamente.
              </div>
            {:else}
              <div class="loyalty-step-note">
                ✦ <span>Cadastro <strong>opcional</strong>:</span> agende normalmente abaixo ou
                <a href="/conta" target="_blank" rel="noopener noreferrer">
                  entre no Clube Fidelidade
                </a>
                para acumular pontos.
              </div>
            {/if}

            <form
              class="client-form"
              onsubmit={(e) => {
                e.preventDefault();
                nextStep();
              }}
            >
              <div class="form-grid">
                <div class="form-field">
                  <label for="clientName">Seu nome completo *</label>
                  <input
                    type="text"
                    id="clientName"
                    bind:value={clientName}
                    placeholder="Ex: Mariana Silva"
                    maxlength="60"
                    autocomplete="name"
                    required
                  />
                </div>
                <div class="form-field">
                  <label for="clientPhone">Seu WhatsApp *</label>
                  <input
                    type="tel"
                    id="clientPhone"
                    value={clientPhone}
                    oninput={handlePhoneInput}
                    placeholder="(11) 98481-4153"
                    maxlength="15"
                    inputmode="tel"
                    autocomplete="tel"
                    required
                  />
                </div>
              </div>

              <div class="form-grid">
                <div class="form-field">
                  <label for="clientEmail"
                    >Seu E-mail * <small>(para envio do comprovante)</small
                    ></label
                  >
                  <input
                    type="email"
                    id="clientEmail"
                    bind:value={clientEmail}
                    placeholder="mariana@exemplo.com"
                    maxlength="100"
                    autocomplete="email"
                    required
                  />
                </div>
                <div class="form-field">
                  <label for="clientCpf"
                    >Seu CPF * <small>(exigido pelo banco)</small></label
                  >
                  <input
                    type="text"
                    id="clientCpf"
                    value={clientCpf}
                    oninput={handleCpfInput}
                    placeholder="000.000.000-00"
                    maxlength="14"
                    inputmode="numeric"
                    autocomplete="off"
                    required
                  />
                </div>
              </div>

              <div class="form-field">
                <label for="clientNotes"
                  >Observações ou dúvidas (opcional)</label
                >
                <textarea
                  id="clientNotes"
                  bind:value={clientNotes}
                  rows="2"
                  maxlength="200"
                  placeholder="Ex: Primeira vez no estúdio..."></textarea>
              </div>

              <div class="sinal-box">
                <div class="sinal-icon"><Sparkles size={18} /></div>
                <div class="sinal-text">
                  <strong>Garantia com Sinal de 30%:</strong>
                  <p>
                    Solicitamos um <b>sinal de 30%</b> na próxima tela (PIX ou Cartão
                    de Crédito). O saldo restante (70%) é pago tranquilamente no
                    estúdio.
                  </p>
                </div>
              </div>

              <div class="booking-footer">
                <button
                  type="button"
                  class="btn-step btn-prev"
                  onclick={prevStep}
                >
                  <ArrowLeft size={14} /> Voltar
                </button>
                <button type="submit" class="btn-step btn-next">
                  Garantir Horário (30% de Sinal) <ArrowRight size={14} />
                </button>
              </div>
            </form>
          </div>
        {/if}

        <!-- ETAPA 4: Checkout PIX ou Cartão -->
        {#if currentStep === 4}
          <div class="booking-step" in:fly={{ x: 20, duration: 280 }}>
            <div class="step-intro">
              <h3>4. Garanta seu horário com o sinal de 30%</h3>
              <p>
                Escolha a forma de pagamento do sinal para confirmar e travar
                sua vaga.
              </p>
            </div>

            <!-- Abas PIX vs Cartão -->
            <div class="payment-tabs">
              <button
                type="button"
                class="payment-tab {paymentMethod === 'pix' ? 'active' : ''}"
                onclick={() => (paymentMethod = "pix")}
              >
                <QrCode size={18} />
                <span>Pagar com PIX</span>
                <small>Aprovação Imediata</small>
              </button>
              <button
                type="button"
                class="payment-tab {paymentMethod === 'card' ? 'active' : ''}"
                onclick={() => (paymentMethod = "card")}
              >
                <CreditCard size={18} />
                <span>Cartão de Crédito</span>
                <small>Mercado Pago</small>
              </button>
            </div>

            <!-- Resumo Financeiro -->
            <div class="resumo-box">
              <div class="resumo-line">
                <span>Procedimento(s):</span> <b>{selectedServicesNames}</b>
              </div>
              <div class="resumo-line">
                <span>Data & Horário:</span>
                <b>
                  {formattedDateStr} às {selectedTime}
                  {#if selectedTime}
                    até {getSlotEndTime(selectedTime)} ({totalDurationFormatted})
                  {/if}
                </b>
              </div>
              <div class="resumo-line">
                <span>Cliente:</span> <b>{clientName}</b>
              </div>
              <div class="resumo-line">
                <span>Google Agenda:</span>
                <b style="color: #2b7a4b;">📅 Registrado ✓</b>
              </div>
              <div class="resumo-sep"></div>
              <div class="resumo-line">
                <span>Valor Total:</span>
                <span>R$ {priceTotal.toFixed(2).replace(".", ",")}</span>
              </div>
              <div class="resumo-line highlight">
                <span>Sinal de Reserva (30%):</span>
                <b>R$ {priceSinal.toFixed(2).replace(".", ",")}</b>
              </div>
              <div class="resumo-line">
                <span>Saldo no estúdio (70%):</span>
                <span>R$ {priceBalance.toFixed(2).replace(".", ",")}</span>
              </div>
            </div>

            <!-- ABA 1: PIX -->
            {#if paymentMethod === "pix"}
              <div class="pix-view" in:fade={{ duration: 200 }}>
                <div class="qr-box">
                  <img
                    src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data={encodeURIComponent(
                      pixPayload,
                    )}"
                    alt="QR Code PIX"
                    onload={() => (qrLoading = false)}
                  />
                  <span>Aponte a câmera no app do seu banco</span>
                </div>

                <div class="copiacola-box">
                  <label for="copiacolaInput"
                    >Ou use o <b>PIX Copia e Cola</b>:</label
                  >
                  <div class="copiacola-row">
                    <input
                      id="copiacolaInput"
                      type="text"
                      readonly
                      value={pixPayload}
                    />
                    <button type="button" onclick={copyPix}>
                      {#if isCopied}
                        <Check size={14} /> Copiado!
                      {:else}
                        <Copy size={14} /> Copiar
                      {/if}
                    </button>
                  </div>
                  <small
                    >Favorecido: <b>Thais Leite Pessoa</b> · Chave:
                    <b>(11) 98481-4153</b></small
                  >
                </div>

                <div class="whatsapp-card">
                  <p>
                    Após pagar o sinal no app do seu banco, envie o comprovante
                    no WhatsApp do estúdio para validar seu agendamento:
                  </p>
                  <a
                    href={pixWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-whatsapp"
                  >
                    <Send size={15} /> Já fiz o PIX · Enviar comprovante no WhatsApp
                    ↗
                  </a>
                </div>

                <div class="voucher-link-row">
                  <a
                    href={bookingVoucherUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-voucher-view"
                  >
                    <FileText size={15} /> Ver Comprovante Online Completo
                  </a>
                </div>
              </div>
            {/if}

            <!-- ABA 2: Cartão de Crédito -->
            {#if paymentMethod === "card"}
              <div class="card-view" in:fade={{ duration: 200 }}>
                <div class="secure-tag">
                  <Shield size={14} /> Pagamento Criptografado via Mercado Pago
                </div>
                <form
                  class="card-form"
                  autocomplete="off"
                  onsubmit={(e) => {
                    e.preventDefault();
                    processCard();
                  }}
                >
                  <div class="form-field">
                    <label for="cardNum">Número do Cartão *</label>
                    <input
                      id="cardNum"
                      type="text"
                      value={cardNumber}
                      oninput={handleCardNumberInput}
                      placeholder="0000 0000 0000 0000"
                      maxlength="19"
                      inputmode="numeric"
                      autocomplete="cc-number"
                      required
                    />
                  </div>

                  <div class="form-field">
                    <label for="cardName">Nome impresso no Cartão *</label>
                    <input
                      id="cardName"
                      type="text"
                      bind:value={cardholderName}
                      placeholder="Ex: MARIANA SILVA"
                      maxlength="60"
                      autocomplete="cc-name"
                      required
                    />
                  </div>

                  <div class="form-grid">
                    <div class="form-field">
                      <label for="cardExp">Validade (MM/AA) *</label>
                      <input
                        id="cardExp"
                        type="text"
                        value={cardExp}
                        oninput={handleCardExpInput}
                        placeholder="MM/AA"
                        maxlength="5"
                        inputmode="numeric"
                        autocomplete="cc-exp"
                        required
                      />
                    </div>
                    <div class="form-field">
                      <label for="cardCvv">CVV / Cód. Segurança *</label>
                      <input
                        id="cardCvv"
                        type="password"
                        bind:value={cardCvv}
                        placeholder="123"
                        maxlength="4"
                        inputmode="numeric"
                        autocomplete="off"
                        required
                      />
                    </div>
                  </div>

                  <div class="form-field">
                    <label for="cardInstallments">Parcelas *</label>
                    <select id="cardInstallments" bind:value={installments}>
                      {#each installmentOptions as opt}
                        <option value={String(opt.installments)}
                          >{opt.recommended_message}</option
                        >
                      {/each}
                    </select>
                  </div>

                  {#if cardMessage}
                    <div class="card-msg {cardMessage.type}">
                      {cardMessage.text}
                    </div>
                  {/if}

                  {#if !cardApprovedId}
                    <button
                      type="submit"
                      class="btn-pay-card"
                      disabled={isProcessingCard}
                    >
                      {isProcessingCard
                        ? "Processando pagamento..."
                        : `Pagar Sinal de R$ ${priceSinal.toFixed(2).replace(".", ",")} no Cartão`}
                    </button>
                  {/if}
                </form>

                {#if cardApprovedId}
                  <div class="whatsapp-card" style="margin-top: 20px;">
                    <p>
                      🎉 <b>Pagamento Aprovado!</b> Clique no botão abaixo para enviar
                      os detalhes no WhatsApp do estúdio:
                    </p>
                    <a
                      href={cardWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn-whatsapp"
                    >
                      <Send size={15} /> Enviar Confirmação do Cartão no WhatsApp
                      ↗
                    </a>
                  </div>
                  <div class="voucher-link-row">
                    <a
                      href={bookingVoucherUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn-voucher-view"
                    >
                      <FileText size={15} /> Ver Comprovante Online Completo
                    </a>
                  </div>
                {/if}
              </div>
            {/if}

            <div class="booking-footer">
              <button
                type="button"
                class="btn-step btn-prev"
                onclick={prevStep}
              >
                <ArrowLeft size={14} /> Alterar dados
              </button>
              <button
                type="button"
                class="btn-step btn-close"
                onclick={closeModal}
              >
                Concluir & Fechar
              </button>
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .booking-modal {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  .booking-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(46, 31, 23, 0.75);
    backdrop-filter: blur(8px);
    border: none;
    cursor: pointer;
  }
  .booking-dialog {
    position: relative;
    width: 100%;
    max-width: 820px;
    max-height: 90vh;
    background: var(--ivory);
    border: 1px solid var(--gold-light);
    box-shadow: 0 30px 80px rgba(62, 42, 32, 0.35);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 2;
    border-radius: 8px;
  }
  .booking-close {
    position: absolute;
    top: 16px;
    right: 18px;
    width: 34px;
    height: 34px;
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 50%;
    cursor: pointer;
    display: grid;
    place-content: center;
    z-index: 10;
    color: var(--espresso);
    transition: all 0.2s;
  }
  .booking-close:hover {
    background: var(--sand);
  }

  .booking-header {
    padding: 28px 34px 20px;
    background: var(--cream);
    border-bottom: 1px solid var(--line);
  }
  .booking-kicker {
    font-size: 8.5px;
    letter-spacing: 2.8px;
    font-weight: 700;
    color: var(--brown);
    margin-bottom: 6px;
  }
  .booking-header h2 {
    font:
      500 clamp(24px, 3vw, 34px) / 1.15 "Playfair Display",
      serif;
    color: var(--espresso);
    margin: 0 0 6px;
  }
  .booking-header p {
    color: var(--muted);
    font-size: 11.5px;
    margin: 0 0 16px;
  }

  .booking-stepper {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .step-node {
    display: flex;
    align-items: center;
    gap: 8px;
    opacity: 0.5;
    transition: opacity 0.3s;
  }
  .step-node.active,
  .step-node.completed {
    opacity: 1;
  }
  .step-num {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--sand);
    color: var(--espresso);
    font-size: 10px;
    font-weight: 700;
    display: grid;
    place-content: center;
  }
  .step-node.active .step-num {
    background: var(--btn-dark-bg);
    color: var(--btn-dark-text);
    border: 1px solid var(--gold);
  }
  .step-node.completed .step-num {
    background: var(--gold);
    color: white;
  }
  .step-label {
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 1px;
    font-weight: 600;
  }
  .step-track {
    flex: 1;
    height: 1px;
    background: var(--line);
    margin: 0 10px;
  }

  .booking-body {
    padding: 24px 34px 28px;
    overflow-y: auto;
    max-height: calc(90vh - 180px);
  }
  .step-intro {
    margin-bottom: 20px;
  }
  .step-intro-row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
  .step-intro-text {
    flex: 1 1 280px;
    min-width: 0;
  }
  .step-intro h3 {
    font:
      500 18px "Playfair Display",
      serif;
    color: var(--espresso);
    margin: 0 0 4px;
  }
  .step-intro p {
    color: var(--muted);
    font-size: 11px;
    margin: 0;
  }
  .service-search-box {
    position: relative;
    flex: 0 1 270px;
    width: 100%;
    min-width: 210px;
    display: flex;
    align-items: center;
  }
  .service-search-icon {
    position: absolute;
    left: 12px;
    display: inline-flex;
    align-items: center;
    color: var(--muted);
    pointer-events: none;
  }
  .service-search-input {
    width: 100%;
    height: 38px;
    padding: 0 34px 0 36px;
    border-radius: 999px;
    border: 1px solid rgba(189, 150, 94, 0.35);
    background: var(--surface-input);
    color: var(--espresso);
    font-family: inherit;
    font-size: 12px;
    outline: none;
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .service-search-input::placeholder {
    color: var(--muted);
    opacity: 0.85;
  }
  .service-search-input:focus {
    border-color: var(--gold);
    box-shadow: 0 0 0 3px rgba(189, 150, 94, 0.14);
  }
  .service-search-input::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }
  .service-search-clear {
    position: absolute;
    right: 8px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: none;
    background: var(--sand);
    color: var(--espresso);
    display: grid;
    place-content: center;
    cursor: pointer;
    transition: background 0.15s;
  }
  .service-search-clear:hover {
    background: var(--gold-light);
  }
  .service-search-empty {
    text-align: center;
    padding: 28px 18px;
    border-radius: 14px;
    border: 1px dashed rgba(189, 150, 94, 0.45);
    background: var(--surface-soft);
    color: var(--muted);
    font-size: 12.5px;
  }
  .service-search-empty p {
    margin: 0 0 12px;
  }
  .service-search-empty strong {
    color: var(--espresso);
  }
  .service-search-reset-btn {
    padding: 7px 16px;
    border-radius: 999px;
    border: 1px solid var(--gold);
    background: transparent;
    color: var(--espresso);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.2s;
  }
  .service-search-reset-btn:hover {
    background: var(--sand);
  }
  @media (max-width: 640px) {
    .step-intro-row {
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
    }
    .step-intro-text {
      flex: none;
    }
    .service-search-box {
      flex: none;
      max-width: 100%;
    }
  }

  /* Acordeão de Categorias e Botões Flutuantes Interativos (Visual Fluido & Orgânico) */
  .categories-accordion-list {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-bottom: 24px;
  }

  .category-block {
    background: var(--surface-card);
    border: 1px solid rgba(189, 150, 94, 0.22);
    border-radius: 14px;
    overflow: hidden;
    transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
    box-shadow:
      0 6px 20px rgba(62, 42, 32, 0.04),
      0 1px 3px rgba(189, 150, 94, 0.08);
  }

  .category-block:hover {
    border-color: rgba(189, 150, 94, 0.45);
    box-shadow:
      0 10px 28px rgba(62, 42, 32, 0.07),
      0 2px 6px rgba(189, 150, 94, 0.12);
    transform: translateY(-2px);
  }

  .category-block.has-selection {
    border-color: var(--gold);
    box-shadow:
      0 8px 28px rgba(189, 150, 94, 0.22),
      0 2px 8px rgba(189, 150, 94, 0.15);
  }

  .category-block.expanded {
    border-color: rgba(189, 150, 94, 0.55);
    box-shadow:
      0 12px 36px rgba(0, 0, 0, 0.16),
      0 3px 10px rgba(189, 150, 94, 0.14);
    background: var(--surface-card);
  }

  .category-float-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 22px;
    background: transparent;
    border: none;
    cursor: pointer;
    text-align: left;
    transition: background 0.3s ease;
  }

  .category-float-btn:hover {
    background: var(--surface-soft);
  }

  .cat-btn-left {
    display: flex;
    align-items: center;
    gap: 15px;
  }

  .cat-icon-badge {
    width: 46px;
    height: 46px;
    border-radius: 50%;
    background: radial-gradient(
      circle at 30% 30%,
      var(--surface-card) 0%,
      var(--ivory) 70%,
      var(--sand) 100%
    );
    border: 1.5px solid var(--gold-light);
    display: grid;
    place-content: center;
    font-size: 21px;
    box-shadow: 0 4px 14px rgba(189, 150, 94, 0.18);
    flex-shrink: 0;
    transition:
      transform 0.3s cubic-bezier(0.16, 1, 0.3, 1),
      box-shadow 0.3s ease;
  }

  .category-block:hover .cat-icon-badge {
    transform: scale(1.06) rotate(3deg);
    box-shadow: 0 6px 18px rgba(189, 150, 94, 0.28);
  }

  .cat-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .cat-title-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .cat-title {
    font:
      600 15.5px "DM Sans",
      sans-serif;
    color: var(--espresso);
    margin: 0;
    letter-spacing: -0.2px;
  }

  .combo-pill {
    font-size: 7.5px;
    letter-spacing: 1.2px;
    font-weight: 700;
    color: #ffffff;
    background: linear-gradient(135deg, var(--gold) 0%, var(--brown) 100%);
    padding: 3px 9px;
    border-radius: 20px;
    box-shadow: 0 2px 6px rgba(189, 150, 94, 0.3);
  }

  .cat-sub {
    font-size: 11.5px;
    color: var(--muted);
  }

  .cat-btn-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .cat-toggle-action {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .cat-count-pill {
    font-size: 10px;
    color: var(--brown);
    background: rgba(189, 150, 94, 0.14);
    padding: 5px 12px;
    border-radius: 20px;
    font-weight: 600;
    letter-spacing: 0.3px;
  }

  .cat-chevron {
    color: var(--gold);
    display: flex;
    align-items: center;
    transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .category-block.expanded .cat-chevron {
    transform: rotate(180deg);
  }

  /* Combo Direto Especial com Gradiente Glow Suave */
  .combo-block {
    background: linear-gradient(
      135deg,
      var(--surface-card) 0%,
      var(--ivory) 60%,
      var(--sand) 100%
    );
    border: 1.5px dashed var(--gold);
  }

  .combo-block:hover {
    border-color: var(--espresso);
    box-shadow: 0 10px 30px rgba(189, 150, 94, 0.22);
  }

  .category-float-btn.selected-combo {
    background: rgba(189, 150, 94, 0.12);
  }

  .combo-direct-price {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }

  .combo-price-val {
    font-size: 16px;
    font-weight: 700;
    color: var(--espresso);
  }

  .combo-sinal-tag {
    font-size: 9px;
    color: var(--brown);
    background: var(--ivory);
    border: 1px solid var(--gold-light);
    padding: 2px 7px;
    border-radius: 4px;
    font-weight: 600;
  }

  /* Painel Expansível de Serviços (Fluido com Fundo Suave) */
  .category-items-panel {
    border-top: 1px solid rgba(189, 150, 94, 0.18);
    background: var(--surface-soft);
    padding: 18px 22px;
  }

  .category-items-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .service-item-card {
    cursor: pointer;
    display: block;
  }

  .item-card-inner {
    background: var(--surface-card);
    border: 1px solid rgba(62, 42, 32, 0.1);
    border-radius: 10px;
    padding: 15px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 115px;
    transition: all 0.28s cubic-bezier(0.16, 1, 0.3, 1);
    box-shadow: 0 2px 8px rgba(62, 42, 32, 0.03);
  }

  .service-item-card:hover .item-card-inner {
    border-color: var(--gold-light);
    transform: translateY(-2px);
    box-shadow: 0 6px 18px rgba(62, 42, 32, 0.06);
  }

  .service-item-card.selected .item-card-inner {
    border-color: var(--gold);
    box-shadow: 0 6px 20px rgba(189, 150, 94, 0.25);
    background: var(--sand);
  }

  .item-card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 6px;
  }

  .item-name-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .item-checkbox {
    width: 16px;
    height: 16px;
    border: 1.5px solid var(--gold);
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    color: white;
    background: transparent;
    transition: all 0.2s ease;
    flex-shrink: 0;
  }

  .item-checkbox.checked {
    background: var(--gold);
  }

  .slots-duration-hint {
    display: block;
    font-size: 11px;
    font-weight: normal;
    color: var(--brown);
    margin-top: 4px;
  }

  .indicator-duration-badge {
    background: rgba(189, 150, 94, 0.15);
    color: var(--espresso);
    padding: 2px 7px;
    border-radius: 12px;
    font-size: 11px;
    font-weight: 600;
    margin: 0 4px;
    display: inline-block;
  }

  .item-symbol {
    font-size: 13px;
  }

  .item-name {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--espresso);
    line-height: 1.25;
  }

  .item-badge {
    font-size: 7.5px;
    letter-spacing: 1px;
    font-weight: 700;
    color: var(--gold);
    background: rgba(189, 150, 94, 0.1);
    padding: 2px 6px;
    border-radius: 4px;
    white-space: nowrap;
  }

  .item-desc {
    font-size: 10px;
    color: var(--muted);
    line-height: 1.45;
    margin: 0 0 10px;
  }

  .item-footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-top: 1px dashed rgba(62, 42, 32, 0.12);
    padding-top: 8px;
  }

  .item-duration {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 9.5px;
    color: var(--muted);
  }

  .item-pricing {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }

  .item-total {
    font-size: 11.5px;
    color: var(--espresso);
  }

  .item-sinal {
    font-size: 9.5px;
    background: rgba(189, 150, 94, 0.16);
    color: var(--espresso);
    border: 1px solid rgba(189, 150, 94, 0.35);
    padding: 2px 7px;
    border-radius: 4px;
  }

  .item-sinal b {
    color: var(--gold);
  }

  .selected-summary-indicator {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--muted);
  }

  .selected-summary-indicator b {
    color: var(--espresso);
  }

  @media (max-width: 768px) {
    .category-items-grid {
      grid-template-columns: 1fr;
    }
    .category-float-btn {
      padding: 14px 16px;
      gap: 10px;
    }
    .cat-btn-left {
      gap: 12px;
      flex: 1;
      min-width: 0;
    }
    .cat-icon-badge {
      width: 38px;
      height: 38px;
      font-size: 18px;
    }
    .cat-title {
      font-size: 13.5px;
    }
    .cat-count-pill {
      display: none;
    }
    .combo-pill {
      display: inline-block;
      font-size: 7px;
      padding: 2px 6px;
    }
    .cat-title-row {
      flex-wrap: wrap;
      gap: 6px;
    }
    .combo-direct-price {
      flex-shrink: 0;
      margin-left: 8px;
    }
    .combo-price-val {
      font-size: 14.5px;
    }
    .combo-sinal-tag {
      font-size: 8.5px;
      padding: 2px 5px;
      white-space: nowrap;
    }
  }

  /* Calendário */
  .calendar-layout {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 20px;
    margin-bottom: 20px;
  }
  .cal-box {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 16px;
  }
  .cal-nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    font-weight: 600;
    color: var(--espresso);
  }
  .cal-nav button {
    background: none;
    border: 1px solid var(--line);
    color: var(--espresso);
    width: 28px;
    height: 28px;
    border-radius: 4px;
    cursor: pointer;
  }
  .cal-weekdays {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    text-align: center;
    font-size: 10px;
    color: var(--muted);
    margin-bottom: 8px;
  }
  .cal-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
  }
  .cal-day {
    height: 34px;
    border: 1px solid transparent;
    background: none;
    border-radius: 4px;
    font-size: 12px;
    cursor: pointer;
    color: var(--espresso);
  }
  .cal-day:hover:not(:disabled) {
    border-color: var(--gold);
  }
  .cal-day.selected {
    background: var(--btn-dark-bg);
    color: var(--btn-dark-text);
    font-weight: 700;
  }
  .cal-day:disabled {
    color: var(--muted);
    opacity: 0.35;
    cursor: not-allowed;
  }

  .slots-box {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 16px;
    max-height: 440px;
    overflow-y: auto;
  }
  .slots-box h4 {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--espresso);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
  }

  .selected-time-banner {
    background: rgba(189, 150, 94, 0.12);
    border: 1px solid var(--gold);
    border-radius: 6px;
    padding: 10px 12px;
    margin-bottom: 14px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .banner-icon {
    width: 20px;
    height: 20px;
    background: var(--gold);
    color: white;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: bold;
    flex-shrink: 0;
  }
  .banner-text {
    font-size: 12px;
    color: var(--espresso);
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .banner-text strong {
    color: var(--espresso);
  }
  .banner-text span {
    font-weight: 700;
    color: var(--gold);
  }
  .banner-text small {
    color: var(--muted);
  }

  .slot-period-group {
    margin-bottom: 14px;
  }
  .slot-period-header {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;
  }
  .period-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
  .period-dot.morning {
    background: #e69d24;
  }
  .period-dot.afternoon {
    background: #8e44ad;
  }
  .period-title {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--espresso);
    opacity: 0.8;
  }

  .slots-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .slot-btn {
    padding: 8px 10px;
    border: 1px solid var(--line);
    background: var(--ivory);
    border-radius: 6px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    transition: all 0.2s ease;
  }
  .slot-btn:hover:not(:disabled) {
    border-color: var(--gold);
    background: var(--surface-card);
    transform: translateY(-1px);
  }
  .slot-start {
    font-size: 12.5px;
    font-weight: 700;
    color: var(--espresso);
  }
  .slot-range {
    font-size: 9.5px;
    color: var(--brown);
    opacity: 0.85;
  }
  .slot-btn.active {
    background: var(--btn-dark-bg);
    border-color: var(--btn-dark-bg);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
  }
  .slot-btn.active .slot-start {
    color: var(--btn-dark-text);
  }
  .slot-btn.active .slot-range {
    color: var(--btn-dark-text);
    opacity: 0.88;
  }
  .slot-btn.slot-occupied,
  .slot-btn:disabled {
    background: var(--sand) !important;
    border-color: rgba(62, 42, 32, 0.08) !important;
    cursor: not-allowed !important;
    opacity: 0.55;
    box-shadow: none;
    transform: none;
  }
  .slot-btn.slot-occupied .slot-start,
  .slot-btn:disabled .slot-start {
    color: #a89f92 !important;
    text-decoration: line-through;
  }
  .slot-btn.slot-occupied .slot-range,
  .slot-btn:disabled .slot-range {
    color: #c0392b !important;
    font-weight: 600;
  }
  .no-date-selected {
    font-size: 12px;
    color: var(--muted);
    text-align: center;
    padding: 24px 0;
  }

  .step-error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: rgba(200, 35, 51, 0.08);
    border: 1px solid rgba(200, 35, 51, 0.28);
    color: #9e1b28;
    border-radius: 8px;
    padding: 10px 14px;
    margin-bottom: 16px;
    font-size: 12px;
    font-weight: 500;
  }

  .step-error-close {
    background: none;
    border: none;
    color: inherit;
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    padding: 0 4px;
  }

  .slots-loading-bar {
    font-size: 11.5px;
    color: var(--brown);
    background: rgba(189, 150, 94, 0.12);
    border: 1px dashed rgba(189, 150, 94, 0.45);
    border-radius: 6px;
    padding: 8px 12px;
    margin-bottom: 12px;
    text-align: center;
  }

  .indicator-empty {
    font-size: 12px;
    color: var(--muted);
    font-style: italic;
  }

  .cal-nav button:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  /* Formulário de Contato */
  .form-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-bottom: 14px;
  }
  .form-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 12px;
  }
  .form-field label {
    font-size: 11px;
    font-weight: 600;
    color: var(--espresso);
  }
  .form-field input,
  .form-field textarea,
  .form-field select {
    padding: 10px 14px;
    border: 1px solid var(--line);
    border-radius: 6px;
    font-family: inherit;
    font-size: 13px;
    background: var(--surface-input);
    color: var(--ink);
  }
  .sinal-box {
    display: flex;
    gap: 12px;
    background: rgba(189, 150, 94, 0.1);
    border: 1px solid var(--gold-light);
    border-radius: 8px;
    padding: 14px;
    margin: 18px 0;
    font-size: 11.5px;
    color: var(--espresso);
  }

  /* Checkout Tabs */
  .payment-tabs {
    display: flex;
    gap: 12px;
    margin-bottom: 18px;
  }
  .payment-tab {
    flex: 1;
    padding: 14px;
    border: 2px solid var(--line);
    background: var(--ivory);
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    font-weight: 600;
  }
  .payment-tab.active {
    border-color: var(--gold);
    background: var(--surface-card);
    color: var(--gold);
    box-shadow: 0 4px 14px rgba(189, 150, 94, 0.16);
  }
  .payment-tab small {
    font-size: 10px;
    color: var(--muted);
  }

  .resumo-box {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 16px;
    margin-bottom: 20px;
    font-size: 12px;
  }
  .resumo-line {
    display: flex;
    justify-content: space-between;
    margin-bottom: 6px;
    color: var(--ink);
  }
  .resumo-line.highlight {
    color: var(--espresso);
    font-size: 13px;
    font-weight: 700;
  }
  .resumo-sep {
    height: 1px;
    background: var(--line);
    margin: 10px 0;
  }

  /* PIX */
  .pix-view {
    text-align: center;
  }
  .qr-box img {
    width: 180px;
    height: 180px;
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 6px;
    background: #fff;
  }
  .qr-box span {
    display: block;
    font-size: 11px;
    color: var(--muted);
    margin: 8px 0 16px;
  }
  .copiacola-row {
    display: flex;
    gap: 8px;
    max-width: 500px;
    margin: 8px auto 6px;
  }
  .copiacola-row input {
    flex: 1;
    padding: 8px 12px;
    font-size: 11px;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .copiacola-row button {
    padding: 8px 16px;
    background: var(--btn-dark-bg);
    color: var(--btn-dark-text);
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 11px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  /* Cartão */
  .secure-tag {
    text-align: center;
    font-size: 11px;
    color: #2b7a4b;
    background: rgba(43, 122, 75, 0.08);
    padding: 6px 14px;
    border-radius: 20px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin: 0 auto 16px;
  }
  .card-view {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 20px;
  }
  .btn-pay-card {
    width: 100%;
    padding: 14px;
    background: var(--gold);
    color: white;
    border: none;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    margin-top: 10px;
  }
  .card-msg {
    padding: 10px;
    border-radius: 6px;
    text-align: center;
    font-size: 12px;
    margin: 10px 0;
  }
  .card-msg.success {
    background: rgba(43, 122, 75, 0.1);
    color: #2b7a4b;
  }
  .card-msg.error {
    background: rgba(200, 35, 51, 0.08);
    color: #c82333;
  }

  /* WhatsApp */
  .whatsapp-card {
    background: rgba(37, 211, 102, 0.08);
    border: 1px solid rgba(37, 211, 102, 0.3);
    border-radius: 8px;
    padding: 16px;
    text-align: center;
    margin-top: 18px;
  }
  .whatsapp-card p {
    font-size: 11.5px;
    color: var(--espresso);
    margin: 0 0 12px;
  }
  .btn-whatsapp {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: #25d366;
    color: white;
    padding: 12px 20px;
    border-radius: 50px;
    font-size: 12px;
    font-weight: 600;
    text-decoration: none;
  }

  .voucher-link-row {
    margin-top: 14px;
    text-align: center;
  }
  .btn-voucher-view {
    font-size: 11.5px;
    color: var(--brown);
    text-decoration: underline;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  /* Footer do Stepper */
  .booking-footer {
    display: flex;
    justify-content: space-between;
    margin-top: 24px;
    border-top: 1px solid var(--line);
    padding-top: 18px;
  }
  .btn-step {
    padding: 12px 20px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .btn-prev {
    background: none;
    border: 1px solid var(--line);
    color: var(--espresso);
  }
  .btn-next {
    background: var(--btn-dark-bg);
    color: var(--btn-dark-text);
    border: none;
  }
  .btn-next:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .btn-close {
    background: none;
    border: 1px solid var(--line);
    color: var(--espresso);
  }
  .loyalty-step-note {
    margin: 0 0 16px;
    padding: 10px 14px;
    border-radius: 10px;
    background: rgba(189, 150, 94, 0.1);
    border: 1px solid rgba(189, 150, 94, 0.32);
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--espresso);
  }
  .loyalty-step-note.logged {
    background: rgba(37, 148, 84, 0.14);
    border-color: rgba(37, 148, 84, 0.35);
    color: var(--espresso);
  }
  .loyalty-step-note a {
    color: var(--brown);
    font-weight: 700;
    text-decoration: underline;
  }

  @media (max-width: 768px) {
    .calendar-layout {
      grid-template-columns: 1fr;
    }
    .services-select-grid {
      grid-template-columns: 1fr;
    }
    .form-grid {
      grid-template-columns: 1fr;
    }
    .step-label {
      display: none;
    }
    .booking-body {
      padding: 18px 20px;
    }
  }
</style>
