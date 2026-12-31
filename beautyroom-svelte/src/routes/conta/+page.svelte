<script lang="ts">
  import { onMount } from 'svelte';
  import { Eye, EyeOff } from 'lucide-svelte';
  import type { AnamnesisData } from '$lib/anamnesis';
  import AnamnesisViewer from '$lib/components/AnamnesisViewer.svelte';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';
  import {
    DEFAULT_MODALITIES_CONFIG,
    LOYALTY_MODALITY_KEYS,
    LOYALTY_MODALITY_META,
    normalizeModalitiesConfig,
    type LoyaltyModalitiesConfig,
    type LoyaltyModality
  } from '$lib/loyalty';
  import { PIX_CONFIG } from '$lib/config';
  import { createSessionTimeout, type SessionTimeoutController } from '$lib/sessionTimer';

  interface ModalityBalance {
    balance: number;
    lifetime: number;
    redeemed: number;
  }

  interface ClientUser {
    id: string;
    name: string;
    email: string;
    phone: string;
    phoneFormatted: string;
    cpf: string;
    pointsBalance: number;
    lifetimePoints: number;
    rewardsRedeemed: number;
    modalities?: Record<LoyaltyModality, ModalityBalance>;
    createdAt: string | null;
  }

  interface LedgerEntry {
    id: string;
    modality?: LoyaltyModality;
    type: 'earn' | 'redeem' | 'adjust';
    delta: number;
    balanceAfter: number;
    serviceName: string;
    note: string;
    createdAt: string;
  }

  interface ClientAppointment {
    id: string;
    date: string;
    time: string;
    startAt: string;
    durationMinutes: number;
    serviceNames: string[];
    priceTotal: number;
    sinalValue: number;
    balanceValue: number;
    paymentMethod: 'pix' | 'card' | 'manual';
    paymentStatus: 'confirmed' | 'pending_pix';
    notes: string;
  }

  interface LoyaltySettings {
    pointsPerReward: number;
    rewardTitle: string;
    rewardDescription: string;
    isActive: boolean;
    modalities: LoyaltyModalitiesConfig;
  }

  interface ClientAnamnesisPayload {
    data: AnamnesisData;
    birthDate: string;
    updatedAt: string | null;
    photos?: Array<{
      slotIndex: number;
      caption: string;
      updatedAt: string | null;
      url: string;
    }>;
  }

  let loading = $state(true);
  let dbUnavailable = $state(false);
  let user = $state<ClientUser | null>(null);
  let anamnesisPayload = $state<ClientAnamnesisPayload | null>(null);
  let ledger = $state<LedgerEntry[]>([]);
  let upcomingAppointments = $state<ClientAppointment[]>([]);
  let pastAppointments = $state<ClientAppointment[]>([]);
  let settings = $state<LoyaltySettings>({
    pointsPerReward: 10,
    rewardTitle: '1 procedimento brinde especial',
    rewardDescription:
      'A cada 10 procedimentos concluídos no Beauty Room, você ganha 1 procedimento brinde definido pelo estúdio.',
    isActive: true,
    modalities: normalizeModalitiesConfig({ modalities: DEFAULT_MODALITIES_CONFIG })
  });
  let activeModality = $state<LoyaltyModality>('attendance');

  // Tabs de autenticação
  let authTab = $state<'login' | 'register'>('login');
  let submitting = $state(false);
  let feedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

  // Campos de login
  let loginIdentifier = $state('');
  let loginPassword = $state('');
  let showLoginPassword = $state(false);

  // Campos de cadastro
  let regName = $state('');
  let regPhone = $state('');
  let regEmail = $state('');
  let regCpf = $state('');
  let regPassword = $state('');
  let regConfirm = $state('');
  let showRegPassword = $state(false);
  let showRegConfirm = $state(false);

  // Edição de perfil
  let showProfileEdit = $state(false);
  let editName = $state('');
  let editCpf = $state('');
  let currentPassword = $state('');
  let newPassword = $state('');
  let showCurrentPassword = $state(false);
  let showNewPassword = $state(false);
  let profileSaving = $state(false);

  function getUserModality(mod: LoyaltyModality): ModalityBalance {
    if (user?.modalities?.[mod]) return user.modalities[mod];
    if (mod === 'attendance') {
      return {
        balance: user?.pointsBalance ?? 0,
        lifetime: user?.lifetimePoints ?? 0,
        redeemed: user?.rewardsRedeemed ?? 0
      };
    }
    return { balance: 0, lifetime: 0, redeemed: 0 };
  }

  function getModRule(mod: LoyaltyModality) {
    return settings.modalities?.[mod] || DEFAULT_MODALITIES_CONFIG[mod];
  }

  let activeModMeta = $derived(LOYALTY_MODALITY_META[activeModality]);
  let activeModRule = $derived(getModRule(activeModality));
  let activeModBal = $derived(getUserModality(activeModality));
  let stampsTotal = $derived(Math.max(1, activeModRule.pointsPerReward || 5));
  let currentPoints = $derived(activeModBal.balance);
  let filledInCard = $derived(Math.min(stampsTotal, currentPoints));
  let readyRewardsCount = $derived(Math.floor(currentPoints / stampsTotal));
  let missingPoints = $derived(
    readyRewardsCount > 0 ? 0 : Math.max(0, stampsTotal - currentPoints)
  );
  let progressPercent = $derived(
    Math.min(100, Math.round((filledInCard / stampsTotal) * 100))
  );

  let whatsappRewardUrl = $derived.by(() => {
    const msg = `Olá Thais! Acabei de completar ${stampsTotal} pontos no cartão de ${activeModMeta.label} do Clube Fidelidade Beauty Room (${user?.name || ''}) e gostaria de resgatar meu prêmio: ${activeModRule.rewardTitle}!`;
    return `https://api.whatsapp.com/send?phone=${PIX_CONFIG.whatsappPhone}&text=${encodeURIComponent(msg)}`;
  });

  function formatPhoneMask(val: string): string {
    let d = val.replace(/\D/g, '').slice(0, 11);
    if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    return d;
  }

  function formatCpfMask(val: string): string {
    let d = val.replace(/\D/g, '').slice(0, 11);
    if (d.length > 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    if (d.length > 6) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    if (d.length > 3) return `${d.slice(0, 3)}.${d.slice(3)}`;
    return d;
  }

  function formatDateBR(iso: string): string {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function formatAppointmentDateBR(dateStr: string): string {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    try {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
        .format(dt)
        .replace('.', '');
      return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    } catch {
      return dateStr;
    }
  }

  function formatDurationLabel(mins: number): string {
    if (!mins || mins <= 0) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0 && m > 0) return `${h}h${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}min`;
  }

  function formatCurrencyBR(val: number): string {
    return Number(val || 0).toFixed(2).replace('.', ',');
  }

  let sessionTimeout: SessionTimeoutController | null = null;

  async function loadAccount() {
    loading = true;
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      dbUnavailable = Boolean(data.dbUnavailable);
      if (data.settings) {
        settings = {
          ...data.settings,
          modalities: normalizeModalitiesConfig(data.settings)
        };
      }
      if (data.authenticated && data.user) {
        user = data.user;
        anamnesisPayload = data.anamnesis || null;
        ledger = data.ledger || [];
        upcomingAppointments = data.upcomingAppointments || [];
        pastAppointments = data.pastAppointments || [];
        editName = data.user.name || '';
        editCpf = data.user.cpf ? formatCpfMask(data.user.cpf) : '';
        sessionTimeout?.schedule(data.sessionExpiresAt);
      } else {
        sessionTimeout?.clear();
        user = null;
        anamnesisPayload = null;
        ledger = [];
        upcomingAppointments = [];
        pastAppointments = [];
      }
    } catch {
      feedback = { type: 'error', text: 'Não foi possível carregar sua conta agora.' };
    } finally {
      loading = false;
    }
  }

  async function handleLogin(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    submitting = true;
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier.trim(),
          password: loginPassword
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao entrar.' };
        return;
      }
      loginPassword = '';
      showLoginPassword = false;
      await loadAccount();
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão. Tente novamente.' };
    } finally {
      submitting = false;
    }
  }

  async function handleRegister(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    if (regPassword !== regConfirm) {
      feedback = { type: 'error', text: 'As senhas digitadas não conferem.' };
      return;
    }
    submitting = true;
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName.trim(),
          phone: regPhone,
          email: regEmail.trim(),
          cpf: regCpf,
          password: regPassword
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível criar a conta.' };
        return;
      }
      regPassword = '';
      regConfirm = '';
      showRegPassword = false;
      showRegConfirm = false;
      const claimed = Number(data.claimedPoints || 0);
      feedback = {
        type: 'success',
        text:
          claimed > 0
            ? `Bem-vinda! Encontramos ${claimed} ponto${claimed === 1 ? '' : 's'} já acumulado${claimed === 1 ? '' : 's'} no estúdio no seu cartão!`
            : 'Bem-vinda ao Clube Fidelidade Beauty Room!'
      };
      await loadAccount();
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão. Tente novamente.' };
    } finally {
      submitting = false;
    }
  }

  async function performLogout(expired = false) {
    sessionTimeout?.clear();
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Logout local garantido mesmo sem conexão
    }
    user = null;
    anamnesisPayload = null;
    ledger = [];
    upcomingAppointments = [];
    pastAppointments = [];
    showProfileEdit = false;
    feedback = expired
      ? {
          type: 'error',
          text: 'Sua sessão expirou após 30 minutos. Faça login novamente para continuar.'
        }
      : null;
  }

  async function handleLogout() {
    await performLogout(false);
  }

  async function handleSaveProfile(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    profileSaving = true;
    try {
      const payload: Record<string, string> = {
        name: editName.trim(),
        cpf: editCpf
      };
      if (newPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao salvar perfil.' };
        return;
      }
      user = data.user;
      currentPassword = '';
      newPassword = '';
      showCurrentPassword = false;
      showNewPassword = false;
      showProfileEdit = false;
      feedback = { type: 'success', text: 'Dados atualizados com sucesso!' };
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão ao salvar perfil.' };
    } finally {
      profileSaving = false;
    }
  }

  onMount(() => {
    sessionTimeout = createSessionTimeout(() => performLogout(true));
    loadAccount();
    return () => {
      sessionTimeout?.destroy();
      sessionTimeout = null;
    };
  });
