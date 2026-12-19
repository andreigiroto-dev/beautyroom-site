<script lang="ts">
  import { onMount } from 'svelte';
  import { RESPONSIBILITY_TERM_TEXT } from '$lib/anamnesis';

  let {
    value = $bindable(''),
    clientName = '',
    onSigned
  }: {
    value: string;
    clientName?: string;
    onSigned?: () => void;
  } = $props();

  let inlineCanvas = $state<HTMLCanvasElement | null>(null);
  let modalCanvas = $state<HTMLCanvasElement | null>(null);
  let fullscreenOpen = $state(false);
  let isDrawing = false;
  let hasDrawnModal = $state(false);
  let lastPoint: { x: number; y: number } | null = null;

  function setupCanvas(canvas: HTMLCanvasElement, initialDataUrl?: string) {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(280, Math.round(rect.width));
    const cssH = Math.max(140, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2b1d16';
    ctx.lineWidth = 2.4;

    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, cssW, cssH);
        const scale = Math.min(cssW / img.width, cssH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (cssW - drawW) / 2;
        const dy = (cssH - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);
      };
      img.src = initialDataUrl;
    }
  }

  function getPoint(canvas: HTMLCanvasElement, e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  function exportCompressedPng(canvas: HTMLCanvasElement): string {
    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 220;
    const octx = out.getContext('2d');
    if (!octx) return canvas.toDataURL('image/png');
    octx.drawImage(canvas, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function handlePointerDown(canvas: HTMLCanvasElement | null, e: PointerEvent, isModal: boolean) {
    if (!canvas) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getPoint(canvas, e);
    isDrawing = true;
    lastPoint = pt;

    // Suporte a pressão da S Pen / caneta digital no tablet Samsung
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    ctx.lineWidth = Math.max(1.6, Math.min(4.0, 1.8 + pressure * 2.0));
    ctx.strokeStyle = '#2b1d16';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();

    if (isModal) hasDrawnModal = true;
  }

  function handlePointerMove(canvas: HTMLCanvasElement | null, e: PointerEvent) {
    if (!isDrawing || !canvas || !lastPoint) return;
    e.preventDefault();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getPoint(canvas, e);
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    ctx.lineWidth = Math.max(1.6, Math.min(4.0, 1.8 + pressure * 2.0));

    const midX = (lastPoint.x + pt.x) / 2;
    const midY = (lastPoint.y + pt.y) / 2;

    ctx.beginPath();
    ctx.moveTo(lastPoint.x, lastPoint.y);
    ctx.quadraticCurveTo(lastPoint.x, lastPoint.y, midX, midY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPoint = pt;
  }

  function handlePointerUp(canvas: HTMLCanvasElement | null, e: PointerEvent, isModal: boolean) {
    if (!isDrawing || !canvas) return;
    isDrawing = false;
    lastPoint = null;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignora caso já liberado
    }
    if (!isModal) {
      value = exportCompressedPng(canvas);
      onSigned?.();
    }
  }

  function clearInline() {
    value = '';
    if (inlineCanvas) {
      const ctx = inlineCanvas.getContext('2d');
      if (ctx) {
        const rect = inlineCanvas.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);
      }
    }
  }

  function openFullscreen() {
    fullscreenOpen = true;
    hasDrawnModal = Boolean(value);
    requestAnimationFrame(() => {
      if (modalCanvas) {
        setupCanvas(modalCanvas, value || undefined);
      }
    });
  }

  function clearModal() {
    hasDrawnModal = false;
    if (modalCanvas) {
      const ctx = modalCanvas.getContext('2d');
      if (ctx) {
        const rect = modalCanvas.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);
      }
    }
  }

  function confirmModalSignature() {
    if (!modalCanvas) return;
    if (!hasDrawnModal) {
      value = '';
      clearInline();
    } else {
      const dataUrl = exportCompressedPng(modalCanvas);
      value = dataUrl;
      if (inlineCanvas) {
        setupCanvas(inlineCanvas, dataUrl);
      }
      onSigned?.();
    }
    fullscreenOpen = false;
  }

  onMount(() => {
    if (inlineCanvas) {
      setupCanvas(inlineCanvas, value || undefined);
    }
  });

  $effect(() => {
    // Re-desenha se outra cliente for carregada no editor
    const currentVal = value;
    if (inlineCanvas && !isDrawing) {
      setupCanvas(inlineCanvas, currentVal || undefined);
    }
  });
</script>

<div class="sig-pad-wrap">
  <div class="sig-pad-head">
    <div>
      <strong>✍️ Assinatura Digital (Tablet / S Pen / Dedo)</strong>
      <span>A cliente pode assinar diretamente na tela abaixo ou abrir o Modo Tablet em tela cheia.</span>
    </div>
    <div class="sig-pad-actions">
      <button type="button" class="sig-btn-tablet" onclick={openFullscreen}>
        📱 Modo Tablet (Tela Cheia)
      </button>
      {#if value}
        <button type="button" class="sig-btn-clear" onclick={clearInline}>
          Limpar
        </button>
      {/if}
    </div>
  </div>

  <div class="sig-canvas-box">
    {#if !value}
      <span class="sig-placeholder" aria-hidden="true">Assine aqui com a S Pen ou o dedo</span>
    {/if}
    <canvas
      bind:this={inlineCanvas}
      class="sig-canvas"
      onpointerdown={(e) => handlePointerDown(inlineCanvas, e, false)}
      onpointermove={(e) => handlePointerMove(inlineCanvas, e)}
      onpointerup={(e) => handlePointerUp(inlineCanvas, e, false)}
      onpointercancel={(e) => handlePointerUp(inlineCanvas, e, false)}
    ></canvas>
    <div class="sig-baseline" aria-hidden="true"></div>
  </div>
</div>

{#if fullscreenOpen}
  <div class="sig-modal-backdrop" role="dialog" aria-modal="true" aria-label="Assinatura digital no tablet">
    <div class="sig-modal-card">
      <div class="sig-modal-head">
        <div>
          <span class="sig-modal-kicker">THAIS LEITE · BEAUTY CARE</span>
          <h4>Termo de Responsabilidade & Assinatura</h4>
          {#if clientName}
            <p class="sig-modal-client">Cliente: <strong>{clientName}</strong></p>
          {/if}
        </div>
        <button
          type="button"
          class="sig-modal-close"
          onclick={() => (fullscreenOpen = false)}
          aria-label="Fechar"
        >
          ×
        </button>
      </div>

      <p class="sig-modal-term">{RESPONSIBILITY_TERM_TEXT}</p>

      <div class="sig-modal-canvas-wrap">
        {#if !hasDrawnModal}
          <span class="sig-placeholder" aria-hidden="true">Assine com o dedo ou S Pen nesta área</span>
        {/if}
        <canvas
          bind:this={modalCanvas}
          class="sig-canvas sig-canvas-lg"
          onpointerdown={(e) => handlePointerDown(modalCanvas, e, true)}
          onpointermove={(e) => handlePointerMove(modalCanvas, e)}
          onpointerup={(e) => handlePointerUp(modalCanvas, e, true)}
          onpointercancel={(e) => handlePointerUp(modalCanvas, e, true)}
        ></canvas>
        <div class="sig-baseline" aria-hidden="true"></div>
      </div>

      <div class="sig-modal-footer">
        <button type="button" class="sig-btn-clear" onclick={clearModal}>
          Apagar e refazer
        </button>
        <div class="sig-modal-right">
          <button type="button" class="sig-btn-cancel" onclick={() => (fullscreenOpen = false)}>
            Cancelar
          </button>
          <button type="button" class="sig-btn-confirm" onclick={confirmModalSignature}>
            ✓ Confirmar Assinatura
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  .sig-pad-wrap {
    display: grid;
    gap: 10px;
  }
  .sig-pad-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .sig-pad-head strong {
    display: block;
    font-size: 13px;
    color: #5c2e0e;
  }
  .sig-pad-head span {
    display: block;
    font-size: 11.5px;
    color: var(--muted, #7a6658);
  }
  .sig-pad-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sig-btn-tablet {
    border: 1px solid #753c12;
    background: #753c12;
    color: #fffaf4;
    border-radius: 8px;
    padding: 7px 13px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .sig-btn-tablet:hover {
    opacity: 0.92;
  }
  .sig-btn-clear,
  .sig-btn-cancel {
    border: 1px solid rgba(62, 42, 32, 0.25);
    background: #fff;
    color: var(--espresso, #3e2a20);
    border-radius: 8px;
    padding: 7px 13px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .sig-btn-clear:hover,
  .sig-btn-cancel:hover {
    background: #f5ece2;
  }

  .sig-canvas-box {
    position: relative;
    border: 1.5px dashed rgba(117, 60, 18, 0.4);
    border-radius: 12px;
    background: #fffdf9;
    overflow: hidden;
  }
  .sig-canvas {
    display: block;
    width: 100%;
    height: 165px;
    touch-action: none;
    cursor: crosshair;
  }
  .sig-placeholder {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    font-size: 13px;
    color: rgba(122, 102, 88, 0.65);
    pointer-events: none;
    user-select: none;
  }
  .sig-baseline {
    position: absolute;
    left: 22px;
    right: 22px;
    bottom: 28px;
    height: 1px;
    background: rgba(117, 60, 18, 0.22);
    pointer-events: none;
  }

  /* Modo Tablet (Tela Cheia) */
  .sig-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: rgba(34, 21, 14, 0.78);
    backdrop-filter: blur(4px);
    display: grid;
    place-items: center;
    padding: 16px;
  }
  .sig-modal-card {
    width: 100%;
    max-width: 820px;
    background: #fffcf7;
    border: 1px solid rgba(189, 150, 94, 0.45);
    border-radius: 18px;
    padding: 22px;
    display: grid;
    gap: 14px;
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.35);
  }
  .sig-modal-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .sig-modal-kicker {
    display: block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1.8px;
    color: #753c12;
  }
  .sig-modal-head h4 {
    margin: 3px 0 0;
    font: 500 22px/1.2 "Playfair Display", Georgia, serif;
    color: var(--espresso, #3e2a20);
  }
  .sig-modal-client {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--muted, #7a6658);
  }
  .sig-modal-close {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 1px solid rgba(62, 42, 32, 0.2);
    background: #fff;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
    color: var(--espresso, #3e2a20);
  }
  .sig-modal-term {
    margin: 0;
    padding: 12px 14px;
    border-radius: 10px;
    background: #faf5ee;
    border-left: 3px solid #753c12;
    font-size: 13px;
    line-height: 1.55;
    color: var(--espresso, #3e2a20);
  }
  .sig-modal-canvas-wrap {
    position: relative;
    border: 2px dashed rgba(117, 60, 18, 0.45);
    border-radius: 14px;
    background: #ffffff;
    overflow: hidden;
  }
  .sig-canvas-lg {
    height: 290px;
  }
  .sig-modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .sig-modal-right {
    display: flex;
    gap: 10px;
  }
  .sig-btn-confirm {
    border: none;
    background: #2f7d47;
    color: #fff;
    border-radius: 10px;
    padding: 11px 20px;
    font-size: 13.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .sig-btn-confirm:hover {
    opacity: 0.92;
  }

  @media (max-width: 600px) {
    .sig-modal-card {
      padding: 16px;
    }
    .sig-canvas-lg {
      height: 220px;
    }
  }
</style>
