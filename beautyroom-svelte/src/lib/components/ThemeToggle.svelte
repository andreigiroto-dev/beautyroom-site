<script lang="ts">
  import { Moon, Sun } from 'lucide-svelte';
  import { themeState } from '$lib/theme.svelte';
</script>

<button
  type="button"
  role="switch"
  aria-checked={themeState.isDark}
  class="theme-switch {themeState.isDark ? 'is-dark' : ''}"
  onclick={() => themeState.toggle()}
  aria-label={themeState.isDark ? 'Desativar tema escuro (ir para tema claro)' : 'Ativar tema escuro'}
  title={themeState.isDark ? 'Tema escuro ativado — clique para tema claro' : 'Tema claro ativado — clique para tema escuro'}
>
  <span class="switch-track-icons" aria-hidden="true">
    <span class="track-sun"><Sun size={12} /></span>
    <span class="track-moon"><Moon size={12} /></span>
  </span>
  <span class="switch-thumb" aria-hidden="true">
    {#if themeState.isDark}
      <Moon size={13} />
    {:else}
      <Sun size={13} />
    {/if}
  </span>
</button>

<style>
  .theme-switch {
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 56px;
    height: 30px;
    padding: 3px;
    border-radius: 999px;
    border: 1.5px solid rgba(189, 150, 94, 0.55);
    background: var(--sand);
    cursor: pointer;
    flex-shrink: 0;
    box-shadow: inset 0 1px 3px rgba(62, 42, 32, 0.14);
    transition:
      background 0.35s ease,
      border-color 0.35s ease,
      box-shadow 0.35s ease;
  }

  .theme-switch:hover {
    border-color: var(--gold);
  }

  .theme-switch.is-dark {
    background: linear-gradient(135deg, #bd965e 0%, #9e7640 100%);
    border-color: rgba(255, 250, 244, 0.3);
    box-shadow:
      inset 0 1px 3px rgba(22, 17, 14, 0.25),
      0 4px 14px rgba(189, 150, 94, 0.35);
  }

  .switch-track-icons {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 7px;
    pointer-events: none;
  }

  .track-sun {
    display: inline-flex;
    color: var(--brown);
    opacity: 0.45;
    transition: opacity 0.3s ease;
  }

  .track-moon {
    display: inline-flex;
    color: var(--brown);
    opacity: 0.65;
    transition: opacity 0.3s ease;
  }

  .theme-switch.is-dark .track-sun {
    color: #fffaf4;
    opacity: 0.8;
  }

  .theme-switch.is-dark .track-moon {
    opacity: 0.25;
  }

  .switch-thumb {
    position: relative;
    z-index: 2;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #fffaf4;
    color: #9e7640;
    display: grid;
    place-content: center;
    box-shadow: 0 2px 6px rgba(34, 21, 14, 0.28);
    transform: translateX(0);
    transition:
      transform 0.35s cubic-bezier(0.34, 1.45, 0.64, 1),
      background 0.3s ease,
      color 0.3s ease;
  }

  .theme-switch.is-dark .switch-thumb {
    transform: translateX(26px);
    background: #211914;
    color: #e6cfa8;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
  }
</style>
