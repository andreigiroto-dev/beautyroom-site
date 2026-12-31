<script lang="ts">
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';

  interface NavUser {
    name: string;
    pointsBalance: number;
  }

  let {
    onOpenBooking,
    loggedUser = null,
    pointsPerReward = 10
  }: {
    onOpenBooking: (serviceId?: string) => void;
    loggedUser?: NavUser | null;
    pointsPerReward?: number;
  } = $props();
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
      <span class="nav-loyalty-shine" aria-hidden="true"></span>
      <span class="nav-loyalty-content">
        {#if loggedUser}
          <span class="nav-loyalty-kicker">Minha conta</span>
          <span class="nav-loyalty-main">
            ✦ {loggedUser.name.split(' ')[0]} · <strong>{loggedUser.pointsBalance}/{pointsPerReward}</strong>
          </span>
        {:else}
          <span class="nav-loyalty-kicker">Login</span>
          <span class="nav-loyalty-main">✦ Clube Fidelidade</span>
        {/if}
      </span>
    </a>
  </nav>

  <div class="header-right-tools">
    <ThemeToggle />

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
  </div>
</header>

<style>
  .header-right-tools {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .nav-loyalty-pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 9px 22px;
    min-height: 46px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: linear-gradient(135deg, #bd965e 0%, #9e7640 100%);
    color: #ffffff !important;
    box-shadow: 0 8px 22px rgba(189, 150, 94, 0.35);
    overflow: hidden;
    white-space: nowrap;
    line-height: 1.1;
    transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .nav-loyalty-content {
    position: relative;
    z-index: 2;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 2px;
  }
  .nav-loyalty-kicker {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.9);
    line-height: 1;
  }
  .nav-loyalty-main {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 0.45px;
    color: #ffffff;
    line-height: 1.15;
  }
  .nav-loyalty-shine {
    position: absolute;
    top: 0;
    left: -100%;
    width: 60%;
    height: 100%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.35), transparent);
    transform: skewX(-20deg);
    animation: navShimmerButton 4s infinite ease-in-out;
    pointer-events: none;
    z-index: 1;
  }
  @keyframes navShimmerButton {
    0% { left: -100%; }
    25% { left: 160%; }
    100% { left: 160%; }
  }
  .nav-loyalty-pill:hover {
    background: linear-gradient(135deg, #caa36b 0%, #ad8249 100%);
    color: #ffffff !important;
    border-color: rgba(255, 255, 255, 0.35);
    box-shadow: 0 12px 28px rgba(189, 150, 94, 0.48);
    transform: translateY(-2px) scale(1.02);
  }
</style>
