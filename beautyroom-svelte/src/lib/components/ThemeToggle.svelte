<script lang="ts">
  import { Moon, Sun } from 'lucide-svelte';
  import { themeState } from '$lib/theme.svelte';

  let { compact = false }: { compact?: boolean } = $props();
</script>

<button
  type="button"
  class="theme-toggle-btn {compact ? 'compact' : ''}"
  onclick={() => themeState.toggle()}
  aria-label={themeState.isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
  title={themeState.isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
>
  <span class="theme-icon" aria-hidden="true">
    {#if themeState.isDark}
      <Sun size={15} />
    {:else}
      <Moon size={15} />
    {/if}
  </span>
  {#if !compact}
    <span class="theme-label">{themeState.isDark ? 'Claro' : 'Escuro'}</span>
  {/if}
</button>

<style>
  .theme-toggle-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 36px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--ivory);
    color: var(--espresso);
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.4px;
    cursor: pointer;
    flex-shrink: 0;
    transition: all 0.2s ease;
  }
  .theme-toggle-btn.compact {
    width: 36px;
    padding: 0;
  }
  .theme-toggle-btn:hover {
    border-color: var(--gold);
    color: var(--gold);
    transform: translateY(-1px);
  }
  .theme-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--gold);
  }
  @media (max-width: 1100px) {
    .theme-label {
      display: none;
    }
    .theme-toggle-btn {
      width: 36px;
      padding: 0;
    }
  }
</style>
