// Menu Mobile
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.querySelector(".main-nav");

if (menuToggle && mainNav) {
  menuToggle.addEventListener("click", () => {
    const isOpen = mainNav.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  mainNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      mainNav.classList.remove("open");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });
}

// Ano automático no rodapé
const yearEl = document.getElementById("year");
if (yearEl) {
  yearEl.textContent = new Date().getFullYear();
}

// Galeria: Lightbox interativo com navegação, legendas e suporte a toque
const lightbox = document.querySelector(".lightbox");
if (lightbox) {
  const lightboxImage = lightbox.querySelector("img");
  const closeLightbox = document.querySelector(".lightbox-close");
  const prevBtn = document.querySelector(".lightbox-prev");
  const nextBtn = document.querySelector(".lightbox-next");
  const counterEl = lightbox.querySelector(".lightbox-counter");
  const titleEl = lightbox.querySelector(".lightbox-title");
  const subEl = lightbox.querySelector(".lightbox-sub");

  const galleryItems = Array.from(document.querySelectorAll("[data-lightbox]"));
  let currentIndex = 0;

  function showImage(index) {
    if (index < 0) index = galleryItems.length - 1;
    if (index >= galleryItems.length) index = 0;
    currentIndex = index;

    const currentItem = galleryItems[currentIndex];
    const imgEl = currentItem.querySelector("img");

    lightboxImage.src = currentItem.href;
    lightboxImage.alt = imgEl ? imgEl.alt : "Trabalho realizado pela Beauty Room";

    if (counterEl) {
      counterEl.textContent = `${String(currentIndex + 1).padStart(2, "0")} / ${String(galleryItems.length).padStart(2, "0")}`;
    }
    if (titleEl) {
      titleEl.textContent = currentItem.getAttribute("data-title") || "";
    }
    if (subEl) {
      subEl.textContent = currentItem.getAttribute("data-subtitle") || "";
    }

    lightbox.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeImage() {
    lightbox.classList.remove("open");
    lightboxImage.src = "";
    document.body.style.overflow = "";
  }

  galleryItems.forEach((item, index) => {
    item.addEventListener("click", (event) => {
      event.preventDefault();
      showImage(index);
    });
  });

  if (closeLightbox) closeLightbox.addEventListener("click", closeImage);
  if (prevBtn) {
    prevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      showImage(currentIndex - 1);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      showImage(currentIndex + 1);
    });
  }

  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox) closeImage();
  });

  document.addEventListener("keydown", (event) => {
    if (!lightbox.classList.contains("open")) return;
    if (event.key === "Escape") closeImage();
    if (event.key === "ArrowLeft") showImage(currentIndex - 1);
    if (event.key === "ArrowRight") showImage(currentIndex + 1);
  });

  // Suporte a swipe no celular
  let touchStartX = 0;
  let touchEndX = 0;

  lightbox.addEventListener("touchstart", (e) => {
    touchStartX = e.changedTouches[0].screenX;
  }, { passive: true });

  lightbox.addEventListener("touchend", (e) => {
    touchEndX = e.changedTouches[0].screenX;
    const diff = touchEndX - touchStartX;
    if (Math.abs(diff) > 50) {
      if (diff > 0) {
        showImage(currentIndex - 1); // Deslizar para a direita -> anterior
      } else {
        showImage(currentIndex + 1); // Deslizar para a esquerda -> próximo
      }
    }
  }, { passive: true });
}

/* ==========================================================================
   MODAL DE AGENDAMENTO ONLINE (Google Agenda + PIX 30%)
   ========================================================================== */
