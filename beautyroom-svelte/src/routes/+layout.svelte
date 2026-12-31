<script lang="ts">
  import { onMount } from 'svelte';
  import '../app.css';
  import { themeState } from '$lib/theme.svelte';

  let { children } = $props();

  onMount(() => {
    themeState.init();
  });
</script>

{@render children()}
