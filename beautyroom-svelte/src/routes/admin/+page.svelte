<script lang="ts">
  import { onMount } from 'svelte';
  import { SERVICES } from '$lib/config';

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

  interface LoyaltySettings {
    pointsPerReward: number;
    rewardTitle: string;
    rewardDescription: string;
    isActive: boolean;
  }

  const serviceOptions = Object.values(SERVICES);

  let loading = $state(true);
  let authenticated = $state(false);
  let adminPassword = $state('');
  let loginSubmitting = $state(false);
  let feedback = $state<{ type: 'error' | 'success'; text: string } | null>(null);

  let activeTab = $state<'clients' | 'settings'>('clients');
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

  // Modal / drawer rápido para dar +1 ponto
  let awardingClient = $state<AdminClient | null>(null);
  let awardServiceId = $state('cilios-tradicionais');
  let awardCustomName = $state('');
  let awardNote = $state('');
  let actionBusyId = $state<string | null>(null);
  let expandedHistoryId = $state<string | null>(null);

  // Form de configurações do prêmio
  let cfgPoints = $state(10);
  let cfgTitle = $state('');
  let cfgDesc = $state('');
  let cfgSaving = $state(false);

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

  async function checkSession() {
    loading = true;
    try {
      const res = await fetch('/api/admin/login');
      const data = await res.json();
      authenticated = Boolean(data.authenticated);
      if (authenticated) {
        await fetchClients();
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
      await fetchClients();
    } catch {
      feedback = { type: 'error', text: 'Erro de conexão com o servidor.' };
    } finally {
      loginSubmitting = false;
    }
  }

  async function handleAdminLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    authenticated = false;
    clients = [];
    feedback = null;
  }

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
  <title>Painel Admin · Clube Fidelidade | Beauty Room</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="admin-page">
  <header class="admin-header">
    <a class="brand" href="/">
      <span class="brand-monogram">BR</span>
      <div class="brand-name">
        <span class="brand-title">BEAUTY ROOM</span>
        <span class="brand-sub">PAINEL FIDELIDADE</span>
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
          Entre com a senha administrativa para confirmar atendimentos (+1 ponto), registrar resgates e configurar o prêmio de fidelidade.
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
      <!-- KPIs -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Clientes cadastradas</span>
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
      </section>

      {#if feedback}
        <div class="alert {feedback.type === 'error' ? 'alert-error' : 'alert-success'}">
          {feedback.text}
        </div>
      {/if}

      <!-- Abas -->
      <div class="admin-tabs">
        <button
          type="button"
          class:active={activeTab === 'clients'}
          onclick={() => (activeTab = 'clients')}
        >
          Clientes & Pontos
        </button>
        <button
          type="button"
          class:active={activeTab === 'settings'}
          onclick={() => (activeTab = 'settings')}
        >
          Configurar Prêmio ({settings.pointsPerReward} pts)
        </button>
      </div>

      {#if activeTab === 'clients'}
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
            Nenhuma cliente encontrada para este filtro.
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
            Assim que vocês definirem exatamente qual procedimento será o brinde, basta atualizar aqui — muda imediatamente no cartão de todas as clientes!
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
            <textarea
              id="cfg-desc"
              rows={3}
              bind:value={cfgDesc}
              maxlength={320}
            ></textarea>
          </div>

          <button type="submit" class="btn-dark" disabled={cfgSaving}>
            {cfgSaving ? 'Salvando...' : 'Salvar configuração do prêmio'}
          </button>
        </form>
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
    max-width: 1080px;
    margin: 0 auto;
    padding: 32px 18px 80px;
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
  .field label {
    font-size: 12px;
    font-weight: 600;
    color: var(--espresso);
  }
  .login-form input,
  .field input,
  .field select,
  .field textarea,
  .search-form input {
    width: 100%;
    padding: 11px 13px;
    border: 1px solid rgba(62, 42, 32, 0.2);
    border-radius: 10px;
    background: #fff;
    font-family: inherit;
    font-size: 14px;
  }

  .btn-dark {
    padding: 13px 18px;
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
    margin-bottom: 22px;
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
    margin-bottom: 18px;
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
    margin-bottom: 18px;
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
    margin: 4px 0 10px;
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
  .btn-ghost {
    padding: 9px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: #fff;
    color: var(--espresso);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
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

  @media (max-width: 780px) {
    .kpi-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
