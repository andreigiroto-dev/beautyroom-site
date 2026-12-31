<script lang="ts">
  import { onMount } from 'svelte';
  import { Eye, EyeOff } from 'lucide-svelte';
  import {
    createEmptyAnamnesis,
    sanitizeAnamnesis,
    type AnamnesisData
  } from '$lib/anamnesis';
  import AnamnesisEditor from '$lib/components/AnamnesisEditor.svelte';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';
  import {
    DEFAULT_MODALITIES_CONFIG,
    LOYALTY_MODALITY_KEYS,
    LOYALTY_MODALITY_META,
    normalizeModalitiesConfig,
    type LoyaltyModalitiesConfig,
    type LoyaltyModality
  } from '$lib/loyalty';
  import { CATEGORIES, SERVICES } from '$lib/config';
  import { createSessionTimeout, type SessionTimeoutController } from '$lib/sessionTimer';

  interface HistoryItem {
    id: string;
    modality?: LoyaltyModality;
    type: 'earn' | 'redeem' | 'adjust';
    delta: number;
    balanceAfter: number;
    serviceName: string;
    note: string;
    createdAt: string;
  }

  interface ModalityBalance {
    balance: number;
    lifetime: number;
    redeemed: number;
  }

  interface AdminClient {
    id: string;
    name: string;
    email: string;
    phone: string;
    phoneFormatted: string;
    cpf: string;
    hasWebAccount?: boolean;
    pointsBalance: number;
    lifetimePoints: number;
    rewardsRedeemed: number;
    modalities?: Record<LoyaltyModality, ModalityBalance>;
    createdAt: string | null;
    history: HistoryItem[];
  }

  interface UnlinkedRecord {
    recordId: string;
    name: string;
    phone: string;
    phoneFormatted: string;
  }

  interface QuickPointTarget {
    kind: 'user' | 'record';
    id: string;
    name: string;
    phoneFormatted: string;
    pointsBalance: number;
    modalities?: Record<LoyaltyModality, ModalityBalance>;
    hasWebAccount: boolean;
  }

  interface ClientRecord {
    id: string;
    name: string;
    phone: string;
    phoneFormatted: string;
    birthDate: string;
    birthMonth: number | null;
    services: string[];
    serviceNames: string[];
    notes: string;
    anamnesis?: AnamnesisData;
    hasAnamnesis?: boolean;
    loyaltyPoints: number | null;
    loyaltyRedeemed: number | null;
    createdAt: string | null;
    updatedAt: string | null;
  }

  interface LoyaltySettings {
    pointsPerReward: number;
    rewardTitle: string;
    rewardDescription: string;
    isActive: boolean;
    modalities: LoyaltyModalitiesConfig;
  }

  const serviceOptions = Object.values(SERVICES);
  const MONTHS = [
    { value: 1, label: 'Janeiro' },
    { value: 2, label: 'Fevereiro' },
    { value: 3, label: 'Março' },
    { value: 4, label: 'Abril' },
    { value: 5, label: 'Maio' },
    { value: 6, label: 'Junho' },
    { value: 7, label: 'Julho' },
    { value: 8, label: 'Agosto' },
    { value: 9, label: 'Setembro' },
    { value: 10, label: 'Outubro' },
    { value: 11, label: 'Novembro' },
    { value: 12, label: 'Dezembro' }
  ];

  interface AdminProfile {
    username: string;
    displayName: string;
    role: 'owner' | 'admin';
  }

  interface AdminAccountStatus extends AdminProfile {
    isConfigured: boolean;
    totpEnabled: boolean;
    lastLoginAt: string | null;
  }

  let loading = $state(true);
  let authenticated = $state(false);
  let currentAdmin = $state<AdminProfile | null>(null);
  let feedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

  // Autenticação 2FA (Login + Primeiro Acesso com Google Authenticator)
  let authMode = $state<'login' | 'setup'>('login');
  let loginStep = $state<'credentials' | 'totp'>('credentials');
  let loginUsername = $state('');
  let adminPassword = $state('');
  let showAdminPassword = $state(false);
  let loginTotpCode = $state('');
  let loginPendingName = $state('');
  let loginNeedsSetup = $state(false);
  let loginSubmitting = $state(false);

  // Primeiro acesso (definir senha + escanear QR Code local do Google Authenticator)
  let setupUsername = $state('');
  let setupActivationKey = $state('');
  let showSetupKey = $state(false);
  let setupQrDataUrl = $state('');
  let setupManualKey = $state('');
  let setupDisplayName = $state('');
  let setupPassword = $state('');
  let setupConfirmPassword = $state('');
  let showSetupPassword = $state(false);
  let showSetupConfirm = $state(false);
  let setupTotpCode = $state('');
  let setupCopied = $state(false);
  let setupSubmitting = $state(false);

  // Modal de Segurança & 2FA (apenas para admin autenticado)
  let showSecurityModal = $state(false);
  let adminAccounts = $state<AdminAccountStatus[]>([]);
  let secCurrentPass = $state('');
  let secNewPass = $state('');
  let secTotpCode = $state('');
  let secBusy = $state(false);
  let secFeedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

  // Módulo principal: null (escolha inicial com 2 botões), 'records' ou 'loyalty'
  let activeModule = $state<'records' | 'loyalty' | null>(null);

  // =========================================================================
  // ESTADO: CADASTROS DE CLIENTES (CRM / PROMOÇÕES)
  // =========================================================================
  let loadingRecords = $state(false);
  let records = $state<ClientRecord[]>([]);
  let recordStats = $state({
    totalRecords: 0,
    birthdaysThisMonth: 0,
    filteredCount: 0,
    currentMonth: new Date().getMonth() + 1
  });

  let recQuery = $state('');
  let recServiceFilter = $state('');
  let recBirthMonthFilter = $state('');

  let showRecordForm = $state(false);
  let editingRecordId = $state<string | null>(null);
  let formName = $state('');
  let formPhone = $state('');
  let formBirthDate = $state('');
  let formServices = $state<string[]>([]);
  let formNotes = $state('');
  let formAnamnesis = $state<AnamnesisData>(createEmptyAnamnesis());
  let anamnesisExpanded = $state(false);
  let recordSaving = $state(false);
  let recordDeletingId = $state<string | null>(null);

  // Troca de senha da cliente (tanto em Editar Cadastro quanto no modal do Clube Fidelidade)
  let recNewPass = $state('');
  let recConfirmPass = $state('');
  let recPassShow = $state(false);
  let recPassSaving = $state(false);
  let recPassFeedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

  let pwdModalClient = $state<AdminClient | null>(null);
  let pwdModalNew = $state('');
  let pwdModalConfirm = $state('');
  let pwdModalShow = $state(false);
  let pwdModalSaving = $state(false);
  let pwdModalFeedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

  // =========================================================================
  // ESTADO: CLUBE DE FIDELIDADE (PONTOS & RESGATES)
  // =========================================================================
  let loyaltyTab = $state<'clients' | 'settings'>('clients');
  let searchQuery = $state('');
  let onlyReady = $state(false);
  let loadingClients = $state(false);

  let stats = $state({
    totalClients: 0,
    readyToRedeem: 0,
    totalLifetimePoints: 0,
    totalRewardsRedeemed: 0
  });
  let settings = $state<LoyaltySettings>({
    pointsPerReward: 10,
    rewardTitle: '1 procedimento brinde especial',
    rewardDescription: '',
    isActive: true,
    modalities: normalizeModalitiesConfig(DEFAULT_MODALITIES_CONFIG ? { modalities: DEFAULT_MODALITIES_CONFIG } : undefined)
  });
  let clients = $state<AdminClient[]>([]);
  let unlinkedRecords = $state<UnlinkedRecord[]>([]);

  // Painel de Lançamento Rápido de Pontos (pesquisa + seleção livre de cliente + 3 modalidades + pontos livres)
  let quickSearch = $state('');
  let quickTarget = $state<QuickPointTarget | null>(null);
  let quickModality = $state<LoyaltyModality>('attendance');
  let quickPoints = $state(1);
  let quickServiceId = $state('whatsapp-direto');
  let quickCustomName = $state('');
  let quickNote = $state('');
  let quickSubmitting = $state(false);

  function getClientModality(client: AdminClient | QuickPointTarget, mod: LoyaltyModality): ModalityBalance {
    if (client.modalities && client.modalities[mod]) {
      return client.modalities[mod];
    }
    if (mod === 'attendance') {
      return { balance: client.pointsBalance ?? 0, lifetime: 0, redeemed: 0 };
    }
    return { balance: 0, lifetime: 0, redeemed: 0 };
  }

  function getModalityConfig(mod: LoyaltyModality) {
    return settings.modalities?.[mod] || DEFAULT_MODALITIES_CONFIG[mod];
  }

  let quickCandidates = $derived.by(() => {
    const q = quickSearch.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    const all: QuickPointTarget[] = [
      ...clients.map((c) => ({
        kind: 'user' as const,
        id: c.id,
        name: c.name,
        phoneFormatted: c.phoneFormatted,
        pointsBalance: c.pointsBalance,
        modalities: c.modalities,
        hasWebAccount: c.hasWebAccount !== false
      })),
      ...unlinkedRecords.map((r) => ({
        kind: 'record' as const,
        id: r.recordId,
        name: r.name,
        phoneFormatted: r.phoneFormatted,
        pointsBalance: 0,
        hasWebAccount: false
      }))
    ];

    if (!q) return all.slice(0, 8);
    return all
      .filter((item) => {
        const nameMatch = item.name.toLowerCase().includes(q);
        const phoneMatch = qDigits.length >= 2 && item.phoneFormatted.replace(/\D/g, '').includes(qDigits);
        return nameMatch || phoneMatch;
      })
      .slice(0, 12);
  });

  let awardingClient = $state<AdminClient | null>(null);
  let awardModality = $state<LoyaltyModality>('attendance');
  let awardDelta = $state(1);
  let awardServiceId = $state('cilios-tradicionais');
  let awardCustomName = $state('');
  let awardNote = $state('');
  let actionBusyId = $state<string | null>(null);
  let expandedHistoryId = $state<string | null>(null);

  let cfgModalities = $state<LoyaltyModalitiesConfig>(
    normalizeModalitiesConfig({ modalities: DEFAULT_MODALITIES_CONFIG })
  );
  let cfgSaving = $state(false);

  function formatPhoneMask(val: string): string {
    const d = val.replace(/\D/g, '').slice(0, 11);
    if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    return d;
  }

  function formatDateBR(iso: string): string {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function formatBirthDateBR(iso: string): string {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Não informada';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function getMonthLabel(monthNum: number): string {
    return MONTHS.find((m) => m.value === monthNum)?.label || '';
  }

  let sessionTimeout: SessionTimeoutController | null = null;

  async function checkSession() {
    loading = true;
    try {
      const res = await fetch('/api/admin/login');
      const data = await res.json();
      authenticated = Boolean(data.authenticated);
      currentAdmin = data.admin || null;
      if (authenticated) {
        sessionTimeout?.schedule(data.sessionExpiresAt);
        await Promise.all([fetchRecords(), fetchClients()]);
      } else {
        sessionTimeout?.clear();
      }
    } finally {
      loading = false;
    }
  }

  async function handleAdminCredentials(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    loginNeedsSetup = false;
    loginSubmitting = true;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'credentials',
          username: loginUsername.trim().toLowerCase(),
          password: adminPassword
        })
      });
      const data = await res.json();
      if (!res.ok) {
        loginNeedsSetup = Boolean(data.needsSetup);
        feedback = { type: 'error', text: data.error || 'Falha na autenticação.' };
        return;
      }
      if (data.requiresTotp) {
        adminPassword = '';
        showAdminPassword = false;
        loginPendingName = data.displayName || data.username;
        loginTotpCode = '';
        loginStep = 'totp';
      }
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão com o servidor.' };
    } finally {
      loginSubmitting = false;
    }
  }

  async function handleAdminTotpVerify(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    loginSubmitting = true;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'totp',
          code: loginTotpCode.replace(/\D/g, '')
        })
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.restart) {
          loginStep = 'credentials';
          loginTotpCode = '';
        }
        feedback = { type: 'error', text: data.error || 'Código 2FA inválido.' };
        return;
      }
      loginTotpCode = '';
      loginStep = 'credentials';
      authenticated = true;
      currentAdmin = data.admin || null;
      activeModule = null;
      sessionTimeout?.schedule(data.sessionExpiresAt);
      await Promise.all([fetchRecords(), fetchClients()]);
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão ao validar 2FA.' };
    } finally {
      loginSubmitting = false;
    }
  }

  async function handleSetupInit(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    setupSubmitting = true;
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'init',
          username: setupUsername.trim().toLowerCase(),
          activationKey: setupActivationKey.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível iniciar a ativação.' };
        return;
      }
      setupQrDataUrl = data.qrCodeDataUrl;
      setupManualKey = data.manualKey;
      setupDisplayName = data.displayName || data.username;
      setupPassword = '';
      setupConfirmPassword = '';
      setupTotpCode = '';
      setupCopied = false;
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão ao gerar QR Code.' };
    } finally {
      setupSubmitting = false;
    }
  }

  async function handleSetupComplete(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    if (setupPassword !== setupConfirmPassword) {
      feedback = { type: 'error', text: 'As senhas digitadas não conferem.' };
      return;
    }
    if (setupPassword.length < 10) {
      feedback = { type: 'error', text: 'A senha precisa ter pelo menos 10 caracteres.' };
      return;
    }
    setupSubmitting = true;
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete',
          username: setupUsername.trim().toLowerCase(),
          activationKey: setupActivationKey.trim(),
          password: setupPassword,
          totpCode: setupTotpCode.replace(/\D/g, '')
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível concluir a ativação.' };
        return;
      }
      setupActivationKey = '';
      setupPassword = '';
      setupConfirmPassword = '';
      setupTotpCode = '';
      setupQrDataUrl = '';
      setupManualKey = '';
      authenticated = true;
      currentAdmin = data.admin || null;
      activeModule = null;
      sessionTimeout?.schedule(data.sessionExpiresAt);
      feedback = {
        type: 'success',
        text: `Conta ${currentAdmin?.username} ativada com senha pessoal e Google Authenticator!`
      };
      await Promise.all([fetchRecords(), fetchClients()]);
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão ao concluir ativação.' };
    } finally {
      setupSubmitting = false;
    }
  }

  async function copyManualKey() {
    if (!setupManualKey || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(setupManualKey);
      setupCopied = true;
      setTimeout(() => (setupCopied = false), 2500);
    } catch {
      // Fallback silencioso
    }
  }

  async function openSecurityModal() {
    showSecurityModal = true;
    secFeedback = null;
    secCurrentPass = '';
    secNewPass = '';
    secTotpCode = '';
    try {
      const res = await fetch('/api/admin/security');
      if (res.ok) {
        const data = await res.json();
        adminAccounts = data.admins || [];
      }
    } catch {
      secFeedback = { type: 'error', text: 'Não foi possível carregar o status de segurança.' };
    }
  }

  async function handleChangeAdminPassword(e: SubmitEvent) {
    e.preventDefault();
    secFeedback = null;
    secBusy = true;
    try {
      const res = await fetch('/api/admin/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_password',
          currentPassword: secCurrentPass,
          newPassword: secNewPass,
          totpCode: secTotpCode.replace(/\D/g, '')
        })
      });
      const data = await res.json();
      if (!res.ok) {
        secFeedback = { type: 'error', text: data.error || 'Erro ao alterar senha.' };
        return;
      }
      secCurrentPass = '';
      secNewPass = '';
      secTotpCode = '';
      secFeedback = { type: 'success', text: data.message };
    } finally {
      secBusy = false;
    }
  }

  async function handleResetAdminAccount(targetUsername: string) {
    if (!secTotpCode.replace(/\D/g, '')) {
      secFeedback = {
        type: 'error',
        text: 'Digite seu código de 6 dígitos do Google Authenticator abaixo antes de redefinir um usuário.'
      };
      return;
    }
    if (
      !confirm(
        `Redefinir senha e Google Authenticator de "${targetUsername}"?\nEssa conta voltará para o Primeiro Acesso e precisará cadastrar nova senha e novo QR Code.`
      )
    ) {
      return;
    }
    secFeedback = null;
    secBusy = true;
    try {
      const res = await fetch('/api/admin/security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_user',
          targetUsername,
          totpCode: secTotpCode.replace(/\D/g, '')
        })
      });
      const data = await res.json();
      if (!res.ok) {
        secFeedback = { type: 'error', text: data.error || 'Erro ao redefinir conta.' };
        return;
      }
      secTotpCode = '';
      secFeedback = { type: 'success', text: data.message };
      if (targetUsername === currentAdmin?.username) {
        showSecurityModal = false;
        await handleAdminLogout();
      } else {
        await openSecurityModal();
      }
    } finally {
      secBusy = false;
    }
  }

  async function performAdminLogout(expired = false) {
    sessionTimeout?.clear();
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {
      // Logout local garantido mesmo sem conexão
    }
    authenticated = false;
    currentAdmin = null;
    activeModule = null;
    loginStep = 'credentials';
    showAdminPassword = false;
    showSetupKey = false;
    showSetupPassword = false;
    showSetupConfirm = false;
    showSecurityModal = false;
    showRecordForm = false;
    awardingClient = null;
    pwdModalClient = null;
    clients = [];
    records = [];
    feedback = expired
      ? {
          type: 'error',
          text: 'Sessão encerrada automaticamente após 30 minutos. Faça login novamente.'
        }
      : null;
  }

  async function handleAdminLogout() {
    await performAdminLogout(false);
  }

  function selectModule(mod: 'records' | 'loyalty') {
    activeModule = mod;
    feedback = null;
    if (mod === 'records') {
      fetchRecords();
    } else {
      fetchClients();
    }
  }

  // =========================================================================
  // AÇÕES: CADASTROS DE CLIENTES
  // =========================================================================
  async function fetchRecords() {
    loadingRecords = true;
    try {
      const params = new URLSearchParams();
      if (recQuery.trim()) params.set('q', recQuery.trim());
      if (recServiceFilter) params.set('service', recServiceFilter);
      if (recBirthMonthFilter) params.set('birthMonth', recBirthMonthFilter);

      const res = await fetch(`/api/admin/records?${params.toString()}`);
      if (res.status === 401) {
        authenticated = false;
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao carregar cadastros.' };
        return;
      }
      recordStats = data.stats;
      records = data.records || [];
    } catch {
      feedback = { type: 'error', text: 'Erro de rede ao carregar cadastros.' };
    } finally {
      loadingRecords = false;
    }
  }

  function openNewRecordForm() {
    editingRecordId = null;
    formName = '';
    formPhone = '';
    formBirthDate = '';
    formServices = [];
    formNotes = '';
    formAnamnesis = createEmptyAnamnesis();
    anamnesisExpanded = false;
    showRecordForm = true;
    feedback = null;
  }

  function openEditRecordForm(rec: ClientRecord, openAnamnesis = false) {
    editingRecordId = rec.id;
    formName = rec.name;
    formPhone = rec.phoneFormatted;
    formBirthDate = rec.birthDate || '';
    formServices = [...rec.services];
    formNotes = rec.notes || '';
    formAnamnesis = sanitizeAnamnesis(rec.anamnesis);
    anamnesisExpanded = openAnamnesis;
    recNewPass = '';
    recConfirmPass = '';
    recPassShow = false;
    recPassFeedback = null;
    showRecordForm = true;
    feedback = null;
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function gerarSenhaTemporaria(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let out = 'BR-';
    for (let i = 0; i < 8; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  async function handleResetRecordClientPassword() {
    recPassFeedback = null;
    if (recNewPass.length < 8) {
      recPassFeedback = { type: 'error', text: 'A nova senha deve ter no mínimo 8 caracteres.' };
      return;
    }
    if (recNewPass !== recConfirmPass) {
      recPassFeedback = { type: 'error', text: 'As senhas digitadas não conferem.' };
      return;
    }
    recPassSaving = true;
    try {
      const res = await fetch('/api/admin/client-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: formPhone,
          newPassword: recNewPass
        })
      });
      const data = await res.json();
      if (!res.ok) {
        recPassFeedback = { type: 'error', text: data.error || 'Erro ao atualizar senha.' };
        return;
      }
      recNewPass = '';
      recConfirmPass = '';
      recPassFeedback = { type: 'success', text: data.message };
    } catch {
      recPassFeedback = { type: 'error', text: 'Erro de conexão ao atualizar senha.' };
    } finally {
      recPassSaving = false;
    }
  }

  function openClientPwdModal(client: AdminClient) {
    pwdModalClient = client;
    pwdModalNew = '';
    pwdModalConfirm = '';
    pwdModalShow = false;
    pwdModalFeedback = null;
  }

  async function handleModalClientPassword(e: SubmitEvent) {
    e.preventDefault();
    if (!pwdModalClient) return;
    pwdModalFeedback = null;
    if (pwdModalNew.length < 8) {
      pwdModalFeedback = { type: 'error', text: 'A nova senha deve ter no mínimo 8 caracteres.' };
      return;
    }
    if (pwdModalNew !== pwdModalConfirm) {
      pwdModalFeedback = { type: 'error', text: 'As senhas digitadas não conferem.' };
      return;
    }
    pwdModalSaving = true;
    try {
      const res = await fetch('/api/admin/client-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: pwdModalClient.id,
          newPassword: pwdModalNew
        })
      });
      const data = await res.json();
      if (!res.ok) {
        pwdModalFeedback = { type: 'error', text: data.error || 'Erro ao atualizar senha.' };
        return;
      }
      pwdModalNew = '';
      pwdModalConfirm = '';
      pwdModalFeedback = { type: 'success', text: data.message };
      await fetchClients();
    } catch {
      pwdModalFeedback = { type: 'error', text: 'Erro de conexão ao atualizar senha.' };
    } finally {
      pwdModalSaving = false;
    }
  }

  function toggleRecordService(serviceId: string) {
    if (formServices.includes(serviceId)) {
      formServices = formServices.filter((id) => id !== serviceId);
    } else {
      formServices = [...formServices, serviceId];
    }
  }

  async function handleSaveRecord(e: SubmitEvent) {
    e.preventDefault();
    recordSaving = true;
    feedback = null;
    try {
      const payload = {
        name: formName.trim(),
        phone: formPhone,
        birthDate: formBirthDate,
        services: formServices,
        notes: formNotes,
        anamnesis: formAnamnesis
      };
      const url = editingRecordId ? `/api/admin/records/${editingRecordId}` : '/api/admin/records';
      const method = editingRecordId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível salvar o cadastro.' };
        return;
      }
      feedback = {
        type: 'success',
        text: editingRecordId
          ? `Cadastro de ${data.record.name} atualizado com sucesso!`
          : `Cliente ${data.record.name} cadastrada com sucesso!`
      };
      showRecordForm = false;
      editingRecordId = null;
      await fetchRecords();
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão ao salvar cadastro.' };
    } finally {
      recordSaving = false;
    }
  }

  async function handleDeleteRecord(rec: ClientRecord) {
    if (!confirm(`Excluir permanentemente o cadastro de ${rec.name}?`)) return;
    recordDeletingId = rec.id;
    feedback = null;
    try {
      const res = await fetch(`/api/admin/records/${rec.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível excluir o cadastro.' };
        return;
      }
      feedback = { type: 'success', text: `Cadastro de ${rec.name} removido.` };
      await fetchRecords();
    } finally {
      recordDeletingId = null;
    }
  }

  function exportRecordsCsv() {
    if (records.length === 0) return;
    const escapeCsv = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const header = ['Nome', 'Telefone', 'Nascimento', 'Serviços Realizados', 'Retorno / Observações'];
    const rows = records.map((r) => [
      escapeCsv(r.name),
      escapeCsv(r.phoneFormatted),
      escapeCsv(r.birthDate ? formatBirthDateBR(r.birthDate) : ''),
      escapeCsv(r.serviceNames.join('; ')),
      escapeCsv(r.notes)
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clientes-beautyroom-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // AÇÕES: CLUBE DE FIDELIDADE
  // =========================================================================
  async function fetchClients() {
    loadingClients = true;
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (onlyReady) params.set('ready', '1');

      const res = await fetch(`/api/admin/clients?${params.toString()}`);
      if (res.status === 401) {
        authenticated = false;
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao carregar clientes.' };
        return;
      }
      stats = data.stats;
      const normMods = normalizeModalitiesConfig(data.settings);
      settings = {
        ...data.settings,
        modalities: normMods
      };
      clients = data.clients || [];
      unlinkedRecords = data.unlinkedRecords || [];
      cfgModalities = {
        attendance: { ...normMods.attendance },
        referral: { ...normMods.referral },
        social: { ...normMods.social }
      };
    } catch {
      feedback = { type: 'error', text: 'Erro de rede ao buscar clientes.' };
    } finally {
      loadingClients = false;
    }
  }

  function openAwardModal(client: AdminClient, mod: LoyaltyModality = 'attendance') {
    awardingClient = client;
    awardModality = mod;
    awardDelta = getModalityConfig(mod).defaultPointsPerAction || 1;
    awardServiceId = 'cilios-tradicionais';
    awardCustomName = '';
    awardNote = '';
    feedback = null;
  }

  async function handleQuickAwardSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!quickTarget) {
      feedback = { type: 'error', text: 'Pesquise e selecione uma cliente antes de lançar pontos.' };
      return;
    }
    const pts = Number(quickPoints);
    if (!Number.isInteger(pts) || pts < 1 || pts > 20) {
      feedback = { type: 'error', text: 'Informe uma quantidade de pontos entre 1 e 20.' };
      return;
    }

    quickSubmitting = true;
    feedback = null;
    try {
      const modMeta = LOYALTY_MODALITY_META[quickModality];
      const payload: Record<string, unknown> = {
        modality: quickModality,
        delta: pts,
        serviceId:
          quickModality === 'attendance' &&
          quickServiceId !== 'outro' &&
          quickServiceId !== 'whatsapp-direto'
            ? quickServiceId
            : '',
        serviceName:
          quickModality === 'attendance'
            ? quickServiceId === 'outro'
              ? quickCustomName
              : quickServiceId === 'whatsapp-direto'
                ? 'Atendimento direto (WhatsApp / Estúdio)'
                : ''
            : quickCustomName.trim() || modMeta.defaultActionLabel,
        note: quickNote
      };
      if (quickTarget.kind === 'user') {
        payload.userId = quickTarget.id;
      } else {
        payload.recordId = quickTarget.id;
      }

      const res = await fetch('/api/admin/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao lançar pontos.' };
        return;
      }
      const newBal = data.client?.modalities?.[quickModality]?.balance ?? data.client?.pointsBalance ?? 0;
      feedback = {
        type: 'success',
        text: `+${pts} ponto${pts === 1 ? '' : 's'} em ${modMeta.label} lançado${pts === 1 ? '' : 's'} para ${quickTarget.name} (novo saldo: ${newBal} pts)!`
      };
      quickTarget = null;
      quickSearch = '';
      quickPoints = getModalityConfig(quickModality).defaultPointsPerAction || 1;
      quickCustomName = '';
      quickNote = '';
      await Promise.all([fetchClients(), fetchRecords()]);
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão ao lançar pontos.' };
    } finally {
      quickSubmitting = false;
    }
  }

  async function confirmAddPoint(e: SubmitEvent) {
    e.preventDefault();
    if (!awardingClient) return;
    const pts = Number(awardDelta);
    if (!Number.isInteger(pts) || pts < 1 || pts > 20) {
      feedback = { type: 'error', text: 'Informe uma quantidade de pontos entre 1 e 20.' };
      return;
    }
    actionBusyId = awardingClient.id;
    feedback = null;
    try {
      const modMeta = LOYALTY_MODALITY_META[awardModality];
      const res = await fetch('/api/admin/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: awardingClient.id,
          modality: awardModality,
          delta: pts,
          serviceId:
            awardModality === 'attendance' &&
            awardServiceId !== 'outro' &&
            awardServiceId !== 'whatsapp-direto'
              ? awardServiceId
              : '',
          serviceName:
            awardModality === 'attendance'
              ? awardServiceId === 'outro'
                ? awardCustomName
                : awardServiceId === 'whatsapp-direto'
                  ? 'Atendimento direto (WhatsApp / Estúdio)'
                  : ''
              : awardCustomName.trim() || modMeta.defaultActionLabel,
          note: awardNote
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao adicionar ponto.' };
        return;
      }
      const newBal = data.client?.modalities?.[awardModality]?.balance ?? data.client?.pointsBalance ?? 0;
      feedback = {
        type: 'success',
        text: `+${pts} ponto${pts === 1 ? '' : 's'} em ${modMeta.label} creditado${pts === 1 ? '' : 's'} para ${awardingClient.name} (novo saldo: ${newBal} pts).`
      };
      awardingClient = null;
      await fetchClients();
    } catch {
      feedback = { type: 'error', text: 'Erro ao creditar ponto.' };
    } finally {
      actionBusyId = null;
    }
  }

  async function handleQuickSubtract(client: AdminClient, mod: LoyaltyModality = 'attendance') {
    const modBal = getClientModality(client, mod).balance;
    const modMeta = LOYALTY_MODALITY_META[mod];
    if (modBal <= 0) return;
    if (!confirm(`Remover 1 ponto de ${modMeta.label} de ${client.name} (ajuste manual)?`)) return;
    actionBusyId = client.id;
    feedback = null;
    try {
      const res = await fetch('/api/admin/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: client.id,
          modality: mod,
          delta: -1,
          serviceName: `Estorno / ajuste manual (${modMeta.shortLabel})`,
          note: 'Correção realizada pelo painel admin'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível ajustar o saldo.' };
        return;
      }
      const newBal = data.client?.modalities?.[mod]?.balance ?? data.client?.pointsBalance ?? 0;
      feedback = {
        type: 'success',
        text: `-1 ponto ajustado em ${modMeta.label} de ${client.name} (saldo atual: ${newBal} pts).`
      };
      await fetchClients();
    } finally {
      actionBusyId = null;
    }
  }

  async function handleRedeem(client: AdminClient, mod: LoyaltyModality = 'attendance') {
    const modCfg = getModalityConfig(mod);
    const modMeta = LOYALTY_MODALITY_META[mod];
    const modBal = getClientModality(client, mod).balance;
    const cost = modCfg.pointsPerReward;
    if (modBal < cost) return;
    if (
      !confirm(
        `Confirmar resgate em ${modMeta.label} ("${modCfg.rewardTitle}") para ${client.name}?\nSerão descontados ${cost} pontos deste cartão.`
      )
    ) {
      return;
    }
    actionBusyId = client.id;
    feedback = null;
    try {
      const res = await fetch('/api/admin/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: client.id,
          modality: mod,
          rewardName: modCfg.rewardTitle
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao resgatar prêmio.' };
        return;
      }
      const newBal = data.client?.modalities?.[mod]?.balance ?? data.client?.pointsBalance ?? 0;
      feedback = {
        type: 'success',
        text: `🎉 Resgate de ${modMeta.label} registrado para ${client.name}! Saldo restante: ${newBal} pts.`
      };
      await fetchClients();
    } finally {
      actionBusyId = null;
    }
  }

  async function handleSaveSettings(e: SubmitEvent) {
    e.preventDefault();
    cfgSaving = true;
    feedback = null;
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modalities: {
            attendance: {
              pointsPerReward: Number(cfgModalities.attendance.pointsPerReward),
              defaultPointsPerAction: Number(cfgModalities.attendance.defaultPointsPerAction),
              rewardTitle: cfgModalities.attendance.rewardTitle.trim(),
              rewardDescription: cfgModalities.attendance.rewardDescription.trim(),
              isActive: true
            },
            referral: {
              pointsPerReward: Number(cfgModalities.referral.pointsPerReward),
              defaultPointsPerAction: Number(cfgModalities.referral.defaultPointsPerAction),
              rewardTitle: cfgModalities.referral.rewardTitle.trim(),
              rewardDescription: cfgModalities.referral.rewardDescription.trim(),
              isActive: true
            },
            social: {
              pointsPerReward: Number(cfgModalities.social.pointsPerReward),
              defaultPointsPerAction: Number(cfgModalities.social.defaultPointsPerAction),
              rewardTitle: cfgModalities.social.rewardTitle.trim(),
              rewardDescription: cfgModalities.social.rewardDescription.trim(),
              isActive: true
            }
          }
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao salvar configuração.' };
        return;
      }
      settings = {
        ...data.settings,
        modalities: normalizeModalitiesConfig(data.settings)
      };
      feedback = {
        type: 'success',
        text: 'Configurações das 3 modalidades atualizadas com sucesso para todas as clientes!'
      };
      await fetchClients();
    } finally {
      cfgSaving = false;
    }
  }

  onMount(() => {
    sessionTimeout = createSessionTimeout(() => performAdminLogout(true));
    checkSession();
    return () => {
      sessionTimeout?.destroy();
      sessionTimeout = null;
    };
  });
</script>

<svelte:head>
  <title>Painel Administrativo | Beauty Room</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="admin-page">
  <header class="admin-header">
    <a class="brand" href="/">
      <span class="brand-monogram">BR</span>
      <div class="brand-name">
        <span class="brand-title">BEAUTY ROOM</span>
        <span class="brand-sub">PAINEL ADMINISTRATIVO</span>
      </div>
    </a>

    <div class="header-right">
      <ThemeToggle />
      <a href="/conta" class="link-subtle">Área da Cliente</a>
      {#if authenticated}
        {#if currentAdmin}
          <span class="admin-user-pill" title={currentAdmin.displayName}>
            🔐 {currentAdmin.username}
          </span>
        {/if}
        <button type="button" class="btn-logout" onclick={openSecurityModal}>
          Segurança & 2FA
        </button>
        <button type="button" class="btn-logout" onclick={handleAdminLogout}>Sair</button>
      {/if}
    </div>
  </header>

  <main class="admin-wrap">
    {#if loading}
      <p class="center-muted">Verificando acesso...</p>
    {:else if !authenticated}
      <section class="login-box">
        <p class="eyebrow"><span></span> ACESSO RESTRITO · 2FA OBRIGATÓRIO</p>
        <h1>Painel Administrativo</h1>
        <p class="login-sub">
          Acesso exclusivo para <strong>andrei.giroto</strong> e <strong>thais.leite</strong> protegido por senha pessoal + Google Authenticator.
        </p>

        <div class="auth-switch" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'login'}
            class:active={authMode === 'login'}
            onclick={() => {
              authMode = 'login';
              loginStep = 'credentials';
              feedback = null;
            }}
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'setup'}
            class:active={authMode === 'setup'}
            onclick={() => {
              authMode = 'setup';
              feedback = null;
            }}
          >
            Primeiro acesso / Ativar 2FA
          </button>
        </div>

        {#if feedback}
          <div class="alert {feedback.type === 'error' ? 'alert-error' : 'alert-success'}">
            {feedback.text}
            {#if loginNeedsSetup}
              <div style="margin-top: 8px;">
                <button
                  type="button"
                  class="btn-dark-sm"
                  onclick={() => {
                    setupUsername = loginUsername.trim().toLowerCase();
                    authMode = 'setup';
                    loginNeedsSetup = false;
                    feedback = null;
                  }}
                >
                  Ir para Primeiro acesso →
                </button>
              </div>
            {/if}
          </div>
        {/if}

        {#if authMode === 'login'}
          {#if loginStep === 'credentials'}
            <form onsubmit={handleAdminCredentials} class="login-form">
              <div class="field">
                <label for="admin-user">Usuário</label>
                <input
                  id="admin-user"
                  type="text"
                  bind:value={loginUsername}
                  placeholder="andrei.giroto ou thais.leite"
                  autocomplete="username"
                  required
                />
              </div>

              <div class="field">
                <label for="admin-pass">Senha pessoal</label>
                <div class="password-input-wrap">
                  <input
                    id="admin-pass"
                    type={showAdminPassword ? 'text' : 'password'}
                    bind:value={adminPassword}
                    placeholder="Digite sua senha"
                    autocomplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    onclick={() => (showAdminPassword = !showAdminPassword)}
                    aria-label={showAdminPassword ? 'Ocultar senha' : 'Visualizar senha'}
                    aria-pressed={showAdminPassword}
                  >
                    {#if showAdminPassword}
                      <EyeOff size={18} />
                    {:else}
                      <Eye size={18} />
                    {/if}
                  </button>
                </div>
              </div>

              <button type="submit" class="btn-dark" disabled={loginSubmitting}>
                {loginSubmitting ? 'Verificando...' : 'Continuar para Google Authenticator'}
              </button>
            </form>
          {:else}
            <form onsubmit={handleAdminTotpVerify} class="login-form">
              <div class="totp-banner">
                <strong>Etapa 2 de 2 · {loginPendingName}</strong>
                <span>Abra o app <strong>Google Authenticator</strong> no celular e digite o código de 6 dígitos.</span>
              </div>

              <div class="field">
                <label for="admin-totp">Código de 6 dígitos (Google Authenticator)</label>
                <input
                  id="admin-totp"
                  class="otp-input"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  maxlength={6}
                  bind:value={loginTotpCode}
                  placeholder="000000"
                  required
                />
              </div>

              <button type="submit" class="btn-dark" disabled={loginSubmitting}>
                {loginSubmitting ? 'Validando código...' : 'Confirmar e Entrar'}
              </button>

              <button
                type="button"
                class="btn-ghost"
                onclick={() => {
                  loginStep = 'credentials';
                  loginTotpCode = '';
                  feedback = null;
                }}
              >
                ← Voltar para usuário e senha
              </button>
            </form>
          {/if}
        {:else if !setupQrDataUrl}
          <form onsubmit={handleSetupInit} class="login-form">
            <div class="totp-banner">
              <strong>Ativação segura (1ª vez)</strong>
              <span>Escolha seu usuário e informe a <strong>Chave de Ativação</strong> (em <code>_credenciais_locais</code>) para gerar seu QR Code exclusivo do Google Authenticator.</span>
            </div>

            <div class="field">
              <label for="setup-user">Usuário administrativo</label>
              <select id="setup-user" bind:value={setupUsername} required>
                <option value="" disabled>Selecione o usuário...</option>
                <option value="andrei.giroto">andrei.giroto (Andrei Giroto)</option>
                <option value="thais.leite">thais.leite (Thais Leite · Proprietária)</option>
              </select>
            </div>

            <div class="field">
              <label for="setup-key">Chave de ativação do servidor</label>
              <div class="password-input-wrap">
                <input
                  id="setup-key"
                  type={showSetupKey ? 'text' : 'password'}
                  bind:value={setupActivationKey}
                  placeholder="Informe a ADMIN_PASSWORD da VPS"
                  required
                />
                <button
                  type="button"
                  class="password-toggle-btn"
                  onclick={() => (showSetupKey = !showSetupKey)}
                  aria-label={showSetupKey ? 'Ocultar chave de ativação' : 'Visualizar chave de ativação'}
                  aria-pressed={showSetupKey}
                >
                  {#if showSetupKey}
                    <EyeOff size={18} />
                  {:else}
                    <Eye size={18} />
                  {/if}
                </button>
              </div>
            </div>

            <button type="submit" class="btn-dark" disabled={setupSubmitting}>
              {setupSubmitting ? 'Gerando QR Code...' : 'Gerar QR Code Google Authenticator'}
            </button>
          </form>
        {:else}
          <form onsubmit={handleSetupComplete} class="login-form">
            <div class="totp-banner">
              <strong>Passo final para {setupDisplayName} ({setupUsername})</strong>
              <span>1. Escaneie o QR Code no app <strong>Google Authenticator</strong><br />2. Defina sua senha pessoal (mín. 10 caracteres)<br />3. Digite o código de 6 dígitos gerado no app</span>
            </div>

            <div class="qr-box">
              <img src={setupQrDataUrl} alt="QR Code Google Authenticator" width="210" height="210" />
              <div class="manual-key-box">
                <span>Chave manual (se preferir digitar no app):</span>
                <code>{setupManualKey}</code>
                <button type="button" class="btn-ghost-sm" onclick={copyManualKey}>
                  {setupCopied ? '✓ Chave copiada' : 'Copiar chave'}
                </button>
              </div>
            </div>

            <div class="field">
              <label for="setup-pass">Crie sua senha pessoal (mín. 10 caracteres)</label>
              <div class="password-input-wrap">
                <input
                  id="setup-pass"
                  type={showSetupPassword ? 'text' : 'password'}
                  bind:value={setupPassword}
                  minlength={10}
                  autocomplete="new-password"
                  placeholder="Crie uma senha forte"
                  required
                />
                <button
                  type="button"
                  class="password-toggle-btn"
                  onclick={() => (showSetupPassword = !showSetupPassword)}
                  aria-label={showSetupPassword ? 'Ocultar senha' : 'Visualizar senha'}
                  aria-pressed={showSetupPassword}
                >
                  {#if showSetupPassword}
                    <EyeOff size={18} />
                  {:else}
                    <Eye size={18} />
                  {/if}
                </button>
              </div>
            </div>

            <div class="field">
              <label for="setup-pass2">Confirme sua senha pessoal</label>
              <div class="password-input-wrap">
                <input
                  id="setup-pass2"
                  type={showSetupConfirm ? 'text' : 'password'}
                  bind:value={setupConfirmPassword}
                  minlength={10}
                  autocomplete="new-password"
                  placeholder="Repita a senha"
                  required
                />
                <button
                  type="button"
                  class="password-toggle-btn"
                  onclick={() => (showSetupConfirm = !showSetupConfirm)}
                  aria-label={showSetupConfirm ? 'Ocultar confirmação de senha' : 'Visualizar confirmação de senha'}
                  aria-pressed={showSetupConfirm}
                >
                  {#if showSetupConfirm}
                    <EyeOff size={18} />
                  {:else}
                    <Eye size={18} />
                  {/if}
                </button>
              </div>
            </div>

            <div class="field">
              <label for="setup-totp">Código de 6 dígitos do Google Authenticator</label>
              <input
                id="setup-totp"
                class="otp-input"
                type="text"
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength={6}
                bind:value={setupTotpCode}
                placeholder="000000"
                required
              />
            </div>

            <button type="submit" class="btn-dark" disabled={setupSubmitting}>
              {setupSubmitting ? 'Ativando conta...' : 'Ativar Conta e Entrar'}
            </button>

            <button
              type="button"
              class="btn-ghost"
              onclick={() => {
                setupQrDataUrl = '';
                setupManualKey = '';
                feedback = null;
              }}
            >
              Cancelar / Trocar usuário
            </button>
          </form>
        {/if}
      </section>
    {:else}
      <!-- SELETOR PRINCIPAL COM OS 2 BOTÕES -->
      <section class="module-switcher" aria-label="Escolha o módulo do painel">
        <button
          type="button"
          class="module-btn {activeModule === 'records' ? 'active' : ''}"
          onclick={() => selectModule('records')}
        >
          <div class="module-icon">📋</div>
          <div class="module-content">
            <span class="module-kicker">CRM & PROMOÇÕES</span>
            <h2>Cadastros de Clientes</h2>
            <p>Fichas completas com telefone, aniversário, serviços realizados e observações de retorno.</p>
            <div class="module-pills">
              <span class="pill">{recordStats.totalRecords} cadastrada{recordStats.totalRecords === 1 ? '' : 's'}</span>
              {#if recordStats.birthdaysThisMonth > 0}
                <span class="pill gold">🎂 {recordStats.birthdaysThisMonth} aniversariante{recordStats.birthdaysThisMonth === 1 ? '' : 's'} em {getMonthLabel(recordStats.currentMonth)}</span>
              {/if}
            </div>
          </div>
        </button>

        <button
          type="button"
          class="module-btn {activeModule === 'loyalty' ? 'active' : ''}"
          onclick={() => selectModule('loyalty')}
        >
          <div class="module-icon">✦</div>
          <div class="module-content">
            <span class="module-kicker">CARTÃO DE PONTOS</span>
            <h2>Clube de Fidelidade</h2>
            <p>Confirme atendimentos (+1 ponto), registre resgates de prêmios e configure as regras.</p>
            <div class="module-pills">
              <span class="pill">{stats.totalClients} no clube</span>
              {#if stats.readyToRedeem > 0}
                <span class="pill gold">🎉 {stats.readyToRedeem} pronta{stats.readyToRedeem === 1 ? '' : 's'} p/ resgate</span>
              {/if}
            </div>
          </div>
        </button>
      </section>

      {#if feedback}
        <div class="alert {feedback.type === 'error' ? 'alert-error' : 'alert-success'}">
          {feedback.text}
        </div>
      {/if}

      {#if activeModule === null}
        <div class="welcome-choose">
          <p>Selecione acima <strong>Cadastros de Clientes</strong> ou <strong>Clube de Fidelidade</strong> para começar.</p>
        </div>
      {:else if activeModule === 'records'}
        <!-- =============================================================== -->
        <!-- MÓDULO 1: CADASTROS DE CLIENTES                                 -->
        <!-- =============================================================== -->
        <section class="section-box">
          <div class="section-top">
            <div>
              <p class="eyebrow"><span></span> GESTÃO DE CLIENTES & PROMOÇÕES</p>
              <h2 class="section-title">Cadastros de Clientes</h2>
            </div>
            <div class="section-actions">
              {#if records.length > 0}
                <button type="button" class="btn-ghost" onclick={exportRecordsCsv}>
                  ⬇ Exportar CSV ({records.length})
                </button>
              {/if}
              <button
                type="button"
                class="btn-award"
                onclick={() => (showRecordForm ? (showRecordForm = false) : openNewRecordForm())}
              >
                {showRecordForm ? 'Fechar formulário' : '+ Novo Cadastro'}
              </button>
            </div>
          </div>

          {#if showRecordForm}
            <form class="record-form-card" onsubmit={handleSaveRecord}>
              <div class="form-head">
                <h3>{editingRecordId ? 'Editar Cadastro da Cliente' : 'Novo Cadastro de Cliente'}</h3>
                <button
                  type="button"
                  class="btn-ghost-sm"
                  onclick={() => {
                    showRecordForm = false;
                    editingRecordId = null;
                  }}
                >
                  Cancelar
                </button>
              </div>

              <div class="form-grid-3">
                <div class="field">
                  <label for="rec-name">Nome da cliente *</label>
                  <input
                    id="rec-name"
                    type="text"
                    bind:value={formName}
                    placeholder="Ex.: Maria Silva"
                    required
                  />
                </div>

                <div class="field">
                  <label for="rec-phone">Telefone / WhatsApp *</label>
                  <input
                    id="rec-phone"
                    type="tel"
                    value={formPhone}
                    oninput={(e) => (formPhone = formatPhoneMask(e.currentTarget.value))}
                    placeholder="(11) 99999-9999"
                    required
                  />
                </div>

                <div class="field">
                  <label for="rec-birth">Data de nascimento</label>
                  <input id="rec-birth" type="date" bind:value={formBirthDate} />
                </div>
              </div>

              <div class="field">
                <span class="field-label-title">
                  Serviço(s) realizado(s) <small>({formServices.length} selecionado{formServices.length === 1 ? '' : 's'})</small>
                </span>
                <div class="services-cat-grid">
                  {#each CATEGORIES as cat}
                    <div class="cat-group">
                      <div class="cat-title">{cat.icon} {cat.title}</div>
                      <div class="checkbox-list">
                        {#each cat.services as srv}
                          {@const checked = formServices.includes(srv.id)}
                          <label class="checkbox-item {checked ? 'checked' : ''}">
                            <input
                              type="checkbox"
                              {checked}
                              onchange={() => toggleRecordService(srv.id)}
                            />
                            <span>{srv.name}</span>
                          </label>
                        {/each}
                      </div>
                    </div>
                  {/each}
                </div>
              </div>

              <div class="field">
                <label for="rec-notes">Retorno / Observações</label>
                <textarea
                  id="rec-notes"
                  rows={4}
                  bind:value={formNotes}
                  maxlength={1000}
                  placeholder="Anote preferências da cliente, previsão de retorno/manutenção, formato preferido, alergias ou ideias de promoções específicas..."
                ></textarea>
              </div>

              <AnamnesisEditor
                bind:value={formAnamnesis}
                bind:expanded={anamnesisExpanded}
                clientName={formName}
                recordId={editingRecordId}
              />

              <div class="form-submit-row">
                <button type="submit" class="btn-dark" disabled={recordSaving}>
                  {recordSaving
                    ? 'Salvando...'
                    : editingRecordId
                      ? 'Salvar Alterações'
                      : 'Salvar Cadastro da Cliente'}
                </button>
              </div>

              {#if editingRecordId}
                <div class="client-pwd-box">
                  <div class="pwd-box-head">
                    <div>
                      <strong>🔑 Trocar senha de acesso da cliente (`/conta`)</strong>
                      <span>Redefine a senha da conta vinculada ao WhatsApp {formPhone} e encerra sessões antigas.</span>
                    </div>
                    <div class="pwd-box-tools">
                      <button
                        type="button"
                        class="btn-ghost-sm"
                        onclick={() => {
                          const tmp = gerarSenhaTemporaria();
                          recNewPass = tmp;
                          recConfirmPass = tmp;
                          recPassShow = true;
                          recPassFeedback = null;
                        }}
                      >
                        Gerar senha
                      </button>
                      <button
                        type="button"
                        class="btn-ghost-sm"
                        onclick={() => (recPassShow = !recPassShow)}
                      >
                        {recPassShow ? 'Ocultar' : 'Mostrar'}
                      </button>
                    </div>
                  </div>

                  {#if recPassFeedback}
                    <div class="alert {recPassFeedback.type === 'error' ? 'alert-error' : 'alert-success'}" style="margin-bottom: 0;">
                      {recPassFeedback.text}
                    </div>
                  {/if}

                  <div class="pwd-fields-row">
                    <div class="field">
                      <label for="rec-new-pass">Nova senha (mín. 8 caracteres)</label>
                      <input
                        id="rec-new-pass"
                        type={recPassShow ? 'text' : 'password'}
                        bind:value={recNewPass}
                        placeholder="Digite ou gere uma nova senha"
                        autocomplete="new-password"
                      />
                    </div>
                    <div class="field">
                      <label for="rec-confirm-pass">Confirmar nova senha</label>
                      <input
                        id="rec-confirm-pass"
                        type={recPassShow ? 'text' : 'password'}
                        bind:value={recConfirmPass}
                        placeholder="Repita a nova senha"
                        autocomplete="new-password"
                      />
                    </div>
                    <button
                      type="button"
                      class="btn-award"
                      disabled={recPassSaving || !recNewPass}
                      onclick={handleResetRecordClientPassword}
                    >
                      {recPassSaving ? 'Salvando...' : 'Atualizar Senha'}
                    </button>
                  </div>
                </div>
              {/if}
            </form>
          {/if}

          <!-- Barra de Busca e Filtros para Promoções -->
          <div class="crm-filters">
            <form
              class="search-form"
              onsubmit={(e) => {
                e.preventDefault();
                fetchRecords();
              }}
            >
              <input
                type="search"
                bind:value={recQuery}
                placeholder="Buscar por nome, telefone ou observação..."
              />
              <button type="submit" class="btn-dark-sm">Buscar</button>
            </form>

            <div class="filter-selects">
              <select bind:value={recServiceFilter} onchange={() => fetchRecords()} aria-label="Filtrar por serviço">
                <option value="">Todos os serviços</option>
                {#each serviceOptions as srv}
                  <option value={srv.id}>{srv.name}</option>
                {/each}
              </select>

              <select bind:value={recBirthMonthFilter} onchange={() => fetchRecords()} aria-label="Filtrar por mês de aniversário">
                <option value="">Todos os meses (aniversário)</option>
                {#each MONTHS as m}
                  <option value={String(m.value)}>{m.label}</option>
                {/each}
              </select>

              <button
                type="button"
                class="btn-bday {recBirthMonthFilter === String(recordStats.currentMonth) ? 'active' : ''}"
                onclick={() => {
                  recBirthMonthFilter =
                    recBirthMonthFilter === String(recordStats.currentMonth)
                      ? ''
                      : String(recordStats.currentMonth);
                  fetchRecords();
                }}
              >
                🎂 Aniversariantes do mês
              </button>

              {#if recQuery || recServiceFilter || recBirthMonthFilter}
                <button
                  type="button"
                  class="btn-ghost-sm"
                  onclick={() => {
                    recQuery = '';
                    recServiceFilter = '';
                    recBirthMonthFilter = '';
                    fetchRecords();
                  }}
                >
                  Limpar filtros
                </button>
              {/if}
            </div>
          </div>

          {#if loadingRecords}
            <p class="center-muted">Carregando cadastros...</p>
          {:else if records.length === 0}
            <div class="empty-card">
              {#if recQuery || recServiceFilter || recBirthMonthFilter}
                Nenhuma cliente encontrada com esses filtros.
              {:else}
                Ainda não há clientes cadastradas nesta ficha. Clique em <strong>+ Novo Cadastro</strong> para registrar a primeira!
              {/if}
            </div>
          {:else}
            <div class="records-list">
              {#each records as rec (rec.id)}
                {@const isBirthdayMonth = rec.birthMonth === recordStats.currentMonth}
                <article class="record-card {isBirthdayMonth ? 'bday-highlight' : ''}">
                  <div class="record-top">
                    <div>
                      <div class="client-name-row">
                        <h3>{rec.name}</h3>
                        {#if isBirthdayMonth}
                          <span class="ready-badge">🎂 Aniversariante do mês</span>
                        {/if}
                        {#if rec.loyaltyPoints !== null}
                          <span class="loyalty-link-badge">
                            ✦ Fidelidade: {rec.loyaltyPoints}/{settings.pointsPerReward} pts
                          </span>
                        {/if}
                        {#if rec.hasAnamnesis}
                          <span class="anamnesis-filled-badge">
                            📋 Anamnese preenchida
                          </span>
                        {/if}
                      </div>
                      <p class="client-contact">
                        📱 {rec.phoneFormatted}
                        · 🎂 Nascimento: <strong>{formatBirthDateBR(rec.birthDate)}</strong>
                      </p>
                    </div>

                    <div class="record-actions">
                      <a
                        href={`https://api.whatsapp.com/send?phone=55${rec.phone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="btn-wpp-sm"
                      >
                        WhatsApp
                      </a>
                      <button type="button" class="btn-ghost" onclick={() => openEditRecordForm(rec, true)}>
                        📋 Anamnese
                      </button>
                      <button type="button" class="btn-ghost" onclick={() => openEditRecordForm(rec)}>
                        Editar
                      </button>
                      <button
                        type="button"
                        class="btn-danger-ghost"
                        disabled={recordDeletingId === rec.id}
                        onclick={() => handleDeleteRecord(rec)}
                      >
                        Excluir
                      </button>
                    </div>
                  </div>

                  {#if rec.serviceNames.length > 0}
                    <div class="service-tags">
                      {#each rec.serviceNames as sName}
                        <span class="srv-tag">{sName}</span>
                      {/each}
                    </div>
                  {:else}
                    <p class="muted-small">Nenhum serviço marcado ainda.</p>
                  {/if}

                  {#if rec.notes}
                    <div class="notes-box">
                      <span class="notes-label">Retorno / Observações:</span>
                      <p>{rec.notes}</p>
                    </div>
                  {/if}
                </article>
              {/each}
            </div>
          {/if}
        </section>
      {:else}
        <!-- =============================================================== -->
        <!-- MÓDULO 2: CLUBE DE FIDELIDADE                                   -->
        <!-- =============================================================== -->
        <section class="section-box">
          <div class="kpi-grid">
            <div class="kpi-card">
              <span class="kpi-label">Clientes no Clube</span>
              <strong>{stats.totalClients}</strong>
            </div>
            <div class="kpi-card highlight">
              <span class="kpi-label">Prontas p/ resgate (≥ {settings.pointsPerReward} pts)</span>
              <strong>{stats.readyToRedeem}</strong>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">Pontos concedidos</span>
              <strong>{stats.totalLifetimePoints}</strong>
            </div>
            <div class="kpi-card">
              <span class="kpi-label">Prêmios resgatados</span>
              <strong>{stats.totalRewardsRedeemed}</strong>
            </div>
          </div>

          <div class="admin-tabs">
            <button
              type="button"
              class:active={loyaltyTab === 'clients'}
              onclick={() => (loyaltyTab = 'clients')}
            >
              Clientes & Pontos
            </button>
            <button
              type="button"
              class:active={loyaltyTab === 'settings'}
              onclick={() => (loyaltyTab = 'settings')}
            >
              Configurar Prêmio ({settings.pointsPerReward} pts)
            </button>
          </div>

          {#if loyaltyTab === 'clients'}
            <!-- PAINEL DE LANÇAMENTO RÁPIDO DE PONTOS (INCLUI CLIENTES DO WHATSAPP / CADASTROS) -->
            <form class="quick-award-card" onsubmit={handleQuickAwardSubmit}>
              <div class="quick-award-head">
                <div>
                  <span class="module-kicker">ATENDIMENTO DIRETO / WHATSAPP OU SITE</span>
                  <h3>✦ Lançar Pontos para Cliente</h3>
                </div>
                <span class="quick-hint">Pesquise qualquer cliente do Clube ou de Cadastros de Clientes e insira os pontos livremente.</span>
              </div>

              {#if !quickTarget}
                <div class="quick-picker">
                  <div class="field">
                    <label for="quick-search">1. Pesquisar e selecionar a cliente</label>
                    <input
                      id="quick-search"
                      type="search"
                      bind:value={quickSearch}
                      placeholder="Digite o nome ou WhatsApp da cliente..."
                    />
                  </div>

                  {#if quickCandidates.length === 0}
                    <p class="muted-small">
                      Nenhuma cliente encontrada com esse termo. Se for uma cliente nova sem conta, cadastre primeiro em <strong>Cadastros de Clientes</strong>.
                    </p>
                  {:else}
                    <div class="candidate-grid">
                      {#each quickCandidates as cand (`${cand.kind}:${cand.id}`)}
                        <button
                          type="button"
                          class="candidate-btn"
                          onclick={() => {
                            quickTarget = cand;
                            quickPoints = getModalityConfig(quickModality).defaultPointsPerAction || 1;
                            feedback = null;
                          }}
                        >
                          <div class="cand-name">{cand.name}</div>
                          <div class="cand-meta">
                            <span>{cand.phoneFormatted}</span>
                            {#if cand.kind === 'user'}
                              <span class="cand-pill">
                                ✨{getClientModality(cand, 'attendance').balance} · 🤝{getClientModality(cand, 'referral').balance} · 📲{getClientModality(cand, 'social').balance}
                              </span>
                            {:else}
                              <span class="cand-pill studio">📋 Cadastro do Estúdio</span>
                            {/if}
                          </div>
                        </button>
                      {/each}
                    </div>
                  {/if}
                </div>
              {:else}
                <div class="selected-target-bar">
                  <div>
                    <strong>{quickTarget.name}</strong> · {quickTarget.phoneFormatted}
                    <span class="target-sub">
                      {#if quickTarget.kind === 'user'}
                        Saldos atuais:
                        <strong>✨ {getClientModality(quickTarget, 'attendance').balance}/{getModalityConfig('attendance').pointsPerReward}</strong> ·
                        <strong>🤝 {getClientModality(quickTarget, 'referral').balance}/{getModalityConfig('referral').pointsPerReward}</strong> ·
                        <strong>📲 {getClientModality(quickTarget, 'social').balance}/{getModalityConfig('social').pointsPerReward}</strong>
                      {:else}
                        Cadastro do Estúdio (0 pts — os pontos ficarão vinculados ao WhatsApp dela)
                      {/if}
                    </span>
                  </div>
                  <button
                    type="button"
                    class="btn-ghost-sm"
                    onclick={() => (quickTarget = null)}
                  >
                    Trocar cliente
                  </button>
                </div>

                <div class="field">
                  <span class="field-label-title">Modalidade de pontuação</span>
                  <div class="modality-selector-grid">
                    {#each LOYALTY_MODALITY_KEYS as modKey}
                      {@const meta = LOYALTY_MODALITY_META[modKey]}
                      {@const mCfg = getModalityConfig(modKey)}
                      <button
                        type="button"
                        class="modality-pill-btn {quickModality === modKey ? 'active' : ''}"
                        onclick={() => {
                          quickModality = modKey;
                          quickPoints = mCfg.defaultPointsPerAction || 1;
                          quickCustomName = '';
                        }}
                      >
                        <span class="mod-pill-icon">{meta.icon}</span>
                        <div>
                          <strong>{meta.label}</strong>
                          <small>Meta: {mCfg.pointsPerReward} pts</small>
                        </div>
                      </button>
                    {/each}
                  </div>
                </div>

                <div class="quick-fields-row">
                  <div class="field">
                    <label for="quick-pts">Quantidade de pontos</label>
                    <div class="pts-picker-row">
                      {#each [1, 2, 3, 5] as preset}
                        <button
                          type="button"
                          class="preset-pt-btn {quickPoints === preset ? 'active' : ''}"
                          onclick={() => (quickPoints = preset)}
                        >
                          +{preset}
                        </button>
                      {/each}
                      <input
                        id="quick-pts"
                        type="number"
                        min={1}
                        max={20}
                        bind:value={quickPoints}
                        class="pts-num-input"
                        required
                      />
                    </div>
                  </div>

                  {#if quickModality === 'attendance'}
                    <div class="field">
                      <label for="quick-srv">Procedimento realizado</label>
                      <select id="quick-srv" bind:value={quickServiceId}>
                        <option value="whatsapp-direto">Atendimento direto (WhatsApp / Estúdio)</option>
                        {#each serviceOptions as srv}
                          <option value={srv.id}>{srv.name}</option>
                        {/each}
                        <option value="outro">Outro procedimento (digitar)</option>
                      </select>
                    </div>
                  {:else}
                    <div class="field">
                      <label for="quick-custom">
                        {quickModality === 'referral'
                          ? 'Quem foi indicada? (opcional)'
                          : 'Rede social / @perfil (opcional)'}
                      </label>
                      <input
                        id="quick-custom"
                        type="text"
                        bind:value={quickCustomName}
                        placeholder={quickModality === 'referral'
                          ? 'Ex.: Indicação da amiga Ana Clara'
                          : 'Ex.: Marcação nos Stories do Instagram'}
                      />
                    </div>
                  {/if}
                </div>

                {#if quickModality === 'attendance' && quickServiceId === 'outro'}
                  <div class="field">
                    <label for="quick-custom-att">Nome do procedimento</label>
                    <input
                      id="quick-custom-att"
                      type="text"
                      bind:value={quickCustomName}
                      placeholder="Ex.: Manutenção especial"
                      required
                    />
                  </div>
                {/if}

                <div class="quick-bottom-row">
                  <div class="field" style="flex: 1;">
                    <label for="quick-note">Observação (opcional)</label>
                    <input
                      id="quick-note"
                      type="text"
                      bind:value={quickNote}
                      placeholder={quickModality === 'referral'
                        ? 'Ex.: Amiga concluiu procedimento em 21/12'
                        : quickModality === 'social'
                          ? 'Ex.: Postou foto e marcou @beautyroom'
                          : 'Ex.: Agendou direto pelo WhatsApp / migração cartão físico'}
                    />
                  </div>
                  <button type="submit" class="btn-dark" disabled={quickSubmitting}>
                    {quickSubmitting
                      ? 'Lançando...'
                      : `Lançar +${quickPoints} pt${quickPoints === 1 ? '' : 's'} (${LOYALTY_MODALITY_META[quickModality].shortLabel})`}
                  </button>
                </div>
              {/if}
            </form>

            <div class="toolbar">
              <form
                class="search-form"
                onsubmit={(e) => {
                  e.preventDefault();
                  fetchClients();
                }}
              >
                <input
                  type="search"
                  bind:value={searchQuery}
                  placeholder="Filtrar lista por nome, WhatsApp ou e-mail..."
                />
                <button type="submit" class="btn-dark-sm">Buscar</button>
              </form>

              <label class="filter-toggle">
                <input
                  type="checkbox"
                  bind:checked={onlyReady}
                  onchange={() => fetchClients()}
                />
                Mostrar só prontas para resgate
              </label>
            </div>

            {#if loadingClients}
              <p class="center-muted">Atualizando lista...</p>
            {:else if clients.length === 0}
              <div class="empty-card">
                Nenhuma cliente com pontos no Clube de Fidelidade para este filtro. Use o painel <strong>Lançar Pontos para Cliente</strong> acima para selecionar qualquer cliente cadastrada!
              </div>
            {:else}
              <div class="client-list">
                {#each clients as client (client.id)}
                  {@const anyReady = LOYALTY_MODALITY_KEYS.some(
                    (k) => getClientModality(client, k).balance >= getModalityConfig(k).pointsPerReward
                  )}
                  <article class="client-card {anyReady ? 'ready' : ''}">
                    <div class="client-main">
                      <div class="client-info">
                        <div class="client-name-row">
                          <h3>{client.name}</h3>
                          {#if anyReady}
                            <span class="ready-badge">🎉 Pronta p/ resgate</span>
                          {/if}
                          {#if client.hasWebAccount === false}
                            <span class="loyalty-link-badge">📋 Via Estúdio (sem senha web ainda)</span>
                          {/if}
                        </div>
                        <p class="client-contact">
                          {client.phoneFormatted}{#if client.email} · {client.email}{/if}
                        </p>
                      </div>

                      <div class="client-actions">
                        <button
                          type="button"
                          class="btn-award"
                          disabled={actionBusyId === client.id}
                          onclick={() => openAwardModal(client, 'attendance')}
                        >
                          + Pontos
                        </button>

                        <button
                          type="button"
                          class="btn-ghost"
                          onclick={() => openClientPwdModal(client)}
                          title="Trocar senha de acesso da cliente em /conta"
                        >
                          🔑 Senha
                        </button>

                        <button
                          type="button"
                          class="btn-ghost"
                          onclick={() =>
                            (expandedHistoryId = expandedHistoryId === client.id ? null : client.id)}
                        >
                          {expandedHistoryId === client.id ? 'Ocultar histórico' : 'Histórico'}
                        </button>
                      </div>
                    </div>

                    <div class="client-modalities-grid">
                      {#each LOYALTY_MODALITY_KEYS as modKey}
                        {@const meta = LOYALTY_MODALITY_META[modKey]}
                        {@const mCfg = getModalityConfig(modKey)}
                        {@const mBal = getClientModality(client, modKey)}
                        {@const mReady = mBal.balance >= mCfg.pointsPerReward}
                        <div class="mod-meter-card {mReady ? 'ready' : ''}">
                          <div class="mod-meter-top">
                            <span class="mod-meter-title">{meta.icon} {meta.shortLabel}</span>
                            <span class="mod-meter-score">
                              <strong>{mBal.balance}</strong>/{mCfg.pointsPerReward}
                            </span>
                          </div>
                          <div class="mod-meter-bar">
                            <div
                              class="mod-meter-fill"
                              style="width: {Math.min(100, Math.round((mBal.balance / Math.max(1, mCfg.pointsPerReward)) * 100))}%"
                            ></div>
                          </div>
                          <div class="mod-meter-foot">
                            <span class="mod-meter-redeems">{mBal.redeemed} resgate{mBal.redeemed === 1 ? '' : 's'}</span>
                            <div class="mod-meter-btns">
                              <button
                                type="button"
                                class="mod-mini-btn add"
                                disabled={actionBusyId === client.id}
                                onclick={() => openAwardModal(client, modKey)}
                                title={`Adicionar pontos em ${meta.label}`}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                class="mod-mini-btn"
                                disabled={mBal.balance <= 0 || actionBusyId === client.id}
                                onclick={() => handleQuickSubtract(client, modKey)}
                                title={`Remover 1 ponto em ${meta.label}`}
                              >
                                -1
                              </button>
                              {#if mReady}
                                <button
                                  type="button"
                                  class="mod-mini-btn redeem"
                                  disabled={actionBusyId === client.id}
                                  onclick={() => handleRedeem(client, modKey)}
                                >
                                  🎁 Resgatar
                                </button>
                              {/if}
                            </div>
                          </div>
                        </div>
                      {/each}
                    </div>

                    {#if expandedHistoryId === client.id}
                      <div class="client-history">
                        {#if client.history.length === 0}
                          <p class="no-hist">Sem movimentações registradas ainda.</p>
                        {:else}
                          {#each client.history as h (h.id)}
                            {@const hMeta = LOYALTY_MODALITY_META[h.modality || 'attendance']}
                            <div class="hist-row">
                              <div>
                                <span class="hist-mod-tag">{hMeta.icon} {hMeta.shortLabel}</span>
                                <strong>{h.serviceName}</strong>
                                {#if h.note}
                                  <span class="hist-note"> — {h.note}</span>
                                {/if}
                                <div class="hist-date">{formatDateBR(h.createdAt)}</div>
                              </div>
                              <span class="hist-delta {h.delta > 0 ? 'pos' : 'neg'}">
                                {h.delta > 0 ? `+${h.delta}` : h.delta} (saldo {h.balanceAfter})
                              </span>
                            </div>
                          {/each}
                        {/if}
                      </div>
                    {/if}
                  </article>
                {/each}
              </div>
            {/if}
          {:else}
            <form class="settings-card" onsubmit={handleSaveSettings}>
              <h2>Regras e Prêmios do Clube Fidelidade (3 Modalidades)</h2>
              <p class="settings-hint">
                Cada modalidade tem sua própria meta, pontuação padrão por lançamento e prêmio exclusivo. As alterações refletem imediatamente na área da cliente (`/conta`).
              </p>

              <div class="settings-modalities-list">
                {#each LOYALTY_MODALITY_KEYS as modKey}
                  {@const meta = LOYALTY_MODALITY_META[modKey]}
                  <div class="settings-mod-block">
                    <h3>{meta.icon} {meta.label}</h3>
                    <div class="settings-mod-grid">
                      <div class="field">
                        <label for={`cfg-goal-${modKey}`}>Meta de pontos para o prêmio</label>
                        <input
                          id={`cfg-goal-${modKey}`}
                          type="number"
                          min={1}
                          max={50}
                          bind:value={cfgModalities[modKey].pointsPerReward}
                          required
                        />
                      </div>
                      <div class="field">
                        <label for={`cfg-def-${modKey}`}>Pontos padrão por lançamento</label>
                        <input
                          id={`cfg-def-${modKey}`}
                          type="number"
                          min={1}
                          max={20}
                          bind:value={cfgModalities[modKey].defaultPointsPerAction}
                          required
                        />
                      </div>
                    </div>

                    <div class="field">
                      <label for={`cfg-title-${modKey}`}>Nome do prêmio</label>
                      <input
                        id={`cfg-title-${modKey}`}
                        type="text"
                        bind:value={cfgModalities[modKey].rewardTitle}
                        maxlength={100}
                        required
                      />
                    </div>

                    <div class="field">
                      <label for={`cfg-desc-${modKey}`}>Descrição / regulamento exibido para a cliente</label>
                      <textarea
                        id={`cfg-desc-${modKey}`}
                        rows={2}
                        bind:value={cfgModalities[modKey].rewardDescription}
                        maxlength={320}
                      ></textarea>
                    </div>
                  </div>
                {/each}
              </div>

              <button type="submit" class="btn-dark" disabled={cfgSaving}>
                {cfgSaving ? 'Salvando...' : 'Salvar configurações das 3 modalidades'}
              </button>
            </form>
          {/if}
        </section>
      {/if}
    {/if}
  </main>

  {#if awardingClient}
    <div
      class="modal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) awardingClient = null;
      }}
    >
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Creditar pontos">
        <h3>Lançar pontos para {awardingClient.name}</h3>
        <p class="modal-sub">
          Saldo em <strong>{LOYALTY_MODALITY_META[awardModality].label}</strong>:
          <strong>{getClientModality(awardingClient, awardModality).balance}</strong> /
          {getModalityConfig(awardModality).pointsPerReward} pontos
        </p>

        <form onsubmit={confirmAddPoint} class="modal-form">
          <div class="field">
            <span class="field-label-title">Modalidade</span>
            <div class="modality-selector-grid compact">
              {#each LOYALTY_MODALITY_KEYS as modKey}
                {@const meta = LOYALTY_MODALITY_META[modKey]}
                <button
                  type="button"
                  class="modality-pill-btn {awardModality === modKey ? 'active' : ''}"
                  onclick={() => {
                    awardModality = modKey;
                    awardDelta = getModalityConfig(modKey).defaultPointsPerAction || 1;
                    awardCustomName = '';
                  }}
                >
                  <span>{meta.icon}</span>
                  <strong>{meta.shortLabel}</strong>
                </button>
              {/each}
            </div>
          </div>

          <div class="field">
            <label for="award-qty">Quantidade de pontos</label>
            <div class="pts-picker-row">
              {#each [1, 2, 3, 5] as preset}
                <button
                  type="button"
                  class="preset-pt-btn {awardDelta === preset ? 'active' : ''}"
                  onclick={() => (awardDelta = preset)}
                >
                  +{preset}
                </button>
              {/each}
              <input
                id="award-qty"
                type="number"
                min={1}
                max={20}
                bind:value={awardDelta}
                class="pts-num-input"
                required
              />
            </div>
          </div>

          {#if awardModality === 'attendance'}
            <div class="field">
              <label for="award-srv">Procedimento concluído</label>
              <select id="award-srv" bind:value={awardServiceId}>
                <option value="whatsapp-direto">Atendimento direto (WhatsApp / Estúdio)</option>
                {#each serviceOptions as srv}
                  <option value={srv.id}>{srv.name}</option>
                {/each}
                <option value="outro">Outro procedimento (digitar)</option>
              </select>
            </div>

            {#if awardServiceId === 'outro'}
              <div class="field">
                <label for="award-custom">Nome do procedimento</label>
                <input
                  id="award-custom"
                  type="text"
                  bind:value={awardCustomName}
                  placeholder="Ex.: Retoque especial"
                  required
                />
              </div>
            {/if}
          {:else}
            <div class="field">
              <label for="award-custom-mod">
                {awardModality === 'referral'
                  ? 'Quem foi indicada? (opcional)'
                  : 'Rede social / @perfil (opcional)'}
              </label>
              <input
                id="award-custom-mod"
                type="text"
                bind:value={awardCustomName}
                placeholder={awardModality === 'referral'
                  ? 'Ex.: Indicação da amiga Julia'
                  : 'Ex.: Marcação no Instagram Stories'}
              />
            </div>
          {/if}

          <div class="field">
            <label for="award-note">Observação (opcional)</label>
            <input
              id="award-note"
              type="text"
              bind:value={awardNote}
              placeholder="Ex.: Atendimento via WhatsApp"
            />
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-ghost" onclick={() => (awardingClient = null)}>
              Cancelar
            </button>
            <button type="submit" class="btn-award" disabled={actionBusyId !== null}>
              Confirmar +{awardDelta} Ponto{awardDelta === 1 ? '' : 's'}
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}

  {#if pwdModalClient}
    <div
      class="modal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) pwdModalClient = null;
      }}
    >
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Trocar senha da cliente">
        <h3>🔑 Trocar senha de {pwdModalClient.name}</h3>
        <p class="modal-sub">
          WhatsApp: <strong>{pwdModalClient.phoneFormatted}</strong> — define a nova senha de acesso em <code>/conta</code> e encerra sessões antigas.
        </p>

        {#if pwdModalFeedback}
          <div class="alert {pwdModalFeedback.type === 'error' ? 'alert-error' : 'alert-success'}">
            {pwdModalFeedback.text}
          </div>
        {/if}

        <form onsubmit={handleModalClientPassword} class="modal-form">
          <div class="pwd-box-tools">
            <button
              type="button"
              class="btn-ghost-sm"
              onclick={() => {
                const tmp = gerarSenhaTemporaria();
                pwdModalNew = tmp;
                pwdModalConfirm = tmp;
                pwdModalShow = true;
                pwdModalFeedback = null;
              }}
            >
              Gerar senha forte
            </button>
            <button
              type="button"
              class="btn-ghost-sm"
              onclick={() => (pwdModalShow = !pwdModalShow)}
            >
              {pwdModalShow ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>

          <div class="field">
            <label for="modal-cli-pass">Nova senha (mín. 8 caracteres)</label>
            <input
              id="modal-cli-pass"
              type={pwdModalShow ? 'text' : 'password'}
              bind:value={pwdModalNew}
              minlength={8}
              autocomplete="new-password"
              required
            />
          </div>

          <div class="field">
            <label for="modal-cli-pass2">Confirmar nova senha</label>
            <input
              id="modal-cli-pass2"
              type={pwdModalShow ? 'text' : 'password'}
              bind:value={pwdModalConfirm}
              minlength={8}
              autocomplete="new-password"
              required
            />
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-ghost" onclick={() => (pwdModalClient = null)}>
              Fechar
            </button>
            <button type="submit" class="btn-award" disabled={pwdModalSaving}>
              {pwdModalSaving ? 'Salvando...' : 'Atualizar Senha'}
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}

  {#if showSecurityModal}
    <div
      class="modal-backdrop"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) showSecurityModal = false;
      }}
    >
      <div class="modal-card modal-wide" role="dialog" aria-modal="true" aria-label="Segurança e 2FA">
        <div class="form-head" style="margin-bottom: 12px;">
          <h3>Segurança & Google Authenticator</h3>
          <button type="button" class="btn-ghost-sm" onclick={() => (showSecurityModal = false)}>
            Fechar
          </button>
        </div>

        {#if secFeedback}
          <div class="alert {secFeedback.type === 'error' ? 'alert-error' : 'alert-success'}">
            {secFeedback.text}
          </div>
        {/if}

        <div class="sec-accounts">
          <h4>Contas administrativas autorizadas</h4>
          {#each adminAccounts as acc (acc.username)}
            <div class="sec-acc-row">
              <div>
                <strong>{acc.username}</strong> ({acc.displayName})
                <div class="hist-date">
                  {acc.isConfigured && acc.totpEnabled
                    ? '✓ Senha + Google Authenticator ativos'
                    : '⏳ Aguardando primeiro acesso'}
                </div>
              </div>
              {#if acc.isConfigured}
                <button
                  type="button"
                  class="btn-danger-ghost"
                  disabled={secBusy}
                  onclick={() => handleResetAdminAccount(acc.username)}
                >
                  Redefinir 2FA / Senha
                </button>
              {/if}
            </div>
          {/each}
        </div>

        <form onsubmit={handleChangeAdminPassword} class="modal-form" style="margin-top: 16px;">
          <div class="field">
            <label for="sec-totp">Seu código atual do Google Authenticator (obrigatório p/ confirmar)</label>
            <input
              id="sec-totp"
              class="otp-input"
              type="text"
              inputmode="numeric"
              maxlength={6}
              bind:value={secTotpCode}
              placeholder="000000"
              required
            />
          </div>

          <div class="field">
            <label for="sec-cur">Sua senha atual (para trocar de senha)</label>
            <input id="sec-cur" type="password" bind:value={secCurrentPass} autocomplete="current-password" required />
          </div>

          <div class="field">
            <label for="sec-new">Nova senha (mín. 10 caracteres)</label>
            <input id="sec-new" type="password" bind:value={secNewPass} minlength={10} autocomplete="new-password" required />
          </div>

          <button type="submit" class="btn-dark" disabled={secBusy}>
            {secBusy ? 'Salvando...' : 'Atualizar minha senha'}
          </button>
        </form>
      </div>
    </div>
  {/if}
</div>

<style>
  .admin-page {
    min-height: 100vh;
    background: var(--cream);
    color: var(--ink);
  }
  .admin-header {
    height: 76px;
    padding: 0 clamp(16px, 5vw, 7.2%);
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--header-bg);
    border-bottom: 1px solid var(--line);
    position: sticky;
    top: 0;
    z-index: 20;
  }
  .header-right {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .link-subtle {
    font-size: 12px;
    color: var(--brown);
    font-weight: 600;
  }
  .btn-logout {
    border: 1px solid var(--line);
    background: var(--ivory);
    padding: 7px 14px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }

  .admin-wrap {
    max-width: 1120px;
    margin: 0 auto;
    padding: 28px 18px 80px;
  }
  .center-muted {
    text-align: center;
    color: var(--muted);
    padding: 40px 0;
  }

  .login-box {
    max-width: 440px;
    margin: 40px auto;
    background: var(--ivory);
    border: 1px solid rgba(189, 150, 94, 0.3);
    border-radius: 20px;
    padding: 30px;
    box-shadow: 0 18px 40px rgba(62, 42, 32, 0.08);
  }
  .login-box h1 {
    font: 500 28px 'Playfair Display', serif;
    color: var(--espresso);
    margin: 12px 0 8px;
  }
  .login-sub {
    font-size: 13.5px;
    color: var(--muted);
    line-height: 1.5;
    margin-bottom: 18px;
  }
  .login-form {
    display: grid;
    gap: 12px;
  }
  .login-form label,
  .field label,
  .field-label-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--espresso);
  }
  .field-label-title small {
    font-weight: 400;
    color: var(--muted);
  }

  .login-form input,
  .field input,
  .field select,
  .field textarea,
  .search-form input,
  .filter-selects select {
    width: 100%;
    padding: 11px 13px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-input);
    font-family: inherit;
    font-size: 14px;
    color: var(--ink);
  }
  .password-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }
  .password-input-wrap input {
    padding-right: 42px;
  }
  .password-input-wrap input::-ms-reveal,
  .password-input-wrap input::-ms-clear {
    display: none;
  }
  .password-toggle-btn {
    position: absolute;
    right: 6px;
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    display: grid;
    place-content: center;
    cursor: pointer;
    transition: color 0.15s, background 0.15s;
  }
  .password-toggle-btn:hover {
    color: var(--espresso);
    background: rgba(62, 42, 32, 0.06);
  }

  /* Seletor Principal: 2 botões grandes */
  .module-switcher {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 24px;
  }
  .module-btn {
    text-align: left;
    display: flex;
    align-items: flex-start;
    gap: 16px;
    padding: 22px 24px;
    border-radius: 20px;
    border: 1.5px solid rgba(189, 150, 94, 0.35);
    background: var(--ivory);
    color: var(--ink);
    cursor: pointer;
    transition: all 0.22s ease;
    box-shadow: 0 8px 24px rgba(62, 42, 32, 0.05);
  }
  .module-btn:hover {
    border-color: var(--gold);
    transform: translateY(-2px);
    box-shadow: 0 14px 30px rgba(62, 42, 32, 0.1);
  }
  .module-btn.active {
    background: linear-gradient(135deg, #3e2a20 0%, #5b3e2d 100%);
    color: var(--ivory);
    border-color: var(--gold);
    box-shadow: 0 16px 34px rgba(62, 42, 32, 0.22);
  }
  .module-icon {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    display: grid;
    place-items: center;
    font-size: 22px;
    background: rgba(189, 150, 94, 0.18);
    color: var(--gold);
    flex-shrink: 0;
  }
  .module-btn.active .module-icon {
    background: rgba(255, 250, 244, 0.14);
    color: var(--gold-light);
  }
  .module-kicker {
    display: block;
    font-size: 9.5px;
    letter-spacing: 2px;
    font-weight: 700;
    color: var(--brown);
    margin-bottom: 4px;
  }
  .module-btn.active .module-kicker {
    color: var(--gold-light);
  }
  .module-content h2 {
    margin: 0 0 6px;
    font: 600 21px/1.2 'Playfair Display', serif;
    color: var(--espresso);
  }
  .module-btn.active .module-content h2 {
    color: #fff;
  }
  .module-content p {
    margin: 0 0 12px;
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--muted);
  }
  .module-btn.active .module-content p {
    color: rgba(255, 250, 244, 0.8);
  }
  .module-pills {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .pill {
    font-size: 11px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(62, 42, 32, 0.08);
    color: var(--espresso);
  }
  .module-btn.active .pill {
    background: rgba(255, 250, 244, 0.16);
    color: var(--ivory);
  }
  .pill.gold {
    background: #f5e6cc;
    color: #7c5016;
  }
  .module-btn.active .pill.gold {
    background: var(--gold);
    color: #fff;
  }

  .welcome-choose {
    text-align: center;
    padding: 36px 20px;
    background: var(--ivory);
    border: 1px dashed rgba(189, 150, 94, 0.45);
    border-radius: 18px;
    color: var(--muted);
    font-size: 14px;
  }

  .section-box {
    display: grid;
    gap: 18px;
  }
  .section-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 14px;
    flex-wrap: wrap;
  }
  .section-title {
    margin: 8px 0 0;
    font: 500 28px/1.15 'Playfair Display', serif;
    color: var(--espresso);
  }
  .section-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }

  /* Formulário CRM */
  .record-form-card {
    background: var(--ivory);
    border: 1.5px solid rgba(189, 150, 94, 0.45);
    border-radius: 20px;
    padding: clamp(18px, 3vw, 26px);
    display: grid;
    gap: 16px;
    box-shadow: 0 12px 28px rgba(62, 42, 32, 0.07);
  }
  .form-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .form-head h3 {
    margin: 0;
    font: 600 20px 'Playfair Display', serif;
    color: var(--espresso);
  }
  .form-grid-3 {
    display: grid;
    grid-template-columns: 1.3fr 1fr 0.9fr;
    gap: 12px;
  }

  .services-cat-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    margin-top: 4px;
  }
  .cat-group {
    background: #fff;
    border: 1px solid rgba(62, 42, 32, 0.12);
    border-radius: 14px;
    padding: 12px 14px;
  }
  .cat-title {
    font-size: 12px;
    font-weight: 700;
    color: var(--brown);
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.6px;
  }
  .checkbox-list {
    display: grid;
    gap: 6px;
  }
  .checkbox-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 13px;
    cursor: pointer;
    transition: background 0.15s;
  }
  .checkbox-item:hover {
    background: var(--cream);
  }
  .checkbox-item.checked {
    background: rgba(189, 150, 94, 0.16);
    font-weight: 600;
    color: var(--espresso);
  }
  .checkbox-item input[type='checkbox'] {
    width: 16px;
    height: 16px;
    accent-color: var(--espresso);
    margin: 0;
    flex-shrink: 0;
  }

  .form-submit-row {
    display: flex;
    justify-content: flex-end;
  }

  /* Filtros CRM */
  .crm-filters {
    display: grid;
    gap: 10px;
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 14px;
  }
  .filter-selects {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
  }
  .filter-selects select {
    width: auto;
    min-width: 210px;
    flex: 1;
    font-size: 13px;
    padding: 9px 12px;
  }
  .btn-bday {
    padding: 9px 14px;
    border-radius: 10px;
    border: 1px solid rgba(189, 150, 94, 0.5);
    background: #fff;
    color: var(--espresso);
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .btn-bday.active {
    background: var(--gold);
    color: #fff;
    border-color: var(--gold);
  }

  /* Lista de fichas CRM */
  .records-list {
    display: grid;
    gap: 12px;
  }
  .record-card {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 18px;
    display: grid;
    gap: 12px;
  }
  .record-card.bday-highlight {
    border-color: var(--gold);
    box-shadow: 0 8px 20px rgba(189, 150, 94, 0.14);
  }
  .record-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 14px;
    flex-wrap: wrap;
  }
  .record-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .loyalty-link-badge {
    background: rgba(62, 42, 32, 0.08);
    color: var(--espresso);
    font-size: 11px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 999px;
  }
  .anamnesis-filled-badge {
    background: var(--sand);
    color: var(--espresso);
    border: 1px solid var(--line);
    font-size: 11px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 999px;
  }

  /* 3 Modalidades de Fidelidade no /admin */
  .modality-selector-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .modality-pill-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--surface-card);
    color: var(--espresso);
    text-align: left;
    cursor: pointer;
    transition: all 0.15s;
  }
  .modality-pill-btn:hover {
    border-color: var(--gold);
    background: var(--surface-soft);
  }
  .modality-pill-btn.active {
    background: var(--btn-dark-bg);
    border-color: var(--btn-dark-bg);
    color: var(--btn-dark-text);
  }
  .modality-pill-btn strong {
    display: block;
    font-size: 12.5px;
    line-height: 1.2;
  }
  .modality-pill-btn small {
    display: block;
    font-size: 11px;
    opacity: 0.78;
    margin-top: 2px;
  }
  .mod-pill-icon {
    font-size: 18px;
    line-height: 1;
  }
  .modality-selector-grid.compact .modality-pill-btn {
    justify-content: center;
    padding: 8px 10px;
    gap: 6px;
  }

  .client-modalities-grid {
    margin-top: 12px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .mod-meter-card {
    background: var(--surface-soft);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 10px 12px;
    display: grid;
    gap: 7px;
  }
  .mod-meter-card.ready {
    background: rgba(47, 125, 71, 0.14);
    border-color: rgba(47, 125, 71, 0.5);
  }
  .mod-meter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 12px;
    color: var(--espresso);
  }
  .mod-meter-title {
    font-weight: 600;
  }
  .mod-meter-bar {
    height: 6px;
    border-radius: 999px;
    background: rgba(62, 42, 32, 0.1);
    overflow: hidden;
  }
  .mod-meter-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #bd965e, #8d6334);
  }
  .mod-meter-card.ready .mod-meter-fill {
    background: #2f7d47;
  }
  .mod-meter-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .mod-meter-redeems {
    font-size: 11px;
    color: var(--muted);
  }
  .mod-meter-btns {
    display: inline-flex;
    gap: 4px;
  }
  .mod-mini-btn {
    border: 1px solid var(--line);
    background: var(--surface-card);
    color: var(--espresso);
    border-radius: 6px;
    padding: 3px 8px;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
  }
  .mod-mini-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .mod-mini-btn.add {
    background: var(--btn-dark-bg);
    border-color: var(--btn-dark-bg);
    color: var(--btn-dark-text);
  }
  .mod-mini-btn.redeem {
    background: #2f7d47;
    border-color: #2f7d47;
    color: #fff;
  }
  .hist-mod-tag {
    display: inline-block;
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--sand);
    color: var(--espresso);
    margin-right: 6px;
  }

  .settings-modalities-list {
    display: grid;
    gap: 16px;
    margin: 14px 0 18px;
  }
  .settings-mod-block {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 16px;
    background: var(--surface-soft);
    display: grid;
    gap: 12px;
  }
  .settings-mod-block h3 {
    margin: 0;
    font-size: 15px;
    color: var(--espresso);
  }
  .settings-mod-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  @media (max-width: 760px) {
    .modality-selector-grid,
    .client-modalities-grid,
    .settings-mod-grid {
      grid-template-columns: 1fr;
    }
  }
  .btn-wpp-sm {
    display: inline-flex;
    align-items: center;
    padding: 9px 13px;
    border-radius: 10px;
    background: #25d366;
    color: #fff;
    font-size: 12px;
    font-weight: 700;
  }
  .btn-danger-ghost {
    padding: 9px 12px;
    border: 1px solid #e7b8b3;
    border-radius: 10px;
    background: #fff;
    color: #8c2d24;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .service-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .srv-tag {
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(189, 150, 94, 0.15);
    border: 1px solid rgba(189, 150, 94, 0.35);
    color: var(--espresso);
    font-size: 11.5px;
    font-weight: 600;
  }
  .muted-small {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .notes-box {
    background: #fff;
    border-left: 3px solid var(--gold);
    border-radius: 8px;
    padding: 10px 12px;
    font-size: 13px;
    line-height: 1.5;
  }
  .notes-label {
    display: block;
    font-size: 11px;
    font-weight: 700;
    color: var(--brown);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }
  .notes-box p {
    margin: 0;
    white-space: pre-wrap;
  }

  /* Botões e controles comuns */
  .btn-dark {
    padding: 13px 20px;
    border: none;
    border-radius: 10px;
    background: var(--espresso);
    color: var(--ivory);
    font-size: 12.5px;
    font-weight: 600;
    letter-spacing: 0.6px;
    text-transform: uppercase;
    cursor: pointer;
  }
  .btn-dark:hover:not(:disabled) {
    background: var(--brown);
  }
  .btn-dark-sm {
    padding: 10px 16px;
    border: none;
    border-radius: 10px;
    background: var(--espresso);
    color: var(--ivory);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }

  .alert {
    padding: 12px 14px;
    border-radius: 10px;
    font-size: 13px;
    margin-bottom: 18px;
  }
  .alert-error {
    background: #fdf0ef;
    border: 1px solid #e7b8b3;
    color: #8c2d24;
  }
  .alert-success {
    background: #eff8f2;
    border: 1px solid #b5dfc2;
    color: #1f6236;
  }

  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
  }
  .kpi-card {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 18px;
  }
  .kpi-card.highlight {
    background: linear-gradient(135deg, #3e2a20 0%, #5c3f2e 100%);
    color: var(--ivory);
    border-color: var(--gold);
  }
  .kpi-label {
    display: block;
    font-size: 11px;
    opacity: 0.78;
    margin-bottom: 6px;
  }
  .kpi-card strong {
    font: 600 28px 'Playfair Display', serif;
  }

  .admin-tabs {
    display: flex;
    gap: 8px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 10px;
  }
  .admin-tabs button {
    border: 1px solid transparent;
    background: transparent;
    padding: 9px 16px;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
  }
  .admin-tabs button.active {
    background: var(--espresso);
    color: var(--ivory);
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  .search-form {
    display: flex;
    gap: 8px;
    flex: 1;
    min-width: 240px;
  }
  .filter-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }

  .empty-card {
    text-align: center;
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 36px;
    color: var(--muted);
  }

  .client-list {
    display: grid;
    gap: 12px;
  }
  .client-card {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 18px;
  }
  .client-card.ready {
    border-color: var(--gold);
    box-shadow: 0 8px 22px rgba(189, 150, 94, 0.16);
  }
  .client-main {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }
  .client-name-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .client-name-row h3 {
    margin: 0;
    font: 600 17px 'DM Sans', sans-serif;
    color: var(--espresso);
  }
  .ready-badge {
    background: #f5e6cc;
    color: #7c5016;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 999px;
  }
  .client-contact {
    margin: 4px 0 8px;
    font-size: 12.5px;
    color: var(--muted);
  }

  .client-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .btn-award {
    padding: 10px 15px;
    border: none;
    border-radius: 10px;
    background: var(--espresso);
    color: var(--ivory);
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
  .btn-award:hover:not(:disabled) {
    background: var(--brown);
  }
  .btn-ghost,
  .btn-ghost-sm {
    padding: 9px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: #fff;
    color: var(--espresso);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-ghost-sm {
    padding: 7px 11px;
  }
  .btn-ghost:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .client-history {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
    display: grid;
    gap: 8px;
  }
  .no-hist {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted);
  }
  .hist-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    background: #fff;
    padding: 10px 12px;
    border-radius: 10px;
    font-size: 12.5px;
  }
  .hist-note {
    color: var(--muted);
  }
  .hist-date {
    font-size: 11px;
    color: var(--muted);
    margin-top: 2px;
  }
  .hist-delta {
    font-weight: 700;
    white-space: nowrap;
  }
  .hist-delta.pos {
    color: #1f6b3a;
  }
  .hist-delta.neg {
    color: #9b5c1a;
  }

  .settings-card {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 20px;
    padding: 26px;
    max-width: 640px;
    display: grid;
    gap: 14px;
  }
  .settings-card h2 {
    margin: 0;
    font: 500 24px 'Playfair Display', serif;
    color: var(--espresso);
  }
  .settings-hint {
    margin: 0 0 4px;
    font-size: 13px;
    color: var(--muted);
    line-height: 1.5;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Modal +1 ponto */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(30, 18, 12, 0.55);
    backdrop-filter: blur(4px);
    display: grid;
    place-items: center;
    padding: 18px;
    z-index: 60;
  }
  .modal-card {
    width: 100%;
    max-width: 460px;
    background: var(--ivory);
    border-radius: 20px;
    padding: 24px;
    border: 1px solid rgba(189, 150, 94, 0.4);
    box-shadow: 0 24px 56px rgba(0, 0, 0, 0.28);
  }
  .modal-card h3 {
    margin: 0 0 6px;
    font: 600 20px 'Playfair Display', serif;
    color: var(--espresso);
  }
  .modal-sub {
    margin: 0 0 16px;
    font-size: 13px;
    color: var(--muted);
  }
  .modal-form {
    display: grid;
    gap: 14px;
  }
  .modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 6px;
  }
  .modal-wide {
    max-width: 540px;
    max-height: 90vh;
    overflow-y: auto;
  }

  /* 2FA & Login Admin */
  .admin-user-pill {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--espresso);
    background: rgba(189, 150, 94, 0.2);
    border: 1px solid rgba(189, 150, 94, 0.45);
    padding: 6px 11px;
    border-radius: 999px;
  }
  .auth-switch {
    display: grid;
    grid-template-columns: 1fr 1.3fr;
    gap: 6px;
    background: var(--cream);
    padding: 5px;
    border-radius: 12px;
    margin-bottom: 18px;
  }
  .auth-switch button {
    border: none;
    background: transparent;
    padding: 10px 10px;
    border-radius: 9px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
  }
  .auth-switch button.active {
    background: var(--espresso);
    color: var(--ivory);
  }
  .totp-banner {
    background: rgba(189, 150, 94, 0.14);
    border: 1px solid rgba(189, 150, 94, 0.4);
    border-radius: 12px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--espresso);
  }
  .otp-input {
    text-align: center;
    font-size: 24px !important;
    font-weight: 700;
    letter-spacing: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace !important;
  }
  .qr-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    background: #fff;
    border: 1.5px solid rgba(189, 150, 94, 0.4);
    border-radius: 16px;
    padding: 16px;
    text-align: center;
  }
  .qr-box img {
    border-radius: 10px;
    display: block;
  }
  .manual-key-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--muted);
    width: 100%;
  }
  .manual-key-box code {
    background: var(--cream);
    color: var(--espresso);
    padding: 7px 12px;
    border-radius: 8px;
    font-size: 12px;
    word-break: break-all;
    border: 1px solid var(--line);
  }
  .sec-accounts {
    display: grid;
    gap: 8px;
  }
  .sec-accounts h4 {
    margin: 0 0 4px;
    font-size: 13px;
    color: var(--brown);
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .sec-acc-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 10px 12px;
    font-size: 13px;
  }

  /* Lançamento Rápido de Pontos */
  .quick-award-card {
    background: var(--ivory);
    border: 1.5px solid rgba(189, 150, 94, 0.45);
    border-radius: 20px;
    padding: clamp(16px, 2.5vw, 22px);
    display: grid;
    gap: 14px;
    box-shadow: 0 10px 24px rgba(62, 42, 32, 0.06);
  }
  .quick-award-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 12px;
    flex-wrap: wrap;
  }
  .quick-award-head h3 {
    margin: 2px 0 0;
    font: 600 20px 'Playfair Display', serif;
    color: var(--espresso);
  }
  .quick-hint {
    font-size: 12px;
    color: var(--muted);
  }
  .quick-picker {
    display: grid;
    gap: 10px;
  }
  .candidate-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px;
  }
  .candidate-btn {
    text-align: left;
    background: #fff;
    border: 1px solid rgba(62, 42, 32, 0.16);
    border-radius: 12px;
    padding: 10px 12px;
    cursor: pointer;
    transition: all 0.16s ease;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .candidate-btn:hover {
    border-color: var(--gold);
    background: #fffaf2;
    transform: translateY(-1px);
  }
  .cand-name {
    font-size: 13.5px;
    font-weight: 700;
    color: var(--espresso);
  }
  .cand-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .cand-pill {
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(189, 150, 94, 0.18);
    color: var(--espresso);
    font-size: 10.5px;
    font-weight: 700;
  }
  .cand-pill.studio {
    background: rgba(62, 42, 32, 0.08);
  }
  .selected-target-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 14px;
    border-radius: 12px;
    background: rgba(189, 150, 94, 0.14);
    border: 1px solid rgba(189, 150, 94, 0.4);
    font-size: 13.5px;
  }
  .target-sub {
    display: block;
    font-size: 12px;
    color: var(--brown);
    margin-top: 2px;
  }
  .quick-fields-row {
    display: grid;
    grid-template-columns: 1fr 1.2fr;
    gap: 12px;
  }
  .quick-bottom-row {
    display: flex;
    align-items: flex-end;
    gap: 12px;
    flex-wrap: wrap;
  }
  .pts-picker-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .preset-pt-btn {
    padding: 10px 13px;
    border-radius: 10px;
    border: 1px solid rgba(62, 42, 32, 0.2);
    background: #fff;
    color: var(--espresso);
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .preset-pt-btn.active {
    background: var(--espresso);
    color: var(--ivory);
    border-color: var(--espresso);
  }
  .pts-num-input {
    width: 76px !important;
    text-align: center;
    font-weight: 700;
  }

  /* Troca de senha da cliente dentro de Editar Cadastro */
  .client-pwd-box {
    margin-top: 8px;
    padding-top: 18px;
    border-top: 1px dashed rgba(189, 150, 94, 0.45);
    display: grid;
    gap: 12px;
  }
  .pwd-box-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    flex-wrap: wrap;
  }
  .pwd-box-head strong {
    display: block;
    font-size: 14px;
    color: var(--espresso);
    margin-bottom: 2px;
  }
  .pwd-box-head span {
    font-size: 12px;
    color: var(--muted);
  }
  .pwd-box-tools {
    display: flex;
    gap: 8px;
  }
  .pwd-fields-row {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 10px;
    align-items: end;
  }

  @media (max-width: 820px) {
    .module-switcher,
    .form-grid-3,
    .services-cat-grid,
    .quick-fields-row,
    .pwd-fields-row {
      grid-template-columns: 1fr;
    }
    .kpi-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
