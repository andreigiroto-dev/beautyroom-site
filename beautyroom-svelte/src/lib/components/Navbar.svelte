<script lang="ts">
  interface NavUser {
    name: string;
    pointsBalance: number;
  }

  let {
    onOpenBooking,
    loggedUser = null,
    pointsPerReward = 10
  } = $props<{
    onOpenBooking: (serviceId?: string) => void;
    loggedUser?: NavUser | null;
    pointsPerReward?: number;
  }>();
  let menuOpen = $state(false);

  function toggleMenu() {
    menuOpen = !menuOpen;
  }

  function handleNavClick() {
    menuOpen = false;
  }
</script>

<header class="site-header" id="topo">
  <a class="brand" href="#topo" aria-label="Beauty Room - início">
    <span class="brand-monogram">BR</span>
    <div class="brand-name">
      <span class="brand-title">BEAUTY ROOM</span>
      <span class="brand-sub">BELEZA PENSADA PARA VOCÊ</span>
    </div>
  </a>

  <button class="menu-toggle" aria-label="Abrir menu" aria-expanded={menuOpen} onclick={toggleMenu}>
    <span></span><span></span><span></span>
  </button>

  <nav class="main-nav {menuOpen ? 'open' : ''}" aria-label="Navegação principal">
    <a href="#inicio" onclick={handleNavClick}>Início</a>
    <a href="#sobre" onclick={handleNavClick}>O espaço</a>
    <a href="#servicos" onclick={handleNavClick}>Procedimentos</a>
    <a href="#galeria" onclick={handleNavClick}>Galeria</a>
    <a href="#duvidas" onclick={handleNavClick}>Dúvidas</a>
    <a href="#contato" onclick={handleNavClick}>Contato</a>
    <a
      href="/conta"
      class="nav-loyalty-pill"
      onclick={handleNavClick}
      title="Clube Fidelidade Beauty Room (opcional)"
    >
      {#if loggedUser}
        ✦ {loggedUser.name.split(' ')[0]} · <strong>{loggedUser.pointsBalance}/{pointsPerReward}</strong>
      {:else}
        ✦ Clube Fidelidade
      {/if}
    </a>
  </nav>

  <!-- [STATUS ATENDIMENTO: ATENDENDO HOJE COM PULSO VIVO] -->
  <div class="header-status-pill" title="Atendimento com hora marcada em Mauá, SP">
    <span class="status-pulse-dot">
      <span class="pulse-ring"></span>
      <span class="pulse-core"></span>
    </span>
    <div class="status-pill-text">
      <span class="status-title">Atendendo Hoje</span>
      <span class="status-sub"><span class="status-pin">📍</span> Mauá · São Paulo</span>
    </div>
  </div>
  <!-- [FIM STATUS ATENDIMENTO] -->
</header>

<style>
  .nav-loyalty-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 7px 14px;
    border-radius: 999px;
    border: 1px solid rgba(189, 150, 94, 0.5);
    background: rgba(255, 250, 244, 0.92);
    color: var(--espresso);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.4px;
    white-space: nowrap;
    transition: all 0.2s ease;
  }
  .nav-loyalty-pill:hover {
    background: var(--espresso);
    color: var(--ivory) !important;
    border-color: var(--espresso);
    transform: translateY(-1px);
  }
</style>