</script>

<svelte:head>
  <title>Clube Fidelidade | Beauty Room</title>
  <meta
    name="description"
    content="Acesse seu Cartão Fidelidade Beauty Room, acompanhe seus pontos por procedimento e desbloqueie seu brinde exclusivo."
  />
</svelte:head>

<div class="account-page">
  <header class="sub-header">
    <a class="brand" href="/" aria-label="Voltar para o site Beauty Room">
      <span class="brand-monogram">BR</span>
      <div class="brand-name">
        <span class="brand-title">BEAUTY ROOM</span>
        <span class="brand-sub">CLUBE FIDELIDADE</span>
      </div>
    </a>

    <div class="sub-header-actions">
      <ThemeToggle />
      <a href="/" class="back-link">← Voltar ao site</a>
      {#if user}
        <button type="button" class="logout-btn" onclick={handleLogout}>Sair</button>
      {/if}
    </div>
  </header>

  <main class="account-container">
    {#if loading}
      <div class="loading-box">
        <div class="spinner"></div>
        <p>Carregando seu Clube Fidelidade...</p>
      </div>
    {:else if !user}
      <!-- VISÃO NÃO AUTENTICADA -->
      <section class="auth-grid">
        <div class="loyalty-pitch">
          <p class="eyebrow"><span></span> CLUBE FIDELIDADE BEAUTY ROOM</p>
          <h1>Cada cuidado <em>vale pontos</em> exclusivos</h1>
          <p class="pitch-desc">
            Crie sua conta gratuita para acumular <strong>1 ponto</strong> a cada procedimento concluído no estúdio.
            Ao completar <strong>{stampsTotal} pontos</strong>, você ganha:
          </p>

          <div class="reward-preview-card">
            <span class="reward-badge">✦ PRÊMIO A CADA {stampsTotal} PONTOS</span>
            <h3>{settings.rewardTitle}</h3>
            <p>{settings.rewardDescription}</p>
          </div>

          <ul class="pitch-list">
            <li><span>✦</span> O cadastro é <strong>100% opcional</strong> — você pode agendar normalmente mesmo sem conta.</li>
            <li><span>✦</span> Os pontos são confirmados pela profissional após cada atendimento (seja pelo site ou WhatsApp).</li>
            <li><span>✦</span> Seus dados ficam salvos para agilizar os próximos agendamentos.</li>
          </ul>
        </div>

        <div class="auth-card">
          {#if dbUnavailable}
            <div class="alert alert-error">
              O banco de dados do Clube Fidelidade ainda não está conectado neste ambiente local. Configure <code>MONGODB_URI</code> no <code>.env</code> local para testar cadastro e login.
            </div>
          {/if}

          <div class="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'login'}
              class:active={authTab === 'login'}
              onclick={() => {
                authTab = 'login';
                feedback = null;
              }}
            >
              Já tenho conta
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'register'}
              class:active={authTab === 'register'}
              onclick={() => {
                authTab = 'register';
                feedback = null;
              }}
            >
              Criar conta grátis
            </button>
          </div>

          {#if feedback}
            <div class="alert {feedback.type === 'error' ? 'alert-error' : 'alert-success'}">
              {feedback.text}
            </div>
          {/if}

          {#if authTab === 'login'}
            <form class="auth-form" onsubmit={handleLogin}>
              <div class="field">
                <label for="login-id">E-mail ou WhatsApp</label>
                <input
                  id="login-id"
                  type="text"
                  bind:value={loginIdentifier}
                  placeholder="seu@email.com ou (11) 99999-9999"
                  autocomplete="username"
                  required
                />
              </div>

              <div class="field">
                <label for="login-pass">Senha</label>
                <div class="password-input-wrap">
                  <input
                    id="login-pass"
                    type={showLoginPassword ? 'text' : 'password'}
                    bind:value={loginPassword}
                    placeholder="Digite sua senha"
                    autocomplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    onclick={() => (showLoginPassword = !showLoginPassword)}
                    aria-label={showLoginPassword ? 'Ocultar senha' : 'Visualizar senha'}
                    aria-pressed={showLoginPassword}
                  >
                    {#if showLoginPassword}
                      <EyeOff size={18} />
                    {:else}
                      <Eye size={18} />
                    {/if}
                  </button>
                </div>
              </div>

              <button type="submit" class="btn-primary" disabled={submitting}>
                {submitting ? 'Entrando...' : 'Entrar no Clube Fidelidade'}
              </button>
            </form>
          {:else}
            <form class="auth-form" onsubmit={handleRegister}>
              <div class="field">
                <label for="reg-name">Nome completo</label>
                <input
                  id="reg-name"
                  type="text"
                  bind:value={regName}
                  placeholder="Como você prefere ser chamada"
                  autocomplete="name"
                  required
                />
              </div>

              <div class="field-row">
                <div class="field">
                  <label for="reg-phone">WhatsApp (com DDD)</label>
                  <input
                    id="reg-phone"
                    type="tel"
                    value={regPhone}
                    oninput={(e) => (regPhone = formatPhoneMask(e.currentTarget.value))}
                    placeholder="(11) 99999-9999"
                    autocomplete="tel"
                    required
                  />
                </div>
                <div class="field">
                  <label for="reg-cpf">CPF <span class="opt">(opcional)</span></label>
                  <input
                    id="reg-cpf"
                    type="text"
                    value={regCpf}
                    oninput={(e) => (regCpf = formatCpfMask(e.currentTarget.value))}
                    placeholder="000.000.000-00"
                  />
                </div>
              </div>

              <div class="field">
                <label for="reg-email">E-mail</label>
                <input
                  id="reg-email"
                  type="email"
                  bind:value={regEmail}
                  placeholder="seu@email.com"
                  autocomplete="email"
                  required
                />
              </div>

              <div class="field-row">
                <div class="field">
                  <label for="reg-pass">Senha (mín. 8 caracteres)</label>
                  <div class="password-input-wrap">
                    <input
                      id="reg-pass"
                      type={showRegPassword ? 'text' : 'password'}
                      bind:value={regPassword}
                      placeholder="Crie uma senha segura"
                      autocomplete="new-password"
                      minlength={8}
                      required
                    />
                    <button
                      type="button"
                      class="password-toggle-btn"
                      onclick={() => (showRegPassword = !showRegPassword)}
                      aria-label={showRegPassword ? 'Ocultar senha' : 'Visualizar senha'}
                      aria-pressed={showRegPassword}
                    >
                      {#if showRegPassword}
                        <EyeOff size={18} />
                      {:else}
                        <Eye size={18} />
                      {/if}
                    </button>
                  </div>
                </div>
                <div class="field">
                  <label for="reg-confirm">Confirmar senha</label>
                  <div class="password-input-wrap">
                    <input
                      id="reg-confirm"
                      type={showRegConfirm ? 'text' : 'password'}
                      bind:value={regConfirm}
                      placeholder="Repita a senha"
                      autocomplete="new-password"
                      minlength={8}
                      required
                    />
                    <button
                      type="button"
                      class="password-toggle-btn"
                      onclick={() => (showRegConfirm = !showRegConfirm)}
                      aria-label={showRegConfirm ? 'Ocultar confirmação de senha' : 'Visualizar confirmação de senha'}
                      aria-pressed={showRegConfirm}
                    >
                      {#if showRegConfirm}
                        <EyeOff size={18} />
                      {:else}
                        <Eye size={18} />
                      {/if}
                    </button>
                  </div>
                </div>
              </div>

              <button type="submit" class="btn-primary" disabled={submitting}>
                {submitting ? 'Criando conta...' : 'Criar conta no Clube Fidelidade'}
              </button>
            </form>
          {/if}
        </div>
      </section>
    {:else}
      <!-- VISÃO CLIENTE LOGADA -->
      <section class="dashboard">
        <div class="welcome-bar">
          <div>
            <p class="eyebrow"><span></span> SEU CARTÃO FIDELIDADE</p>
            <h1>Olá, <em>{user.name.split(' ')[0]}</em> ✨</h1>
            <p class="welcome-sub">
              {user.phoneFormatted} · {user.email}
            </p>
          </div>
          <div class="welcome-actions">
            <a href="/#servicos" class="btn-primary-sm">Novo Agendamento</a>
            <button
              type="button"
              class="btn-outline-sm"
              onclick={() => {
                showProfileEdit = !showProfileEdit;
                feedback = null;
              }}
            >
              {showProfileEdit ? 'Fechar perfil' : 'Meus dados'}
            </button>
          </div>
        </div>

        {#if feedback}
          <div class="alert {feedback.type === 'error' ? 'alert-error' : 'alert-success'}">
            {feedback.text}
          </div>
        {/if}

        {#if showProfileEdit}
          <form class="profile-panel" onsubmit={handleSaveProfile}>
            <h3>Atualizar dados da conta</h3>
            <div class="field-row">
              <div class="field">
                <label for="edit-name">Nome completo</label>
                <input id="edit-name" type="text" bind:value={editName} required />
              </div>
              <div class="field">
                <label for="edit-cpf">CPF (opcional)</label>
                <input
                  id="edit-cpf"
                  type="text"
                  value={editCpf}
                  oninput={(e) => (editCpf = formatCpfMask(e.currentTarget.value))}
                  placeholder="000.000.000-00"
                />
              </div>
            </div>
            <div class="field-row">
              <div class="field">
                <label for="cur-pass">Senha atual (só para trocar senha)</label>
                <div class="password-input-wrap">
                  <input
                    id="cur-pass"
                    type={showCurrentPassword ? 'text' : 'password'}
                    bind:value={currentPassword}
                    autocomplete="current-password"
                  />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    onclick={() => (showCurrentPassword = !showCurrentPassword)}
                    aria-label={showCurrentPassword ? 'Ocultar senha atual' : 'Visualizar senha atual'}
                    aria-pressed={showCurrentPassword}
                  >
                    {#if showCurrentPassword}
                      <EyeOff size={18} />
                    {:else}
                      <Eye size={18} />
                    {/if}
                  </button>
                </div>
              </div>
              <div class="field">
                <label for="new-pass">Nova senha (mín. 8 caracteres)</label>
                <div class="password-input-wrap">
                  <input
                    id="new-pass"
                    type={showNewPassword ? 'text' : 'password'}
                    bind:value={newPassword}
                    autocomplete="new-password"
                    minlength={8}
                  />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    onclick={() => (showNewPassword = !showNewPassword)}
                    aria-label={showNewPassword ? 'Ocultar nova senha' : 'Visualizar nova senha'}
                    aria-pressed={showNewPassword}
                  >
                    {#if showNewPassword}
                      <EyeOff size={18} />
                    {:else}
                      <Eye size={18} />
                    {/if}
                  </button>
                </div>
              </div>
            </div>
            <button type="submit" class="btn-primary-sm" disabled={profileSaving}>
              {profileSaving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </form>
        {/if}

        <!-- SELETOR DAS 3 MODALIDADES DO CLUBE FIDELIDADE -->
        <div class="modality-tabs" role="tablist" aria-label="Modalidades do Clube Fidelidade">
          {#each LOYALTY_MODALITY_KEYS as modKey}
            {@const meta = LOYALTY_MODALITY_META[modKey]}
            {@const rule = getModRule(modKey)}
            {@const bal = getUserModality(modKey)}
            {@const isReady = bal.balance >= rule.pointsPerReward}
            <button
              type="button"
              role="tab"
              aria-selected={activeModality === modKey}
              class="mod-tab-btn {activeModality === modKey ? 'active' : ''} {isReady ? 'ready' : ''}"
              onclick={() => (activeModality = modKey)}
            >
              <span class="mod-tab-top">
                <span>{meta.icon} {meta.label}</span>
                {#if isReady}
                  <span class="mod-tab-gift" title="Prêmio disponível!">🎁</span>
                {/if}
              </span>
              <span class="mod-tab-score">
                <strong>{bal.balance}</strong> / {rule.pointsPerReward} pts
              </span>
            </button>
          {/each}
        </div>

        {#if readyRewardsCount > 0}
          <div class="reward-unlocked-banner">
            <div>
              <span class="unlocked-tag">🎉 PRÊMIO DESBLOQUEADO · {activeModMeta.label.toUpperCase()}</span>
              <h2>Você tem {readyRewardsCount} prêmio{readyRewardsCount > 1 ? 's' : ''} disponível{readyRewardsCount > 1 ? 'eis' : ''}!</h2>
              <p>
                <strong>{activeModRule.rewardTitle}</strong> — avise a Thais pelo WhatsApp para resgatar seu brinde e dar baixa no cartão.
              </p>
            </div>
            <a href={whatsappRewardUrl} target="_blank" rel="noopener noreferrer" class="btn-whatsapp">
              Resgatar pelo WhatsApp
            </a>
          </div>
        {/if}

        <!-- CARTÃO FIDELIDADE DA MODALIDADE SELECIONADA -->
        <div class="loyalty-card">
          <div class="loyalty-card-header">
            <div>
              <span class="card-brand">BEAUTY ROOM · {activeModMeta.icon} {activeModMeta.label.toUpperCase()}</span>
              <h2>{currentPoints} <small>/ {stampsTotal} pontos</small></h2>
            </div>
            <div class="card-goal-pill">
              {#if missingPoints === 0}
                ✦ Pronto para resgate!
              {:else}
                Falta{missingPoints === 1 ? '' : 'm'} <strong>{missingPoints}</strong> ponto{missingPoints === 1 ? '' : 's'}
              {/if}
            </div>
          </div>

          <div class="progress-track" aria-label="Progresso de pontos">
            <div class="progress-fill" style="width: {progressPercent}%"></div>
          </div>

          <div class="stamps-grid">
            {#each Array.from({ length: stampsTotal }, (_, idx) => idx + 1) as stampNum}
              {@const isFilled = stampNum <= filledInCard}
              {@const isFinal = stampNum === stampsTotal}
              <div
                class="stamp {isFilled ? 'filled' : ''} {isFinal ? 'final' : ''}"
                title={isFilled ? `Ponto ${stampNum} conquistado` : `Ponto ${stampNum}`}
              >
                {#if isFinal}
                  <span class="stamp-icon">{isFilled ? '👑' : '🎁'}</span>
                  <span class="stamp-label">{isFilled ? 'Brinde!' : `${stampNum}º`}</span>
                {:else}
                  <span class="stamp-icon">{isFilled ? '✦' : stampNum}</span>
                  <span class="stamp-label">{isFilled ? 'OK' : 'Livre'}</span>
                {/if}
              </div>
            {/each}
          </div>

          <div class="loyalty-card-footer">
            <div>
              <strong>Prêmio ao completar {stampsTotal} pontos:</strong> {activeModRule.rewardTitle}
              <p class="footer-rule">{activeModRule.rewardDescription}</p>
            </div>
            <div class="mini-stats">
              <span>Total acumulado: <strong>{activeModBal.lifetime}</strong></span>
              <span>Prêmios resgatados: <strong>{activeModBal.redeemed}</strong></span>
            </div>
          </div>
        </div>

        <!-- MEUS AGENDAMENTOS (SOMENTE VISUALIZAÇÃO: FUTUROS + HISTÓRICO) -->
        <section class="appointments-grid" aria-label="Meus agendamentos">
          <!-- Coluna 1: Agendamentos Futuros -->
          <div class="appt-panel upcoming-panel">
            <div class="appt-panel-head">
              <div>
                <span class="appt-kicker">PRÓXIMOS HORÁRIOS</span>
                <h3>📅 Agendamentos Futuros</h3>
              </div>
              <span class="appt-count-pill gold">{upcomingAppointments.length}</span>
            </div>

            {#if upcomingAppointments.length === 0}
              <div class="appt-empty">
                <p>Você não possui agendamentos futuros no momento.</p>
                <span>Para remarcar ou tirar dúvidas, fale conosco pelo WhatsApp.</span>
              </div>
            {:else}
              <div class="appt-list">
                {#each upcomingAppointments as appt (appt.id)}
                  <article class="appt-card upcoming">
                    <div class="appt-card-top">
                      <div class="appt-datetime">
                        <strong>{formatAppointmentDateBR(appt.date)}</strong>
                        <span>
                          ⏰ {appt.time}{#if appt.durationMinutes} · {formatDurationLabel(appt.durationMinutes)}{/if}
                        </span>
                      </div>
                      <span class="appt-status {appt.paymentStatus === 'confirmed' ? 'confirmed' : 'pending'}">
                        {appt.paymentStatus === 'confirmed' ? '✓ Confirmado' : 'Sinal via PIX'}
                      </span>
                    </div>

                    {#if appt.serviceNames.length > 0}
                      <div class="appt-services">
                        {#each appt.serviceNames as sName}
                          <span class="appt-srv-tag">{sName}</span>
                        {/each}
                      </div>
                    {/if}

                    <div class="appt-financial">
                      <span>Total: <strong>R$ {formatCurrencyBR(appt.priceTotal)}</strong></span>
                      <span>Sinal (30%): R$ {formatCurrencyBR(appt.sinalValue)}</span>
                      <span>No dia: R$ {formatCurrencyBR(appt.balanceValue)}</span>
                    </div>

                    {#if appt.notes}
                      <p class="appt-notes">Obs.: {appt.notes}</p>
                    {/if}
                  </article>
                {/each}
              </div>
            {/if}
          </div>

          <!-- Coluna 2: Histórico de Agendamentos -->
          <div class="appt-panel past-panel">
            <div class="appt-panel-head">
              <div>
                <span class="appt-kicker">ATENDIMENTOS ANTERIORES</span>
                <h3>🕘 Histórico de Agendamentos</h3>
              </div>
              <span class="appt-count-pill">{pastAppointments.length}</span>
            </div>

            {#if pastAppointments.length === 0}
              <div class="appt-empty">
                <p>Seu histórico de agendamentos pelo site aparecerá aqui.</p>
                <span>Todos os horários realizados ficam registrados para sua consulta.</span>
              </div>
            {:else}
              <div class="appt-list">
                {#each pastAppointments as appt (appt.id)}
                  <article class="appt-card past">
                    <div class="appt-card-top">
                      <div class="appt-datetime">
                        <strong>{formatAppointmentDateBR(appt.date)}</strong>
                        <span>
                          ⏰ {appt.time}{#if appt.durationMinutes} · {formatDurationLabel(appt.durationMinutes)}{/if}
                        </span>
                      </div>
                      <span class="appt-status done">Realizado</span>
                    </div>

                    {#if appt.serviceNames.length > 0}
                      <div class="appt-services">
                        {#each appt.serviceNames as sName}
                          <span class="appt-srv-tag">{sName}</span>
                        {/each}
                      </div>
                    {/if}

                    <div class="appt-financial">
                      <span>Total: <strong>R$ {formatCurrencyBR(appt.priceTotal)}</strong></span>
                      <span>{appt.paymentMethod === 'card' ? 'Cartão' : 'PIX'}</span>
                    </div>
                  </article>
                {/each}
              </div>
            {/if}
          </div>
        </section>

        <!-- FICHA DE ANAMNESE (SOMENTE VISUALIZAÇÃO PARA A CLIENTE) -->
        <AnamnesisViewer
          anamnesis={anamnesisPayload?.data || null}
          photos={anamnesisPayload?.photos || []}
          clientName={user.name}
          clientPhone={user.phoneFormatted}
          birthDate={anamnesisPayload?.birthDate || ''}
          updatedAt={anamnesisPayload?.updatedAt || null}
        />

        <!-- HISTÓRICO DE PONTOS -->
        <div class="history-section">
          <h3>Histórico de pontos e procedimentos</h3>
          {#if ledger.length === 0}
            <div class="empty-history">
              <p>Você ainda não possui pontos confirmados.</p>
              <span>
                Após concluir seu próximo procedimento no estúdio, informe seu nome ou WhatsApp cadastrado para receber +1 ponto no seu cartão!
              </span>
            </div>
          {:else}
            <div class="history-list">
              {#each ledger as item (item.id)}
                {@const itemMod = LOYALTY_MODALITY_META[item.modality || 'attendance']}
                <div class="history-item">
                  <div class="history-info">
                    <span class="history-title">
                      <span class="history-mod-pill">{itemMod.icon} {itemMod.shortLabel}</span>
                      {item.serviceName}
                    </span>
                    <span class="history-meta">
                      {formatDateBR(item.createdAt)}
                      {#if item.note}
                        · {item.note}
                      {/if}
                    </span>
                  </div>
                  <div class="history-right">
                    <span class="delta-pill {item.delta > 0 ? 'pos' : 'neg'}">
                      {item.delta > 0 ? `+${item.delta}` : item.delta} pt{Math.abs(item.delta) === 1 ? '' : 's'}
                    </span>
                    <span class="balance-after">Saldo: {item.balanceAfter}</span>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      </section>
    {/if}
  </main>
</div>

<style>
  .account-page {
    min-height: 100vh;
    background: radial-gradient(circle at top right, #fffaf4 0%, var(--cream) 60%);
    color: var(--ink);
  }

  .sub-header {
    height: clamp(72px, 8vw, 92px);
    padding: 0 clamp(16px, 5vw, 7.2%);
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--header-bg);
    border-bottom: 1px solid var(--line);
    position: sticky;
    top: 0;
    z-index: 30;
    backdrop-filter: blur(12px);
  }

  .sub-header-actions {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .back-link {
    font-size: 12px;
    font-weight: 500;
    color: var(--brown);
    transition: color 0.2s;
  }
  .back-link:hover {
    color: var(--espresso);
  }

  .logout-btn {
    border: 1px solid var(--line);
    background: var(--ivory);
    color: var(--espresso);
    padding: 8px 14px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
  }
  .logout-btn:hover {
    border-color: var(--gold);
    background: var(--sand);
  }

  .account-container {
    max-width: 1100px;
    margin: 0 auto;
    padding: clamp(28px, 5vw, 56px) clamp(16px, 4vw, 32px) 80px;
  }

  .loading-box {
    text-align: center;
    padding: 80px 20px;
    color: var(--muted);
  }
  .spinner {
    width: 34px;
    height: 34px;
    margin: 0 auto 14px;
    border: 3px solid var(--sand);
    border-top-color: var(--gold);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Auth grid */
  .auth-grid {
    display: grid;
    grid-template-columns: 1.05fr 1fr;
    gap: clamp(24px, 4vw, 52px);
    align-items: start;
  }

  .loyalty-pitch h1 {
    font: 500 clamp(30px, 4vw, 44px) / 1.15 'Playfair Display', serif;
    color: var(--espresso);
    margin: 14px 0 16px;
  }

  .pitch-desc {
    color: var(--muted);
    font-size: 15px;
    line-height: 1.65;
    margin-bottom: 22px;
  }

  .reward-preview-card {
    background: linear-gradient(135deg, #3e2a20 0%, #5b3e2d 100%);
    color: var(--ivory);
    padding: 22px 24px;
    border-radius: 18px;
    border: 1px solid rgba(216, 189, 145, 0.35);
    box-shadow: 0 14px 32px rgba(62, 42, 32, 0.16);
    margin-bottom: 22px;
  }
  .reward-badge {
    display: inline-block;
    font-size: 10px;
    letter-spacing: 2px;
    font-weight: 700;
    color: var(--gold-light);
    margin-bottom: 8px;
  }
  .reward-preview-card h3 {
    font: 500 22px/1.25 'Playfair Display', serif;
    margin: 0 0 8px;
    color: #fff;
  }
  .reward-preview-card p {
    margin: 0;
    font-size: 13px;
    line-height: 1.55;
    color: rgba(255, 250, 244, 0.82);
  }

  .pitch-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 10px;
  }
  .pitch-list li {
    display: flex;
    gap: 10px;
    font-size: 13.5px;
    line-height: 1.5;
    color: var(--ink);
  }
  .pitch-list li span {
    color: var(--gold);
    font-weight: 700;
  }

  .auth-card {
    background: var(--ivory);
    border: 1px solid rgba(189, 150, 94, 0.3);
    border-radius: 20px;
    padding: clamp(20px, 3vw, 30px);
    box-shadow: 0 18px 42px rgba(62, 42, 32, 0.08);
  }

  .auth-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    background: var(--cream);
    padding: 5px;
    border-radius: 12px;
    margin-bottom: 20px;
  }
  .auth-tabs button {
    border: none;
    background: transparent;
    padding: 11px 12px;
    border-radius: 9px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
    transition: all 0.2s;
  }
  .auth-tabs button.active {
    background: var(--espresso);
    color: var(--ivory);
    box-shadow: 0 4px 12px rgba(62, 42, 32, 0.16);
  }

  .auth-form {
    display: grid;
    gap: 14px;
  }
  .field-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .field label {
    font-size: 12px;
    font-weight: 600;
    color: var(--espresso);
  }
  .opt {
    font-weight: 400;
    color: var(--muted);
  }
  .field input {
    width: 100%;
    padding: 12px 14px;
    border: 1px solid rgba(62, 42, 32, 0.18);
    border-radius: 10px;
    background: var(--surface-input);
    font-size: 14px;
    font-family: inherit;
    color: var(--ink);
    transition: border-color 0.2s, box-shadow 0.2s;
  }
  .field input:focus {
    outline: none;
    border-color: var(--gold);
    box-shadow: 0 0 0 3px rgba(189, 150, 94, 0.18);
  }
  .password-input-wrap {
    position: relative;
    display: flex;
    align-items: center;
  }
  .password-input-wrap input {
    padding-right: 44px;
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

  /* Abas das 3 Modalidades no /conta */
  .modality-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .mod-tab-btn {
    border: 1px solid var(--line);
    background: var(--surface-card);
    color: var(--espresso);
    border-radius: 14px;
    padding: 13px 15px;
    text-align: left;
    display: grid;
    gap: 5px;
    cursor: pointer;
    transition: all 0.2s;
  }
  .mod-tab-btn:hover {
    border-color: var(--gold);
    background: var(--surface-soft);
  }
  .mod-tab-btn.active {
    background: var(--btn-dark-bg);
    border-color: var(--btn-dark-bg);
    color: var(--btn-dark-text);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
  }
  .mod-tab-btn.ready:not(.active) {
    border-color: rgba(47, 125, 71, 0.55);
    background: rgba(47, 125, 71, 0.12);
  }
  .mod-tab-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
  }
  .mod-tab-score {
    font-size: 12px;
    opacity: 0.85;
  }
  .history-mod-pill {
    display: inline-block;
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--sand);
    color: var(--espresso);
    margin-right: 6px;
    vertical-align: middle;
  }
  @media (max-width: 700px) {
    .modality-tabs {
      grid-template-columns: 1fr;
    }
  }

  .btn-primary {
    margin-top: 6px;
    width: 100%;
    padding: 14px 18px;
    border: none;
    border-radius: 12px;
    background: var(--espresso);
    color: var(--ivory);
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.6px;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 0.2s;
  }
  .btn-primary:hover:not(:disabled) {
    background: var(--brown);
    transform: translateY(-1px);
  }
  .btn-primary:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .alert {
    padding: 12px 14px;
    border-radius: 10px;
    font-size: 13px;
    line-height: 1.45;
    margin-bottom: 16px;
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

  /* Dashboard cliente */
  .welcome-bar {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 24px;
  }
  .welcome-bar h1 {
    font: 500 clamp(28px, 4vw, 40px) / 1.15 'Playfair Display', serif;
    color: var(--espresso);
    margin: 10px 0 4px;
  }
  .welcome-sub {
    color: var(--muted);
    font-size: 13.5px;
    margin: 0;
  }
  .welcome-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .btn-primary-sm {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 11px 18px;
    border-radius: 10px;
    background: var(--espresso);
    color: var(--ivory);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    border: none;
    cursor: pointer;
    transition: background 0.2s;
  }
  .btn-primary-sm:hover {
    background: var(--brown);
  }
  .btn-outline-sm {
    padding: 11px 16px;
    border-radius: 10px;
    background: var(--ivory);
    border: 1px solid var(--line);
    color: var(--espresso);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-outline-sm:hover {
    border-color: var(--gold);
  }

  .profile-panel {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 20px;
    margin-bottom: 22px;
    display: grid;
    gap: 14px;
  }
  .profile-panel h3 {
    margin: 0;
    font: 600 16px 'DM Sans', sans-serif;
    color: var(--espresso);
  }

  .reward-unlocked-banner {
    background: linear-gradient(135deg, #bd965e 0%, #8f6834 100%);
    color: #fff;
    padding: 22px 24px;
    border-radius: 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
    margin-bottom: 24px;
    box-shadow: 0 14px 32px rgba(143, 104, 52, 0.25);
  }
  .unlocked-tag {
    display: inline-block;
    font-size: 10px;
    letter-spacing: 2px;
    font-weight: 700;
    background: rgba(255, 255, 255, 0.2);
    padding: 4px 10px;
    border-radius: 999px;
    margin-bottom: 8px;
  }
  .reward-unlocked-banner h2 {
    margin: 0 0 6px;
    font: 600 22px/1.2 'Playfair Display', serif;
  }
  .reward-unlocked-banner p {
    margin: 0;
    font-size: 13.5px;
    opacity: 0.94;
  }
  .btn-whatsapp {
    background: #25d366;
    color: #fff;
    padding: 13px 20px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
    transition: transform 0.2s;
  }
  .btn-whatsapp:hover {
    transform: translateY(-2px);
  }

  /* Cartão Fidelidade */
  .loyalty-card {
    background: linear-gradient(145deg, #3a261c 0%, #55392a 60%, #3e2a20 100%);
    color: #fffaf4;
    border-radius: 24px;
    padding: clamp(22px, 3.5vw, 34px);
    border: 1px solid rgba(216, 189, 145, 0.4);
    box-shadow: 0 22px 50px rgba(0, 0, 0, 0.28);
    margin-bottom: 30px;
  }
  .loyalty-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  .card-brand {
    display: block;
    font-size: 10px;
    letter-spacing: 2.6px;
    color: #d8bd91;
    font-weight: 700;
    margin-bottom: 6px;
  }
  .loyalty-card-header h2 {
    margin: 0;
    font: 600 clamp(28px, 4vw, 38px) 'Playfair Display', serif;
    color: #fff;
  }
  .loyalty-card-header h2 small {
    font-size: 16px;
    font-family: 'DM Sans', sans-serif;
    font-weight: 400;
    color: rgba(255, 250, 244, 0.72);
  }
  .card-goal-pill {
    background: rgba(255, 250, 244, 0.12);
    border: 1px solid rgba(216, 189, 145, 0.4);
    padding: 8px 16px;
    border-radius: 999px;
    font-size: 12.5px;
    color: #d8bd91;
  }

  .progress-track {
    height: 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
    margin-bottom: 24px;
  }
  .progress-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--gold) 0%, #f0d8a8 100%);
    transition: width 0.5s ease;
  }

  .stamps-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 12px;
    margin-bottom: 24px;
  }
  .stamp {
    aspect-ratio: 1 / 1;
    max-height: 92px;
    border-radius: 16px;
    border: 1.5px dashed rgba(216, 189, 145, 0.35);
    background: rgba(255, 255, 255, 0.05);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    transition: all 0.3s ease;
  }
  .stamp.filled {
    border-style: solid;
    border-color: var(--gold-light);
    background: radial-gradient(circle at top, rgba(216, 189, 145, 0.38), rgba(189, 150, 94, 0.18));
    box-shadow: 0 6px 18px rgba(189, 150, 94, 0.25);
  }
  .stamp.final {
    border-color: rgba(240, 216, 168, 0.65);
  }
  .stamp.final.filled {
    background: linear-gradient(135deg, #d8bd91 0%, #bd965e 100%);
    color: var(--espresso);
  }
  .stamp-icon {
    font-size: 20px;
    font-weight: 700;
    line-height: 1;
  }
  .stamp-label {
    font-size: 10px;
    letter-spacing: 0.6px;
    text-transform: uppercase;
    opacity: 0.85;
  }

  .loyalty-card-footer {
    border-top: 1px solid rgba(255, 250, 244, 0.14);
    padding-top: 16px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
    font-size: 13px;
  }
  .footer-rule {
    margin: 4px 0 0;
    font-size: 12px;
    color: rgba(255, 250, 244, 0.72);
    max-width: 560px;
  }
  .mini-stats {
    display: flex;
    gap: 16px;
    font-size: 12px;
    color: var(--gold-light);
  }

  /* Histórico */
  .history-section {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 20px;
    padding: clamp(18px, 3vw, 26px);
  }
  .history-section h3 {
    margin: 0 0 16px;
    font: 600 18px 'Playfair Display', serif;
    color: var(--espresso);
  }
  .empty-history {
    text-align: center;
    padding: 28px 14px;
    color: var(--muted);
  }
  .empty-history p {
    font-weight: 600;
    color: var(--espresso);
    margin: 0 0 6px;
  }
  .empty-history span {
    font-size: 13px;
    line-height: 1.5;
  }
  .history-list {
    display: grid;
    gap: 10px;
  }
  .history-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 12px;
    background: #fff;
    border: 1px solid rgba(62, 42, 32, 0.08);
  }
  .history-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .history-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--espresso);
  }
  .history-meta {
    font-size: 12px;
    color: var(--muted);
  }
  .history-right {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 3px;
    white-space: nowrap;
  }
  .delta-pill {
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
  }
  .delta-pill.pos {
    background: #e9f6ee;
    color: #1d6b38;
  }
  .delta-pill.neg {
    background: #f8efe2;
    color: #8c5a20;
  }
  .balance-after {
    font-size: 11px;
    color: var(--muted);
  }

  /* Grid de Agendamentos (Somente Visualização) */
  .appointments-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
    margin-bottom: 28px;
    align-items: start;
  }
  .appt-panel {
    background: var(--ivory);
    border: 1px solid var(--line);
    border-radius: 20px;
    padding: clamp(18px, 2.5vw, 24px);
    display: grid;
    gap: 14px;
  }
  .upcoming-panel {
    border-color: rgba(189, 150, 94, 0.45);
    box-shadow: 0 10px 26px rgba(62, 42, 32, 0.06);
  }
  .appt-panel-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
  }
  .appt-kicker {
    display: block;
    font-size: 9px;
    letter-spacing: 2px;
    font-weight: 700;
    color: var(--brown);
    margin-bottom: 4px;
  }
  .appt-panel-head h3 {
    margin: 0;
    font: 600 18px 'Playfair Display', serif;
    color: var(--espresso);
  }
  .appt-count-pill {
    min-width: 28px;
    height: 28px;
    padding: 0 9px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    background: rgba(62, 42, 32, 0.08);
    color: var(--espresso);
  }
  .appt-count-pill.gold {
    background: rgba(189, 150, 94, 0.22);
    color: var(--espresso);
    border: 1px solid rgba(189, 150, 94, 0.45);
  }
  .appt-empty {
    text-align: center;
    padding: 22px 12px;
    border-radius: 14px;
    background: rgba(248, 243, 236, 0.75);
    border: 1px dashed rgba(62, 42, 32, 0.16);
    color: var(--muted);
  }
  .appt-empty p {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
    color: var(--espresso);
  }
  .appt-empty span {
    font-size: 12px;
    line-height: 1.45;
  }
  .appt-list {
    display: grid;
    gap: 10px;
  }
  .appt-card {
    background: #fff;
    border: 1px solid rgba(62, 42, 32, 0.1);
    border-radius: 14px;
    padding: 14px;
    display: grid;
    gap: 10px;
  }
  .appt-card.upcoming {
    border-left: 3px solid var(--gold);
  }
  .appt-card.past {
    opacity: 0.92;
  }
  .appt-card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
    flex-wrap: wrap;
  }
  .appt-datetime {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .appt-datetime strong {
    font-size: 14px;
    color: var(--espresso);
  }
  .appt-datetime span {
    font-size: 12px;
    color: var(--brown);
    font-weight: 500;
  }
  .appt-status {
    font-size: 10.5px;
    font-weight: 700;
    padding: 4px 9px;
    border-radius: 999px;
    white-space: nowrap;
  }
  .appt-status.confirmed {
    background: #e9f6ee;
    color: #1d6b38;
  }
  .appt-status.pending {
    background: #f8efe2;
    color: #8c5a20;
  }
  .appt-status.done {
    background: rgba(62, 42, 32, 0.08);
    color: var(--muted);
  }
  .appt-services {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .appt-srv-tag {
    font-size: 11px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--cream);
    border: 1px solid rgba(189, 150, 94, 0.3);
    color: var(--espresso);
  }
  .appt-financial {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 11.5px;
    color: var(--muted);
    padding-top: 8px;
    border-top: 1px solid rgba(62, 42, 32, 0.07);
  }
  .appt-financial strong {
    color: var(--espresso);
  }
  .appt-notes {
    margin: 0;
    font-size: 11.5px;
    color: var(--muted);
    font-style: italic;
  }

  @media (max-width: 820px) {
    .auth-grid,
    .appointments-grid {
      grid-template-columns: 1fr;
    }
    .field-row {
      grid-template-columns: 1fr;
    }
    .stamps-grid {
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
    }
    .stamp-icon {
      font-size: 16px;
    }
    .stamp-label {
      font-size: 8.5px;
    }
  }
</style>