(function initBookingSystem() {
  const modal = document.getElementById("bookingModal");
  if (!modal) return;

  // Catálogo completo de procedimentos com valores, duração e cálculo de sinal de 30%
  const SERVICES = {
    // Cílios
    'cilios-tradicionais': {
      name: 'Cílios Tradicionais e Tendências',
      price: 140.00,
      sinal: 42.00,
      duration: '2h',
      durationHours: 2.0,
      durationMinutes: 120
    },
    'cilios-express': {
      name: 'Cílios Express',
      price: 100.00,
      sinal: 30.00,
      duration: '1h',
      durationHours: 1.0,
      durationMinutes: 60
    },
    'cilios-manutencao': {
      name: 'Manutenção de Cílios',
      price: 90.00,
      sinal: 27.00,
      duration: '1h',
      durationHours: 1.0,
      durationMinutes: 60
    },
    'cilios-lash-lifting': {
      name: 'Lash Lifting',
      price: 120.00,
      sinal: 36.00,
      duration: '1h30',
      durationHours: 1.5,
      durationMinutes: 90
    },

    // Sobrancelha
    'sobrancelha-design': {
      name: 'Design de Sobrancelha',
      price: 35.00,
      sinal: 10.50,
      duration: '40m',
      durationHours: 0.67,
      durationMinutes: 40
    },
    'sobrancelha-henna': {
      name: 'Design + Henna',
      price: 60.00,
      sinal: 18.00,
      duration: '1h',
      durationHours: 1.0,
      durationMinutes: 60
    },
    'sobrancelha-reconstrucao': {
      name: 'Reconstrução de Sobrancelha',
      price: 90.00,
      sinal: 27.00,
      duration: '1h',
      durationHours: 1.0,
      durationMinutes: 60
    },
    'sobrancelha-brow-lamination': {
      name: 'Brow Lamination',
      price: 120.00,
      sinal: 36.00,
      duration: '1h30',
      durationHours: 1.5,
      durationMinutes: 90
    },
    'sobrancelha-micropigmentacao': {
      name: 'Micropigmentação de Sobrancelha',
      price: 290.00,
      sinal: 87.00,
      duration: '2h',
      durationHours: 2.0,
      durationMinutes: 120
    },

    // Lábios
    'labios-spa-lips': {
      name: 'Spa Lips',
      price: 30.00,
      sinal: 9.00,
      duration: '30m',
      durationHours: 0.5,
      durationMinutes: 30
    },
    'labios-buco': {
      name: 'Buço',
      price: 20.00,
      sinal: 6.00,
      duration: '20m',
      durationHours: 0.33,
      durationMinutes: 20
    },
    'labios-hidracolor': {
      name: 'Hidracolor',
      price: 90.00,
      sinal: 27.00,
      duration: '40m',
      durationHours: 0.67,
      durationMinutes: 40
    },
    'labios-micropigmentacao': {
      name: 'Micropigmentação Labial',
      price: 290.00,
      sinal: 87.00,
      duration: '2h',
      durationHours: 2.0,
      durationMinutes: 120
    },

    // Combo
    'combo-cilios-sobrancelhas': {
      name: 'Combo Cílios + Sobrancelhas',
      price: 180.00,
      sinal: 54.00,
      duration: '3h',
      durationHours: 3.0,
      durationMinutes: 180
    }
  };

  // URL do Webhook do Google Apps Script (Sincronização com Google Agenda da Dona)
  const GOOGLE_CALENDAR_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbzEl4b2doailfWpT94-igvtxICHemzfefc0Zxr3p8pWw2xzGQ77RpvCrTDtgVrveFqmhg/exec";

  // Configurações do PIX Oficial do Estúdio (Padrão BACEN BR Code)
  const PIX_CONFIG = {
    key: "+5511984814153",       // Chave celular no padrão BACEN E.164 (+55 + DDD + Número)
    whatsappPhone: "5511984814153", // Número para abertura do WhatsApp
    name: "THAIS LEITE PESSOA", // Nome da titular como registrado no banco (sem acentos)
    city: "MAUA",               // Cidade da conta bancária (sem acentos)
    phoneDisplay: "(11) 98481-4153",
    beneficiaryDisplay: "Thais Leite Pessoa"
  };

  // Configuração do Mercado Pago (Chave Pública do Frontend)
  // Public Key de teste configurada
  const MP_PUBLIC_KEY = "TEST-35039ce6-933f-4f5d-954a-d5d72d91cfba";

  // Estado do agendamento
  const state = {
    serviceId: "",
    serviceIds: [],
    selectedDate: null,
    selectedTime: null,
    clientName: "",
    clientPhone: "",
    clientEmail: "",
    clientCpf: "",
    clientNotes: "",
    currentStep: 1,
    paymentMethod: "pix" // 'pix' ou 'card'
  };

  // Elementos do DOM
  const stepNodes = Array.from(modal.querySelectorAll(".step-node"));
  const stepPanels = Array.from(modal.querySelectorAll(".booking-step"));
  const serviceInputs = modal.querySelectorAll('input[name="bookingService"]');
  const summaryServiceName = document.getElementById("summaryServiceName");
  const btnNextFromServices = document.getElementById("btnNextFromServices");
  const summaryDateTime = document.getElementById("summaryDateTime");
  const btnNextFromCal = document.getElementById("btnNextFromCal");
  const stepErrorEl = document.getElementById("bookingStepError");
  const stepErrorTextEl = document.getElementById("bookingStepErrorText");
  const stepErrorCloseEl = document.getElementById("bookingStepErrorClose");

  function showStepError(message) {
    if (stepErrorEl && stepErrorTextEl) {
      stepErrorTextEl.textContent = `⚠️ ${message}`;
      stepErrorEl.style.display = "flex";
    }
  }

  function clearStepError() {
    if (stepErrorEl) {
      stepErrorEl.style.display = "none";
    }
  }

  if (stepErrorCloseEl) {
    stepErrorCloseEl.addEventListener("click", clearStepError);
  }
  const clientNameInput = document.getElementById("clientName");
  const clientPhoneInput = document.getElementById("clientPhone");
  const clientEmailInput = document.getElementById("clientEmail");
  const clientCpfInput = document.getElementById("clientCpf");
  const clientNotesInput = document.getElementById("clientNotes");
  const btnNextToPix = document.getElementById("btnNextToPix");

  // Elementos do Checkout Mercado Pago e PIX
  const tabPayPix = document.getElementById("tabPayPix");
  const tabPayCard = document.getElementById("tabPayCard");
  const viewPayPix = document.getElementById("viewPayPix");
  const viewPayCard = document.getElementById("viewPayCard");
  const formCheckoutCard = document.getElementById("formCheckoutCard");
  const cardPaymentMessage = document.getElementById("cardPaymentMessage");
  const btnPayCard = document.getElementById("formCheckoutCard__submit");
  const btnPayCardText = document.getElementById("btnPayCardText");
  const btnPayCardSpinner = document.getElementById("btnPayCardSpinner");

  // Elementos da etapa PIX
  const pixServiceTitle = document.getElementById("pixServiceTitle");
  const pixDateTimeText = document.getElementById("pixDateTimeText");
  const pixClientName = document.getElementById("pixClientName");
  const pixTotalValue = document.getElementById("pixTotalValue");
  const pixSinalValue = document.getElementById("pixSinalValue");
  const pixBalanceValue = document.getElementById("pixBalanceValue");
  const pixQrImg = document.getElementById("pixQrImg");
  const qrLoading = document.getElementById("qrLoading");
  const pixCopiaColaInput = document.getElementById("pixCopiaColaInput");
  const btnCopyPix = document.getElementById("btnCopyPix");
  const btnCopyText = document.getElementById("btnCopyText");
  const btnCopyIcon = document.getElementById("btnCopyIcon");
  const btnWhatsAppConfirm = document.getElementById("btnWhatsAppConfirm");

  // Elementos do Calendário Google Agenda
  const calPrevMonth = document.getElementById("calPrevMonth");
  const calNextMonth = document.getElementById("calNextMonth");
  const calMonthLabel = document.getElementById("calMonthLabel");
  const calDaysGrid = document.getElementById("calDaysGrid");
  const calSelectedDayText = document.getElementById("calSelectedDayText");
  const calSlotsGrid = document.getElementById("calSlotsGrid");

  // Controle de datas do calendário
  let viewDate = new Date();
  const MONTHS_PT = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];
  const WEEKDAYS_PT = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

  // Horários dinâmicos conforme o mês escolhido:
  // Dezembro: das 08h00 às 20h00 em intervalos de 30 minutos
  // Demais meses (Janeiro em diante): das 09h00 às 17h30 em intervalos de 30 minutos
  function getAvailableHoursForDate(date) {
    const isDecember = date ? date.getMonth() === 11 : new Date().getMonth() === 11;
    const startHour = isDecember ? 8 : 9;
    const endMinutesMax = isDecember ? 20 * 60 : 17 * 60 + 30;

    const slots = [];
    for (let m = startHour * 60; m <= endMinutesMax; m += 30) {
      const h = Math.floor(m / 60);
      const min = m % 60;
      slots.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
    }
    return slots;
  }

  function getSelectedServicesList() {
    if (!Array.isArray(state.serviceIds) || state.serviceIds.length === 0) return [];
    return state.serviceIds
      .map((id) => SERVICES[id])
      .filter(Boolean);
  }

  function getTotalDurationMinutes() {
    const list = getSelectedServicesList();
    return list.reduce((acc, s) => acc + (s.durationMinutes || (s.durationHours ? s.durationHours * 60 : 120)), 0);
  }

  function getTotalPrice() {
    const list = getSelectedServicesList();
    return list.reduce((acc, s) => acc + s.price, 0);
  }

  function getTotalSinal() {
    const list = getSelectedServicesList();
    return list.reduce((acc, s) => acc + s.sinal, 0);
  }

  function getSelectedServicesNames() {
    const list = getSelectedServicesList();
    return list.map((s) => s.name).join(" + ");
  }

  function getTotalDurationFormatted() {
    const totalMin = getTotalDurationMinutes();
    const hours = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (hours > 0 && mins > 0) return `${hours}h${mins}m`;
    if (hours > 0) return `${hours}h`;
    return `${mins}m`;
  }

  function getSlotEndTime(startHour) {
    const parts = startHour.split(":");
    const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const endMin = startMin + Math.max(getTotalDurationMinutes(), 30);
    const h = Math.floor(endMin / 60);
    const m = endMin % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  function isValidCPF(rawCpf) {
    const cpf = String(rawCpf || "").replace(/\D/g, "");
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += parseInt(cpf.charAt(i), 10) * (10 - i);
    let rem = (sum * 10) % 11;
    if (rem === 10 || rem === 11) rem = 0;
    if (rem !== parseInt(cpf.charAt(9), 10)) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += parseInt(cpf.charAt(i), 10) * (11 - i);
    rem = (sum * 10) % 11;
    if (rem === 10 || rem === 11) rem = 0;
    return rem === parseInt(cpf.charAt(10), 10);
  }

  function isValidEmail(rawEmail) {
    const email = String(rawEmail || "").trim();
    return email.length >= 5 && email.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  }

  function isValidPhoneBR(rawPhone) {
    const digits = String(rawPhone || "").replace(/\D/g, "");
    if (digits.length !== 10 && digits.length !== 11) return false;
    const ddd = parseInt(digits.substring(0, 2), 10);
    return ddd >= 11 && ddd <= 99;
  }

  function clearSensitiveCardInputs() {
    const fields = [
      "formCheckoutCard__cardNumber",
      "formCheckoutCard__cardholderName",
      "formCheckoutCard__expirationDate",
      "formCheckoutCard__securityCode"
    ];
    fields.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
  }

  // Sincroniza visualmente todos os cards, checkboxes e badges de categoria com state.serviceIds
  function syncServiceCardsUI() {
    modal.querySelectorAll(".service-item-card").forEach((card) => {
      const input = card.querySelector("input");
      const val = input ? input.value : card.getAttribute("data-service-id");
      const isSelected = Boolean(val && state.serviceIds.includes(val));
      card.classList.toggle("selected", isSelected);
      if (input) input.checked = isSelected;

      let cb = card.querySelector(".item-checkbox");
      if (!cb) {
        const wrap = card.querySelector(".item-name-wrap");
        if (wrap) {
          cb = document.createElement("span");
          cb.className = "item-checkbox";
          cb.setAttribute("aria-hidden", "true");
          wrap.insertBefore(cb, wrap.firstChild);
        }
      }
      if (cb) {
        cb.classList.toggle("checked", isSelected);
        cb.textContent = isSelected ? "✓" : "";
      }
    });

    modal.querySelectorAll("[data-select-direct]").forEach((btn) => {
      const val = btn.getAttribute("data-select-direct");
      const isSelected = Boolean(val && state.serviceIds.includes(val));
      btn.classList.toggle("selected-combo", isSelected);
      const parentBlock = btn.closest(".category-block");
      if (parentBlock) parentBlock.classList.toggle("has-selection", isSelected);
    });

    modal.querySelectorAll(".category-block:not(.combo-block)").forEach((block) => {
      const has = block.querySelectorAll(".service-item-card.selected").length > 0;
      block.classList.toggle("has-selection", has);
    });
  }

  // 1. Abertura e Fechamento do Modal
  function openModal(serviceId) {
    clearStepError();
    clearSensitiveCardInputs();
    state.selectedTime = null;
    googleCalendarSynced = false;

    const legacyMap = {
      cilios: "cilios-tradicionais",
      sobrancelhas: "sobrancelha-design",
      manutencao: "cilios-manutencao"
    };
    const resolvedId = legacyMap[serviceId] || serviceId;

    modal.querySelectorAll(".category-block").forEach((b) => b.classList.remove("expanded"));

    if (resolvedId && Object.prototype.hasOwnProperty.call(SERVICES, resolvedId)) {
      state.serviceIds = [resolvedId];
      state.serviceId = resolvedId;
      const targetCard = modal.querySelector(`.service-item-card[data-service-id="${resolvedId}"]`);
      const parentBlock = targetCard ? targetCard.closest(".category-block") : null;
      if (parentBlock) parentBlock.classList.add("expanded");
    } else {
      state.serviceIds = [];
      state.serviceId = "";
    }

    syncServiceCardsUI();
    updateServiceSummary();
    goToStep(1);
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    clearSensitiveCardInputs();
    clearStepError();
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  // Gatilhos de abertura em botões de agendamento por todo o site
  document.querySelectorAll("[data-open-booking]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const serviceId = btn.getAttribute("data-service");
      openModal(serviceId);
    });
  });

  // Gatilhos de fechamento
  modal.querySelectorAll("[data-close-booking]").forEach((btn) => {
    btn.addEventListener("click", closeModal);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("open")) {
      closeModal();
    }
  });

  // Função de segurança: Sanitização rigorosa contra injeção de HTML / XSS
  function sanitizeInput(str, maxLength = 100) {
    if (typeof str !== "string") return "";
    return str
      .trim()
      .slice(0, maxLength)
      .replace(/[<>'"&/]/g, function (char) {
        switch (char) {
          case "<": return "&lt;";
          case ">": return "&gt;";
          case "'": return "&#39;";
          case "\"": return "&quot;";
          case "&": return "&amp;";
          case "/": return "&#x2F;";
          default: return "";
        }
      });
  }

  // 2. Navegação entre Etapas (Stepper)
  function goToStep(stepNum) {
    clearStepError();

    // Validações antes de avançar
    if (stepNum > 1 && (!state.serviceIds || state.serviceIds.length === 0)) {
      showStepError("Por favor, selecione ao menos um procedimento para continuar.");
      return;
    }

    if (stepNum === 2) {
      if (!state.selectedDate) {
        initDefaultDate();
      } else {
        const d = state.selectedDate;
        const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        renderTimeSlots();
        fetchGoogleCalendarSlots(isoDate, true);
      }
    }

    if (stepNum > 2 && (!state.selectedDate || !state.selectedTime)) {
      showStepError("Por favor, selecione uma data e um horário disponível no calendário.");
      return;
    }

    if (stepNum === 4) {
      const rawName = clientNameInput ? clientNameInput.value : "";
      const rawPhone = clientPhoneInput ? clientPhoneInput.value : "";
      const rawEmail = clientEmailInput ? clientEmailInput.value : "";
      const rawCpf = clientCpfInput ? clientCpfInput.value : "";
      const rawNotes = clientNotesInput ? clientNotesInput.value : "";

      const cleanName = sanitizeInput(rawName, 60);
      const cleanPhone = rawPhone.replace(/[^\d()-\s]/g, "").trim().slice(0, 16);
      const cleanEmail = rawEmail.trim().slice(0, 100).toLowerCase();
      const cleanCpf = rawCpf.replace(/\D/g, "");
      const cleanNotes = sanitizeInput(rawNotes, 200);

      if (!cleanName || cleanName.length < 3) {
        showStepError("Por favor, preencha o seu nome completo (mínimo 3 caracteres).");
        if (clientNameInput) clientNameInput.focus();
        return;
      }
      if (!isValidPhoneBR(cleanPhone)) {
        showStepError("Por favor, preencha um número de WhatsApp válido com DDD.");
        if (clientPhoneInput) clientPhoneInput.focus();
        return;
      }
      if (!isValidEmail(cleanEmail)) {
        showStepError("Por favor, informe um e-mail válido para envio do comprovante.");
        if (clientEmailInput) clientEmailInput.focus();
        return;
      }
      if (!isValidCPF(cleanCpf)) {
        showStepError("Por favor, preencha um CPF válido.");
        if (clientCpfInput) clientCpfInput.focus();
        return;
      }

      state.clientName = cleanName;
      state.clientPhone = cleanPhone;
      state.clientEmail = cleanEmail;
      state.clientCpf = cleanCpf;
      state.clientNotes = cleanNotes;

      // Atualiza tela do PIX com os dados selecionados
      setupPixCheckout();
      initCardForm();
    }

    state.currentStep = stepNum;

    // Atualiza visibilidade dos painéis
    stepPanels.forEach((panel) => {
      const pStep = Number(panel.getAttribute("data-step"));
      panel.classList.toggle("active", pStep === stepNum);
    });

    // Atualiza indicador do Stepper
    stepNodes.forEach((node) => {
      const nStep = Number(node.getAttribute("data-step-indicator"));
      node.classList.toggle("active", nStep === stepNum);
      node.classList.toggle("completed", nStep < stepNum);
    });

    // Rola para o topo do conteúdo
    const bodyEl = modal.querySelector(".booking-body");
    if (bodyEl) bodyEl.scrollTop = 0;
  }

  // Botões de Avançar / Voltar
  modal.querySelectorAll("[data-go-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetStep = Number(btn.getAttribute("data-go-step"));
      goToStep(targetStep);
    });
  });

  // 3. Etapa 1: Seleção de Procedimento e Acordeão Interativo
  function updateServiceSummary() {
    const list = getSelectedServicesList();
    const totalPrice = getTotalPrice();
    const totalDuration = getTotalDurationFormatted();
    if (btnNextFromServices) {
      btnNextFromServices.disabled = list.length === 0;
    }
    if (summaryServiceName) {
      if (list.length === 0) {
        summaryServiceName.textContent = "Nenhum procedimento selecionado";
      } else if (list.length > 1) {
        summaryServiceName.textContent = `${list.length} selecionados: ${getSelectedServicesNames()} (⏱ ${totalDuration} · R$ ${totalPrice.toFixed(2).replace(".", ",")})`;
      } else {
        const current = list[0];
        summaryServiceName.textContent = `${current.name} (⏱ ${totalDuration} · R$ ${current.price.toFixed(2).replace(".", ",")})`;
      }
    }
  }

  // Interação do Acordeão (Alternar Categorias com Animação Fluida)
  modal.querySelectorAll("[data-toggle-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const catId = btn.getAttribute("data-toggle-cat");
      const block = modal.querySelector(`.category-block[data-cat="${catId}"]`);
      if (!block) return;

      const isExpanded = block.classList.contains("expanded");

      // Fecha outros blocos abertos para um efeito sanfona limpo
      modal.querySelectorAll(".category-block").forEach((otherBlock) => {
        if (otherBlock !== block && otherBlock.classList.contains("expanded")) {
          otherBlock.classList.remove("expanded");
        }
      });

      // Alterna estado do bloco atual
      block.classList.toggle("expanded", !isExpanded);
    });
  });

  // Botão de Seleção Direta (Combo) - suporta marcar e desmarcar
  modal.querySelectorAll("[data-select-direct]").forEach((btn) => {
    btn.addEventListener("click", () => {
      clearStepError();
      const serviceId = btn.getAttribute("data-select-direct");
      if (!serviceId || !Object.prototype.hasOwnProperty.call(SERVICES, serviceId)) return;

      if (state.serviceIds.includes(serviceId)) {
        state.serviceIds = state.serviceIds.filter((id) => id !== serviceId);
      } else {
        state.serviceIds = [...state.serviceIds, serviceId];
      }

      state.serviceId = state.serviceIds[0] || "";
      state.selectedTime = null;
      googleCalendarSynced = false;

      syncServiceCardsUI();
      updateServiceSummary();
    });
  });

  // Seleção de Procedimentos Internos (suporte a seleção e desmarcação de qualquer serviço)
  modal.querySelectorAll(".service-item-card").forEach((card) => {
    card.addEventListener("click", (e) => {
      e.preventDefault();
      clearStepError();

      const input = card.querySelector("input");
      const val = input ? input.value : card.getAttribute("data-service-id");
      if (!val || !Object.prototype.hasOwnProperty.call(SERVICES, val)) return;

      if (state.serviceIds.includes(val)) {
        state.serviceIds = state.serviceIds.filter((id) => id !== val);
      } else {
        state.serviceIds = [...state.serviceIds, val];
      }

      state.serviceId = state.serviceIds[0] || "";
      state.selectedTime = null;
      googleCalendarSynced = false;

      syncServiceCardsUI();
      updateServiceSummary();
    });
  });

  // 4. Etapa 2: Google Agenda Interativo (Opção B)
  function renderCalendar() {
    if (!calMonthLabel || !calDaysGrid) return;

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();

    calMonthLabel.textContent = `${MONTHS_PT[month]} ${year}`;
    calDaysGrid.innerHTML = "";

    const firstDayIndex = new Date(year, month, 1).getDay();
    // Ajustar para segunda-feira como início (0: Dom -> 6: Dom)
    const adjustedFirstDay = (firstDayIndex === 0) ? 6 : firstDayIndex - 1;

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Células vazias antes do dia 1
    for (let i = 0; i < adjustedFirstDay; i++) {
      const emptyCell = document.createElement("div");
      emptyCell.className = "cal-day empty";
      emptyCell.setAttribute("aria-hidden", "true");
      calDaysGrid.appendChild(emptyCell);
    }

    // Dias do mês
    for (let day = 1; day <= daysInMonth; day++) {
      const dayDate = new Date(year, month, day);
      dayDate.setHours(0, 0, 0, 0);

      const dayOfWeek = dayDate.getDay(); // 0 = Domingo, 1 = Segunda
      const isPast = dayDate < today;
      // Aberto todos os dias (inclusive segundas e domingos para final de ano)
      const isClosed = false;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day";
      btn.textContent = day;

      const isToday = dayDate.getTime() === today.getTime();
      if (isToday) btn.classList.add("today");

      const isSelected = state.selectedDate && state.selectedDate.getTime() === dayDate.getTime();
      if (isSelected) btn.classList.add("active");

      if (isPast || isClosed) {
        btn.disabled = true;
        if (isClosed) btn.title = "Estúdio fechado aos domingos e segundas";
      } else {
        btn.addEventListener("click", () => {
          selectDay(dayDate);
        });
      }

      calDaysGrid.appendChild(btn);
    }
  }

  // Cache em memória dos horários bloqueados da Google Agenda
  let liveBusySlotsByDate = {};
  let isFetchingLiveSlots = false;
  let liveFetchToken = 0;

  // Busca em tempo real na Google Agenda os eventos manuais ou automáticos
  function fetchGoogleCalendarSlots(isoDate, forceRefresh = false) {
    if (!isoDate) return;
    if (!forceRefresh && liveBusySlotsByDate[isoDate]) {
      renderTimeSlots();
      return;
    }

    const reqToken = ++liveFetchToken;
    isFetchingLiveSlots = true;
    renderTimeSlots();

    const fetchUrl = `${GOOGLE_CALENDAR_WEBHOOK_URL}?action=getBusySlots&date=${encodeURIComponent(isoDate)}`;

    fetch(fetchUrl)
      .then((res) => res.json())
      .then((data) => {
        if (reqToken !== liveFetchToken) return;
        isFetchingLiveSlots = false;
        if (data && data.status === "success" && Array.isArray(data.busySlots)) {
          liveBusySlotsByDate[isoDate] = data.busySlots;
        }
        if (state.selectedDate) {
          const currentIso = `${state.selectedDate.getFullYear()}-${String(state.selectedDate.getMonth() + 1).padStart(2, "0")}-${String(state.selectedDate.getDate()).padStart(2, "0")}`;
          if (currentIso === isoDate) {
            renderTimeSlots();
          }
        }
      })
      .catch(() => {
        if (reqToken === liveFetchToken) {
          isFetchingLiveSlots = false;
          renderTimeSlots();
        }
      });
  }

  function isSlotPastToday(hourStr) {
    if (!state.selectedDate) return false;
    const now = new Date();
    const isToday =
      state.selectedDate.getFullYear() === now.getFullYear() &&
      state.selectedDate.getMonth() === now.getMonth() &&
      state.selectedDate.getDate() === now.getDate();
    if (!isToday) return false;

    const parts = hourStr.split(":");
    const slotStartMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return slotStartMin <= nowMin + 30;
  }

  function isSlotLocallyBooked(hourStr, datePrefix, bookedList) {
    const parts = hourStr.split(":");
    const slotStartMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const slotEndMin = slotStartMin + Math.max(getTotalDurationMinutes(), 30);

    return bookedList.some((entry) => {
      if (typeof entry === "string") {
        return entry === `${datePrefix}_${hourStr}`;
      }
      if (entry && entry.date === datePrefix) {
        return slotStartMin < entry.endMin && slotEndMin > entry.startMin;
      }
      return false;
    });
  }

  // Verifica se um determinado horário (ex: "09:00") colide com algum evento da Google Agenda
  // considerando a soma total dos tempos de todos os procedimentos selecionados
  function isSlotOverlappingGoogleEvents(hourStr, datePrefix) {
    const parts = hourStr.split(":");
    const slotStartMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
    const totalDurationMin = Math.max(getTotalDurationMinutes(), 30);
    const slotEndMin = slotStartMin + totalDurationMin;

    // Impede agendamento que ultrapasse o horário limite de atendimento
    const isDecember = state.selectedDate ? state.selectedDate.getMonth() === 11 : false;
    const maxCloseMin = isDecember ? 20 * 60 : 17 * 60 + 30;
    if (slotEndMin > maxCloseMin) return true;

    const events = liveBusySlotsByDate[datePrefix];
    if (!events || !events.length) return false;

    return events.some((ev) => {
      if (ev.allDay) return true;
      return slotStartMin < ev.endMinutes && slotEndMin > ev.startMinutes;
    });
  }

  function selectDay(date) {
    state.selectedDate = date;
    state.selectedTime = null;
    googleCalendarSynced = false;
    if (btnNextFromCal) btnNextFromCal.disabled = true;

    renderCalendar();

    const dayName = WEEKDAYS_PT[date.getDay()];
    const dayStr = String(date.getDate()).padStart(2, "0");
    const monthStr = String(date.getMonth() + 1).padStart(2, "0");
    const isoDate = `${date.getFullYear()}-${monthStr}-${dayStr}`;

    if (calSelectedDayText) {
      calSelectedDayText.textContent = `${dayName}, ${dayStr}/${monthStr} (⏱ ${getTotalDurationFormatted()})`;
    }

    renderTimeSlots();
    updateDateTimeSummary();
    fetchGoogleCalendarSlots(isoDate, true);
  }

  // Gestão de Horários Ocupados / Bloqueados
  function getBookedSlots() {
    try {
      const data = localStorage.getItem("br_booked_slots");
      const parsed = data ? JSON.parse(data) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveBookedSlot(datePrefix, startHour) {
    try {
      const slots = getBookedSlots();
      const parts = startHour.split(":");
      const startMin = parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
      const endMin = startMin + Math.max(getTotalDurationMinutes(), 30);
      const exists = slots.some(
        (item) => typeof item !== "string" && item.date === datePrefix && item.startMin === startMin && item.endMin === endMin
      );
      if (!exists) {
        slots.push({ date: datePrefix, startMin, endMin });
        localStorage.setItem("br_booked_slots", JSON.stringify(slots));
      }
    } catch {}
  }

  function renderTimeSlots() {
    if (!calSlotsGrid) return;
    calSlotsGrid.innerHTML = "";

    const d = state.selectedDate;
    const datePrefix = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
    const bookedList = getBookedSlots();
    const availableSlots = getAvailableHoursForDate(d);

    if (isFetchingLiveSlots) {
      const loadingBar = document.createElement("div");
      loadingBar.className = "slots-loading-bar";
      loadingBar.textContent = "⏳ Consultando disponibilidade em tempo real...";
      calSlotsGrid.appendChild(loadingBar);
    }

    if (state.selectedTime) {
      const banner = document.createElement("div");
      banner.className = "selected-time-banner";
      banner.textContent = `✓ Horário escolhido: ${state.selectedTime} às ${getSlotEndTime(state.selectedTime)} (${getTotalDurationFormatted()})`;
      calSlotsGrid.appendChild(banner);
    }

    const morning = availableSlots.filter((h) => parseInt(h.split(":")[0], 10) < 12);
    const afternoon = availableSlots.filter((h) => parseInt(h.split(":")[0], 10) >= 12);

    const groups = [
      { label: "Manhã", dotClass: "morning", hours: morning },
      { label: "Tarde / Noite", dotClass: "afternoon", hours: afternoon }
    ];

    groups.forEach((group) => {
      if (!group.hours.length) return;
      const groupWrap = document.createElement("div");
      groupWrap.className = "slot-period-group";

      const header = document.createElement("div");
      header.className = "slot-period-header";
      const dot = document.createElement("span");
      dot.className = `period-dot ${group.dotClass}`;
      const title = document.createElement("span");
      title.className = "period-title";
      title.textContent = group.label;
      header.appendChild(dot);
      header.appendChild(title);
      groupWrap.appendChild(header);

      const grid = document.createElement("div");
      grid.className = "period-slots-grid";

      group.hours.forEach((hour) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "slot-btn";

        const isPast = isSlotPastToday(hour);
        const isLocalBooked = isSlotLocallyBooked(hour, datePrefix, bookedList);
        const isGoogleBusy = isSlotOverlappingGoogleEvents(hour, datePrefix);
        const isBooked = isPast || isLocalBooked || isGoogleBusy;
        const endTime = getSlotEndTime(hour);

        const startSpan = document.createElement("span");
        startSpan.className = "slot-start";
        startSpan.textContent = hour;

        const rangeSpan = document.createElement("span");
        rangeSpan.className = "slot-range";
        rangeSpan.textContent = isPast ? "Indisponível" : isBooked ? "Ocupado" : `até ${endTime}`;

        btn.appendChild(startSpan);
        btn.appendChild(rangeSpan);

        if (isBooked || isFetchingLiveSlots) {
          btn.disabled = true;
          if (isBooked) {
            btn.classList.add("slot-occupied");
            btn.title = isPast
              ? "Horário já encerrado para hoje"
              : "Horário indisponível para o tempo total dos procedimentos";
          }
        } else {
          btn.title = `Das ${hour} às ${endTime} (${getTotalDurationFormatted()})`;
          if (state.selectedTime === hour) {
            btn.classList.add("active");
          }

          btn.addEventListener("click", () => {
            state.selectedTime = hour;
            googleCalendarSynced = false;
            clearStepError();
            if (btnNextFromCal) btnNextFromCal.disabled = false;
            renderTimeSlots();
            updateDateTimeSummary();
          });
        }

        grid.appendChild(btn);
      });

      groupWrap.appendChild(grid);
      calSlotsGrid.appendChild(groupWrap);
    });
  }

  function updateDateTimeSummary() {
    if (!summaryDateTime) return;
    if (state.selectedDate && state.selectedTime) {
      const d = state.selectedDate;
      const formatted = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
      summaryDateTime.textContent = `${formatted} às ${state.selectedTime} até ${getSlotEndTime(state.selectedTime)}`;
    } else if (state.selectedDate) {
      const d = state.selectedDate;
      summaryDateTime.textContent = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} (Escolha o horário)`;
    } else {
      summaryDateTime.textContent = "Nenhum horário selecionado";
    }
  }

  if (calPrevMonth) {
    calPrevMonth.addEventListener("click", () => {
      const now = new Date();
      if (
        viewDate.getFullYear() > now.getFullYear() ||
        (viewDate.getFullYear() === now.getFullYear() && viewDate.getMonth() > now.getMonth())
      ) {
        viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
        renderCalendar();
      }
    });
  }

  if (calNextMonth) {
    calNextMonth.addEventListener("click", () => {
      viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
      renderCalendar();
    });
  }

  // Inicializa o primeiro dia disponível (aberto todos os dias)
  function initDefaultDate() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    viewDate = new Date(today.getFullYear(), today.getMonth(), 1);
    selectDay(new Date(today));
  }

  // 5. Máscara de Telefone / WhatsApp e CPF
  if (clientPhoneInput) {
    clientPhoneInput.addEventListener("input", (e) => {
      let val = e.target.value.replace(/\D/g, "");
      if (val.length > 11) val = val.substring(0, 11);
      if (val.length > 6) {
        e.target.value = `(${val.substring(0, 2)}) ${val.substring(2, 7)}-${val.substring(7)}`;
      } else if (val.length > 2) {
        e.target.value = `(${val.substring(0, 2)}) ${val.substring(2)}`;
      } else if (val.length > 0) {
        e.target.value = `(${val}`;
      } else {
        e.target.value = "";
      }
    });
  }

  if (clientCpfInput) {
    clientCpfInput.addEventListener("input", (e) => {
      let val = e.target.value.replace(/\D/g, "");
      if (val.length > 11) val = val.substring(0, 11);
      if (val.length > 9) {
        e.target.value = `${val.substring(0, 3)}.${val.substring(3, 6)}.${val.substring(6, 9)}-${val.substring(9)}`;
      } else if (val.length > 6) {
        e.target.value = `${val.substring(0, 3)}.${val.substring(3, 6)}.${val.substring(6)}`;
      } else if (val.length > 3) {
        e.target.value = `${val.substring(0, 3)}.${val.substring(3)}`;
      } else {
        e.target.value = val;
      }
    });
  }

  // Máscaras e Eventos do Cartão de Crédito
  const cardNumberInput = document.getElementById("formCheckoutCard__cardNumber");
  const cardExpInput = document.getElementById("formCheckoutCard__expirationDate");
  const installmentsSelect = document.getElementById("formCheckoutCard__installments");

  if (cardNumberInput) {
    cardNumberInput.addEventListener("input", async (e) => {
      let val = e.target.value.replace(/\D/g, "");
      if (val.length > 16) val = val.substring(0, 16);
      // Formata em blocos de 4 dígitos
      e.target.value = val.replace(/(\d{4})(?=\d)/g, "$1 ");

      // Atualiza parcelas e bandeira automaticamente a partir do BIN (6 dígitos)
      if (val.length >= 6 && mpInstance) {
        updateCardInstallments(val.substring(0, 6));
      }
    });
  }

  if (cardExpInput) {
    cardExpInput.addEventListener("input", (e) => {
      let val = e.target.value.replace(/\D/g, "");
      if (val.length > 4) val = val.substring(0, 4);
      if (val.length >= 3) {
        e.target.value = `${val.substring(0, 2)}/${val.substring(2)}`;
      } else {
        e.target.value = val;
      }
    });
  }

  // Busca as parcelas oficiais do Mercado Pago
  async function updateCardInstallments(bin) {
    if (!mpInstance || !installmentsSelect) return;
    try {
      const sinal = getTotalSinal();
      if (sinal <= 0) return;
      const installments = await mpInstance.getInstallments({
        amount: String(sinal.toFixed(2)),
        bin: bin
      });

      if (installments && installments[0] && installments[0].payer_costs) {
        installmentsSelect.innerHTML = "";
        installments[0].payer_costs.forEach((cost) => {
          const opt = document.createElement("option");
          opt.value = cost.installments;
          opt.textContent = cost.recommended_message;
          installmentsSelect.appendChild(opt);
        });
      }
    } catch (err) {
      console.warn("Aviso ao carregar parcelas:", err);
    }
  }

  // 6. Gerador Oficial PIX Padrão BACEN (BR Code EMV / CRC16)
  function formatEMV(id, value) {
    const len = String(value.length).padStart(2, "0");
    return `${id}${len}${value}`;
  }

  function calculateCRC16(payload) {
    let crc = 0xFFFF;
    for (let i = 0; i < payload.length; i++) {
      crc ^= (payload.charCodeAt(i) << 8);
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
        } else {
          crc = (crc << 1) & 0xFFFF;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function generatePixPayload({ key, name, city, amount, txid = "SINAL" }) {
    // 00: Indicador do formato do payload
    let payload = formatEMV("00", "01");
    // 01: Método de Iniciação (12 = dinâmico ou valor reutilizável)
    payload += formatEMV("01", "12");

    // 26: Dados da Conta do Comerciante (arranjos PIX do BACEN)
    const gui = formatEMV("00", "br.gov.bcb.pix");
    const chave = formatEMV("01", key);
    payload += formatEMV("26", gui + chave);

    // 52: Código de Categoria do Comerciante (0000 = Geral)
    payload += formatEMV("52", "0000");
    // 53: Moeda da Transação (986 = Real Brasileiro / BRL)
    payload += formatEMV("53", "986");
    // 54: Valor da Transação (ex: 48.00)
    payload += formatEMV("54", Number(amount).toFixed(2));
    // 58: Código do País (BR)
    payload += formatEMV("58", "BR");
    // 59: Nome do Comerciante
    const cleanName = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").substring(0, 25).toUpperCase();
    payload += formatEMV("59", cleanName);
    // 60: Cidade do Comerciante
    const cleanCity = city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").substring(0, 15).toUpperCase();
    payload += formatEMV("60", cleanCity);

    // 62: Campo de Dados Adicionais (TxId)
    const tx = formatEMV("05", txid.substring(0, 25));
    payload += formatEMV("62", tx);

    // 63: Checksum CRC16
    payload += "6304";
    const crc = calculateCRC16(payload);

    return payload + crc;
  }

  // 7. Etapa 4: Setup do Checkout PIX Sinal 30%
  function setupPixCheckout() {
    const serviceNames = getSelectedServicesNames();
    const total = getTotalPrice();
    const sinal = getTotalSinal();
    const balance = total - sinal;

    const d = state.selectedDate;
    const formattedDate = d
      ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`
      : "Data a definir";

    // Preenche resumo visual
    if (pixServiceTitle) pixServiceTitle.textContent = serviceNames;
    if (pixDateTimeText) pixDateTimeText.textContent = `${formattedDate} às ${state.selectedTime || "14:00"}`;
    if (pixClientName) pixClientName.textContent = state.clientName;
    if (pixTotalValue) pixTotalValue.textContent = `R$ ${total.toFixed(2).replace(".", ",")}`;
    if (pixSinalValue) pixSinalValue.textContent = `R$ ${sinal.toFixed(2).replace(".", ",")}`;
    if (pixBalanceValue) pixBalanceValue.textContent = `R$ ${balance.toFixed(2).replace(".", ",")}`;

    // Gera o código PIX Oficial
    const txid = `SINAL${Date.now().toString().slice(-6)}`;
    const pixPayload = generatePixPayload({
      key: PIX_CONFIG.key,
      name: PIX_CONFIG.name,
      city: PIX_CONFIG.city,
      amount: sinal,
      txid: txid
    });

    if (pixCopiaColaInput) {
      pixCopiaColaInput.value = pixPayload;
    }

    // Carrega o QR Code em alta definição
    if (pixQrImg) {
      if (qrLoading) qrLoading.style.display = "grid";
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(pixPayload)}`;

      pixQrImg.onload = () => {
        if (qrLoading) qrLoading.style.display = "none";
      };
      pixQrImg.src = qrUrl;
    }

    // Mensagem formatada do WhatsApp com codificação UTF-8 100% limpa e sem distorção
    const msg = [
      "Olá! Realizei o agendamento no site da Beauty Room:",
      "",
      `• *Procedimento(s):* ${serviceNames}`,
      `• *Duração Estimada:* ${getTotalDurationFormatted()}`,
      `• *Data e Horário:* ${formattedDate} às ${state.selectedTime}`,
      `• *Cliente:* ${state.clientName}`,
      `• *WhatsApp:* ${state.clientPhone}`,
      state.clientNotes ? `• *Observação:* ${state.clientNotes}` : "",
      "",
      `• *Valor Total:* R$ ${total.toFixed(2).replace(".", ",")}`,
      `• *Sinal de 30%:* R$ ${sinal.toFixed(2).replace(".", ",")} (Pago via PIX)`,
      `• *Saldo no atendimento:* R$ ${balance.toFixed(2).replace(".", ",")}`,
      "",
      "Estou enviando o comprovante do sinal aqui para confirmar e garantir meu horário!"
    ].filter(Boolean).join("\n");

    if (btnWhatsAppConfirm) {
      // Usa o endpoint oficial direto do WhatsApp sem redirecionamentos intermediários (evita corrupção de caracteres UTF-8)
      btnWhatsAppConfirm.href = `https://api.whatsapp.com/send?phone=${PIX_CONFIG.whatsappPhone}&text=${encodeURIComponent(msg)}`;
    }

    // Sincroniza o agendamento automaticamente com a Google Agenda da dona
    syncWithGoogleCalendar();
  }

  // 8. Integração em Tempo Real com Google Agenda (Apps Script Webhook) com Proteção contra Abuso
  let isSyncingGoogleCalendar = false;
  let googleCalendarSynced = false;
  let lastSyncTimestamp = 0;

  function syncWithGoogleCalendar() {
    const now = Date.now();
    // Proteção contra chamadas repetitivas (mínimo de 10 segundos entre requisições)
    if (googleCalendarSynced || isSyncingGoogleCalendar || (now - lastSyncTimestamp < 10000)) return;
    if (!state.selectedDate || !state.selectedTime || !state.clientName) return;

    lastSyncTimestamp = now;
    isSyncingGoogleCalendar = true;

    const d = state.selectedDate;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const isoDate = `${year}-${month}-${day}`;

    const serviceNames = getSelectedServicesNames();
    const totalPrice = getTotalPrice();
    const totalSinal = getTotalSinal();
    const totalDurationMin = getTotalDurationMinutes();

    const payload = {
      date: isoDate,
      time: state.selectedTime,
      durationHours: (totalDurationMin / 60).toFixed(2),
      serviceName: serviceNames,
      clientName: state.clientName,
      clientPhone: state.clientPhone,
      clientNotes: state.clientNotes || "",
      priceTotal: totalPrice.toFixed(2).replace(".", ","),
      sinalValue: totalSinal.toFixed(2).replace(".", ","),
      balanceValue: (totalPrice - totalSinal).toFixed(2).replace(".", ",")
    };

    const statusEl = document.getElementById("pixAgendaStatus");
    if (statusEl) {
      statusEl.textContent = "⏳ Registrando na agenda...";
      statusEl.className = "badge-agenda-synced badge-agenda-syncing";
    }

    const chosenTime = state.selectedTime;
    fetch(GOOGLE_CALENDAR_WEBHOOK_URL, {
      method: "POST",
      mode: "no-cors",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify(payload)
    })
      .then(() => {
        googleCalendarSynced = true;
        isSyncingGoogleCalendar = false;
        if (statusEl) {
          statusEl.textContent = "📅 Bloqueado na Google Agenda ✓";
          statusEl.className = "badge-agenda-synced badge-agenda-done";
        }
        saveBookedSlot(isoDate, chosenTime);
      })
      .catch(() => {
        isSyncingGoogleCalendar = false;
        if (statusEl) {
          statusEl.textContent = "📅 Agendamento registrado";
        }
      });
  }

  // Botão do WhatsApp também garante o disparo caso ainda não tenha sido enviado
  if (btnWhatsAppConfirm) {
    btnWhatsAppConfirm.addEventListener("click", () => {
      syncWithGoogleCalendar();
    });
  }

  // Botão Copiar PIX Copia e Cola
  if (btnCopyPix && pixCopiaColaInput) {
    btnCopyPix.addEventListener("click", () => {
      const textToCopy = pixCopiaColaInput.value;
      if (!textToCopy) return;

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(textToCopy).then(showCopiedFeedback);
      } else {
        pixCopiaColaInput.select();
        document.execCommand("copy");
        showCopiedFeedback();
      }
    });
  }

  function showCopiedFeedback() {
    if (!btnCopyPix) return;
    btnCopyPix.classList.add("copied");
    if (btnCopyText) btnCopyText.textContent = "Copiado! ✓";
    if (btnCopyIcon) btnCopyIcon.textContent = "✓";

    setTimeout(() => {
      btnCopyPix.classList.remove("copied");
      if (btnCopyText) btnCopyText.textContent = "Copiar";
      if (btnCopyIcon) btnCopyIcon.textContent = "📋";
    }, 2500);
  }

  // =========================================================================
  // 7. CHECKOUT TRANSPARENTE: MERCADO PAGO E CONTROLE DE TABS (PIX / CARTÃO)
  // =========================================================================

  // Alternância de Abas PIX vs Cartão
  if (tabPayPix && tabPayCard) {
    tabPayPix.addEventListener("click", () => {
      state.paymentMethod = "pix";
      tabPayPix.classList.add("active");
      tabPayCard.classList.remove("active");
      if (viewPayPix) viewPayPix.style.display = "block";
      if (viewPayCard) viewPayCard.style.display = "none";
    });

    tabPayCard.addEventListener("click", () => {
      state.paymentMethod = "card";
      tabPayCard.classList.add("active");
      tabPayPix.classList.remove("active");
      if (viewPayPix) viewPayPix.style.display = "none";
      if (viewPayCard) viewPayCard.style.display = "block";
      // Inicializa ou re-renderiza quando a aba do cartão é exibida
      setTimeout(() => {
        initCardForm();
      }, 50);
    });
  }

  let mpInstance = null;
  let cardFormInstance = null;

  function initCardForm() {
    if (typeof MercadoPago === "undefined") {
      console.warn("SDK do Mercado Pago não carregado.");
      return;
    }

    if (!mpInstance) {
      mpInstance = new MercadoPago(MP_PUBLIC_KEY, { locale: "pt-BR" });
    }

    const sinal = getTotalSinal();
    const amountStr = sinal.toFixed(2);

    if (btnPayCardText) {
      btnPayCardText.textContent = `Pagar Sinal de R$ ${amountStr.replace(".", ",")} no Cartão`;
    }

    // Se já tiver um número de cartão preenchido, atualiza as parcelas
    const currentCardVal = document.getElementById("formCheckoutCard__cardNumber")?.value.replace(/\D/g, "");
    if (currentCardVal && currentCardVal.length >= 6) {
      updateCardInstallments(currentCardVal.substring(0, 6));
    }
  }

  // Envio seguro do pagamento com cartão para a API da Vercel
  async function processCardPayment() {
    if (btnPayCard) btnPayCard.disabled = true;
    if (btnPayCardText) btnPayCardText.textContent = "Processando pagamento...";
    if (btnPayCardSpinner) btnPayCardSpinner.style.display = "inline-block";
    if (cardPaymentMessage) cardPaymentMessage.style.display = "none";

    try {
      const rawCardNumber = document.getElementById("formCheckoutCard__cardNumber")?.value.replace(/\D/g, "");
      const rawCardholder = document.getElementById("formCheckoutCard__cardholderName")?.value.trim();
      const rawExp = document.getElementById("formCheckoutCard__expirationDate")?.value.trim() || "";
      const rawCvv = document.getElementById("formCheckoutCard__securityCode")?.value.trim();
      const installmentsSelect = document.getElementById("formCheckoutCard__installments");
      const installments = installmentsSelect ? installmentsSelect.value : 1;

      const expParts = rawExp.split("/");
      const expMonth = expParts[0] ? expParts[0].trim().padStart(2, "0") : "";
      const expYearRaw = expParts[1] ? expParts[1].trim() : "";

      if (!rawCardNumber || rawCardNumber.length < 13 || !rawCardholder || !expMonth || !expYearRaw || !rawCvv || rawCvv.length < 3) {
        showStepError("Por favor, preencha todos os campos do cartão corretamente.");
        if (btnPayCard) btnPayCard.disabled = false;
        if (btnPayCardText) btnPayCardText.textContent = "Tentar Novamente";
        if (btnPayCardSpinner) btnPayCardSpinner.style.display = "none";
        return;
      }

      const fullYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;

      // 1. Obtém a bandeira do cartão (Payment Method) pelo BIN (6 dígitos)
      let paymentMethodId = null;
      let issuerId = null;
      if (rawCardNumber.length >= 6) {
        try {
          const bin = rawCardNumber.substring(0, 6);
          const paymentMethods = await mpInstance.getPaymentMethods({ bin });
          if (paymentMethods && paymentMethods.results && paymentMethods.results.length > 0) {
            paymentMethodId = paymentMethods.results[0].id;
          }
          if (paymentMethodId) {
            const issuers = await mpInstance.getIssuers({ paymentMethodId, bin });
            if (issuers && issuers.length > 0) {
              issuerId = issuers[0].id;
            }
          }
        } catch {}
      }

      // 2. Tokeniza o cartão diretamente com o SDK oficial do Mercado Pago
      const tokenPayload = {
        cardNumber: rawCardNumber,
        cardholderName: rawCardholder,
        cardExpirationMonth: expMonth,
        cardExpirationYear: fullYear,
        securityCode: rawCvv,
        identification: {
          type: "CPF",
          number: state.clientCpf.replace(/\D/g, "")
        }
      };

      const tokenResult = await mpInstance.createCardToken(tokenPayload);

      // Limpa imediatamente número do cartão e CVV do DOM após tokenização (PCI-DSS)
      clearSensitiveCardInputs();

      if (!tokenResult || !tokenResult.id) {
        throw new Error("Não foi possível validar o número do cartão.");
      }

      const cardToken = tokenResult.id;
      const serviceNames = getSelectedServicesNames();

      const response = await fetch("/api/process_payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          paymentMethod: "card",
          serviceIds: state.serviceIds,
          token: cardToken,
          installments: Math.min(12, Math.max(1, Number(installments) || 1)),
          paymentMethodId: paymentMethodId,
          issuerId: issuerId,
          payer: {
            email: state.clientEmail,
            firstName: state.clientName.split(" ")[0] || "Cliente",
            lastName: state.clientName.split(" ").slice(1).join(" ") || "Beauty Room",
            identification: {
              type: "CPF",
              number: state.clientCpf
            }
          }
        })
      });

      const result = await response.json();

      if (response.ok && (result.status === "approved" || result.status === "in_process")) {
        if (cardPaymentMessage) {
          cardPaymentMessage.className = "payment-feedback-msg success";
          cardPaymentMessage.textContent = "✓ Pagamento aprovado com sucesso! Sincronizado com a Google Agenda.";
          cardPaymentMessage.style.display = "block";
        }

        // Sincroniza com a Google Agenda
        syncWithGoogleCalendar();

        if (btnPayCardText) btnPayCardText.textContent = "Pagamento Aprovado ✓";
        if (btnPayCard) btnPayCard.style.display = "none";

        // Salva localmente o intervalo reservado para bloqueio imediato na tela
        const d = state.selectedDate;
        const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        saveBookedSlot(isoDate, state.selectedTime);

        // Prepara e exibe o botão de envio de comprovante no WhatsApp
        setupCardWhatsAppButton(result.id);

      } else {
        const errorDetail = result.error || "O pagamento não foi aprovado pelo banco emissor. Verifique os dados do cartão e tente novamente.";
        if (cardPaymentMessage) {
          cardPaymentMessage.className = "payment-feedback-msg error";
          cardPaymentMessage.textContent = `❌ ${errorDetail}`;
          cardPaymentMessage.style.display = "block";
        }
        if (btnPayCard) btnPayCard.disabled = false;
        if (btnPayCardText) btnPayCardText.textContent = "Tentar Novamente";
      }
    } catch (err) {
      if (cardPaymentMessage) {
        cardPaymentMessage.className = "payment-feedback-msg error";
        cardPaymentMessage.textContent = `❌ ${err.message || "Falha na conexão ao processar o cartão. Tente novamente ou use o PIX."}`;
        cardPaymentMessage.style.display = "block";
      }
      if (btnPayCard) btnPayCard.disabled = false;
      if (btnPayCardText) btnPayCardText.textContent = "Tentar Novamente";
    } finally {
      if (btnPayCardSpinner) btnPayCardSpinner.style.display = "none";
    }
  }

  // Configuração do botão de envio de comprovante no WhatsApp após pagamento com Cartão
  function setupCardWhatsAppButton(paymentId) {
    const cardSuccessCard = document.getElementById("cardSuccessWhatsappCard");
    const btnCardWhatsAppConfirm = document.getElementById("btnCardWhatsAppConfirm");
    if (!cardSuccessCard || !btnCardWhatsAppConfirm) return;

    const serviceNames = getSelectedServicesNames();
    const total = getTotalPrice();
    const sinal = getTotalSinal();
    const d = state.selectedDate;
    const formattedDate = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    const formattedPrice = `R$ ${total.toFixed(2).replace(".", ",")}`;
    const formattedSinal = `R$ ${sinal.toFixed(2).replace(".", ",")}`;
    const formattedBalance = `R$ ${(total - sinal).toFixed(2).replace(".", ",")}`;

    const lines = [
      "Olá, Thais! Acabei de realizar o pagamento do sinal pelo cartão de crédito na Beauty Room.",
      "",
      `*Cliente:* ${state.clientName}`,
      `*Procedimento(s):* ${serviceNames}`,
      `*Duração Estimada:* ${getTotalDurationFormatted()}`,
      `*Data:* ${formattedDate} às ${state.selectedTime}`,
      `*Valor Total:* ${formattedPrice}`,
      `*Sinal Pago no Cartão:* ${formattedSinal} (ID: ${paymentId || "MP"})`,
      `*Saldo a pagar no dia:* ${formattedBalance}`,
      "",
      "Poderia me confirmar o agendamento? Aguardo as orientações!"
    ];

    const message = lines.join("\n");
    const whatsappUrl = `https://api.whatsapp.com/send?phone=${PIX_CONFIG.whatsappPhone}&text=${encodeURIComponent(message)}`;
    btnCardWhatsAppConfirm.setAttribute("href", whatsappUrl);

    cardSuccessCard.style.display = "block";
  }

  // Listener de clique explícito no botão de pagamento com cartão
  if (btnPayCard) {
    btnPayCard.addEventListener("click", (e) => {
      e.preventDefault();
      processCardPayment();
    });
  }

  // Iniciar calendário no mês atual
  renderCalendar();
  initDefaultDate();
})();
