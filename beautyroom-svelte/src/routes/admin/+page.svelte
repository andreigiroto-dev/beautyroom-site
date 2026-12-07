<script lang="ts">
  import { onMount } from 'svelte';
  import { CATEGORIES, SERVICES } from '$lib/config';

  interface HistoryItem {
    id: string;
    type: 'earn' | 'redeem' | 'adjust';
    delta: number;
    balanceAfter: number;
    serviceName: string;
    note: string;
    createdAt: string;
  }

  interface AdminClient {
    id: string;
    name: string;
    email: string;
    phone: string;
    phoneFormatted: string;
    cpf: string;
    pointsBalance: number;
    lifetimePoints: number;
    rewardsRedeemed: number;
    createdAt: string | null;
    history: HistoryItem[];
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

  let loading = $state(true);
  let authenticated = $state(false);
  let adminPassword = $state('');
  let loginSubmitting = $state(false);
  let feedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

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
  let recordSaving = $state(false);
  let recordDeletingId = $state<string | null>(null);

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
    isActive: true
  });
  let clients = $state<AdminClient[]>([]);

  let awardingClient = $state<AdminClient | null>(null);
  let awardServiceId = $state('cilios-tradicionais');
  let awardCustomName = $state('');
  let awardNote = $state('');
  let actionBusyId = $state<string | null>(null);
  let expandedHistoryId = $state<string | null>(null);

  let cfgPoints = $state(10);
  let cfgTitle = $state('');
  let cfgDesc = $state('');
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

  async function checkSession() {
    loading = true;
    try {
      const res = await fetch('/api/admin/login');
      const data = await res.json();
      authenticated = Boolean(data.authenticated);
      if (authenticated) {
        await Promise.all([fetchRecords(), fetchClients()]);
      }
    } finally {
      loading = false;
    }
  }

  async function handleAdminLogin(e: SubmitEvent) {
    e.preventDefault();
    feedback = null;
    loginSubmitting = true;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Falha na autenticação.' };
        return;
      }
      adminPassword = '';
      authenticated = true;
      activeModule = null;
      await Promise.all([fetchRecords(), fetchClients()]);
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão com o servidor.' };
    } finally {
      loginSubmitting = false;
    }
  }

  async function handleAdminLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    authenticated = false;
    activeModule = null;
    clients = [];
    records = [];
    feedback = null;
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
    showRecordForm = true;
    feedback = null;
  }

  function openEditRecordForm(rec: ClientRecord) {
    editingRecordId = rec.id;
    formName = rec.name;
    formPhone = rec.phoneFormatted;
    formBirthDate = rec.birthDate || '';
    formServices = [...rec.services];
    formNotes = rec.notes || '';
    showRecordForm = true;
    feedback = null;
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
        notes: formNotes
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
      settings = data.settings;
      clients = data.clients || [];
      cfgPoints = settings.pointsPerReward;
      cfgTitle = settings.rewardTitle;
      cfgDesc = settings.rewardDescription;
    } catch {
      feedback = { type: 'error', text: 'Erro de rede ao buscar clientes.' };
    } finally {
      loadingClients = false;
    }
  }

  function openAwardModal(client: AdminClient) {
    awardingClient = client;
    awardServiceId = 'cilios-tradicionais';
    awardCustomName = '';
    awardNote = '';
    feedback = null;
  }

  async function confirmAddPoint(e: SubmitEvent) {
    e.preventDefault();
    if (!awardingClient) return;
    actionBusyId = awardingClient.id;
    feedback = null;
    try {
      const res = await fetch('/api/admin/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: awardingClient.id,
          delta: 1,
          serviceId: awardServiceId === 'outro' ? '' : awardServiceId,
          serviceName: awardServiceId === 'outro' ? awardCustomName : '',
          note: awardNote
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao adicionar ponto.' };
        return;
      }
      feedback = {
        type: 'success',
        text: `+1 ponto creditado para ${awardingClient.name} (novo saldo: ${data.client.pointsBalance} pts).`
      };
      awardingClient = null;
      await fetchClients();
    } catch {
      feedback = { type: 'error', text: 'Erro ao creditar ponto.' };
    } finally {
      actionBusyId = null;
    }
  }

  async function handleQuickSubtract(client: AdminClient) {
    if (client.pointsBalance <= 0) return;
    if (!confirm(`Remover 1 ponto de ${client.name} (ajuste manual)?`)) return;
    actionBusyId = client.id;
    feedback = null;
    try {
      const res = await fetch('/api/admin/points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: client.id,
          delta: -1,
          serviceName: 'Estorno / ajuste manual',
          note: 'Correção realizada pelo painel admin'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Não foi possível ajustar o saldo.' };
        return;
      }
      feedback = {
        type: 'success',
        text: `-1 ponto ajustado em ${client.name} (saldo atual: ${data.client.pointsBalance} pts).`
      };
      await fetchClients();
    } finally {
      actionBusyId = null;
    }
  }

  async function handleRedeem(client: AdminClient) {
    const cost = settings.pointsPerReward;
    if (client.pointsBalance < cost) return;
    if (
      !confirm(
        `Confirmar resgate do prêmio "${settings.rewardTitle}" para ${client.name}?\nSerão descontados ${cost} pontos do saldo atual.`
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
          rewardName: settings.rewardTitle
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao resgatar prêmio.' };
        return;
      }
      feedback = {
        type: 'success',
        text: `🎉 Resgate registrado para ${client.name}! Saldo restante: ${data.client.pointsBalance} pts.`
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
          pointsPerReward: Number(cfgPoints),
          rewardTitle: cfgTitle.trim(),
          rewardDescription: cfgDesc.trim(),
          isActive: true
        })
      });
      const data = await res.json();
      if (!res.ok) {
        feedback = { type: 'error', text: data.error || 'Erro ao salvar configuração.' };
        return;
      }
      settings = data.settings;
      feedback = {
        type: 'success',
        text: 'Configuração do prêmio atualizada com sucesso para todas as clientes!'
      };
      await fetchClients();
    } finally {
      cfgSaving = false;
    }
  }

  onMount(() => {
    checkSession();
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
      <a href="/conta" class="link-subtle">Área da Cliente</a>
      {#if authenticated}
        <button type="button" class="btn-logout" onclick={handleAdminLogout}>Sair</button>
      {/if}
    </div>
  </header>

  <main class="admin-wrap">
    {#if loading}
      <p class="center-muted">Verificando acesso...</p>
    {:else if !authenticated}
      <section class="login-box">
        <p class="eyebrow"><span></span> ACESSO RESTRITO</p>
        <h1>Painel da Profissional</h1>
        <p class="login-sub">
          Entre com a senha administrativa para gerenciar cadastros de clientes, promoções e o Clube de Fidelidade.
        </p>

        {#if feedback}
          <div class="alert {feedback.type === 'error' ? 'alert-error' : 'alert-success'}">
            {feedback.text}
          </div>
        {/if}

        <form onsubmit={handleAdminLogin} class="login-form">
          <label for="admin-pass">Senha administrativa</label>
          <input
            id="admin-pass"
            type="password"
            bind:value={adminPassword}
            placeholder="Digite a senha do painel"
            autocomplete="current-password"
            required
          />
          <button type="submit" class="btn-dark" disabled={loginSubmitting}>
            {loginSubmitting ? 'Entrando...' : 'Acessar Painel'}
          </button>
        </form>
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

              <div class="form-submit-row">
                <button type="submit" class="btn-dark" disabled={recordSaving}>
                  {recordSaving
                    ? 'Salvando...'
                    : editingRecordId
                      ? 'Salvar Alterações'
                      : 'Salvar Cadastro da Cliente'}
                </button>
              </div>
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
                  placeholder="Buscar por nome, WhatsApp ou e-mail..."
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
                Nenhuma cliente encontrada no Clube de Fidelidade para este filtro.
              </div>
            {:else}
              <div class="client-list">
                {#each clients as client (client.id)}
                  {@const canRedeem = client.pointsBalance >= settings.pointsPerReward}
                  <article class="client-card {canRedeem ? 'ready' : ''}">
                    <div class="client-main">
                      <div class="client-info">
                        <div class="client-name-row">
                          <h3>{client.name}</h3>
                          {#if canRedeem}
                            <span class="ready-badge">🎉 Pronta p/ resgate</span>
                          {/if}
                        </div>
                        <p class="client-contact">
                          {client.phoneFormatted} · {client.email}
                        </p>
                        <div class="mini-stamps">
                          {#each Array.from({ length: settings.pointsPerReward }, (_, i) => i + 1) as n}
                            <span class="dot {n <= client.pointsBalance ? 'on' : ''}"></span>
                          {/each}
                          <span class="pts-text">
                            <strong>{client.pointsBalance}</strong> / {settings.pointsPerReward} pts
                            · {client.rewardsRedeemed} resgate{client.rewardsRedeemed === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>

                      <div class="client-actions">
                        <button
                          type="button"
                          class="btn-award"
                          disabled={actionBusyId === client.id}
                          onclick={() => openAwardModal(client)}
                        >
                          +1 Ponto
                        </button>

                        <button
                          type="button"
                          class="btn-redeem"
                          disabled={!canRedeem || actionBusyId === client.id}
                          onclick={() => handleRedeem(client)}
                        >
                          Resgatar (-{settings.pointsPerReward})
                        </button>

                        <button
                          type="button"
                          class="btn-ghost"
                          disabled={client.pointsBalance <= 0 || actionBusyId === client.id}
                          onclick={() => handleQuickSubtract(client)}
                          title="Remover 1 ponto (ajuste manual)"
                        >
                          -1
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

                    {#if expandedHistoryId === client.id}
                      <div class="client-history">
                        {#if client.history.length === 0}
                          <p class="no-hist">Sem movimentações registradas ainda.</p>
                        {:else}
                          {#each client.history as h (h.id)}
                            <div class="hist-row">
                              <div>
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
              <h2>Regra e Prêmio do Clube Fidelidade</h2>
              <p class="settings-hint">
                Assim que definirem exatamente qual procedimento será o brinde, basta atualizar aqui — muda imediatamente no cartão de todas as clientes!
              </p>

              <div class="field">
                <label for="cfg-title">Nome do prêmio (ex.: Design de Sobrancelha grátis)</label>
                <input id="cfg-title" type="text" bind:value={cfgTitle} maxlength={100} required />
              </div>

              <div class="field">
                <label for="cfg-points">Quantos pontos para ganhar o prêmio</label>
                <input
                  id="cfg-points"
                  type="number"
                  min={3}
                  max={30}
                  bind:value={cfgPoints}
                  required
                />
              </div>

              <div class="field">
                <label for="cfg-desc">Descrição / regulamento exibido para a cliente</label>
                <textarea id="cfg-desc" rows={3} bind:value={cfgDesc} maxlength={320}></textarea>
              </div>

              <button type="submit" class="btn-dark" disabled={cfgSaving}>
                {cfgSaving ? 'Salvando...' : 'Salvar configuração do prêmio'}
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
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Creditar ponto">
        <h3>Confirmar +1 ponto para {awardingClient.name}</h3>
        <p class="modal-sub">
          Saldo atual: <strong>{awardingClient.pointsBalance}</strong> / {settings.pointsPerReward} pontos
        </p>

        <form onsubmit={confirmAddPoint} class="modal-form">
          <div class="field">
            <label for="award-srv">Procedimento concluído</label>
            <select id="award-srv" bind:value={awardServiceId}>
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
              Confirmar +1 Ponto
            </button>
          </div>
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
    background: rgba(248, 243, 236, 0.96);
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
    border: 1px solid rgba(62, 42, 32, 0.2);
    border-radius: 10px;
    background: #fff;
    font-family: inherit;
    font-size: 14px;
    color: var(--ink);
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
  .mini-stamps {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 1px solid rgba(62, 42, 32, 0.25);
    background: #fff;
  }
  .dot.on {
    background: var(--gold);
    border-color: var(--brown);
  }
  .pts-text {
    margin-left: 8px;
    font-size: 12px;
    color: var(--espresso);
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
  .btn-redeem {
    padding: 10px 14px;
    border: none;
    border-radius: 10px;
    background: var(--gold);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
  .btn-redeem:disabled {
    opacity: 0.4;
    cursor: not-allowed;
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

  @media (max-width: 820px) {
    .module-switcher,
    .form-grid-3,
    .services-cat-grid {
      grid-template-columns: 1fr;
    }
    .kpi-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
