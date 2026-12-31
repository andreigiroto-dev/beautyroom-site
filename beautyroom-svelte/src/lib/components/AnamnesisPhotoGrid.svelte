<script lang="ts">
  interface PhotoItem {
    slotIndex: number;
    contentType: string;
    sizeBytes: number;
    caption: string;
    updatedAt: string | null;
    url: string;
  }

  let {
    recordId = null,
    onCountChange
  }: {
    recordId: string | null;
    onCountChange?: (count: number) => void;
  } = $props();

  const TOTAL_SLOTS = 10;
  const SLOTS = Array.from({ length: TOTAL_SLOTS }, (_, i) => i);

  let photosBySlot = $state<Record<number, PhotoItem | undefined>>({});
  let loading = $state(false);
  let busySlots = $state<Record<number, boolean>>({});
  let dragOverSlot = $state<number | null>(null);
  let bulkDragOver = $state(false);
  let photoError = $state<string | null>(null);
  let photoNotice = $state<string | null>(null);
  let lightboxUrl = $state<string | null>(null);
  let lightboxTitle = $state('');
  let captionDrafts = $state<Record<number, string>>({});

  let loadedForRecordId = '';

  function formatSize(bytes: number): string {
    if (!bytes) return '';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function emitCount() {
    const count = SLOTS.filter((i) => Boolean(photosBySlot[i])).length;
    onCountChange?.(count);
  }

  async function loadPhotos(id: string) {
    loading = true;
    photoError = null;
    try {
      const res = await fetch(`/api/admin/records/${id}/photos`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        photoError = d.error || 'Não foi possível carregar as fotos.';
        return;
      }
      const data = await res.json();
      const nextMap: Record<number, PhotoItem | undefined> = {};
      const nextDrafts: Record<number, string> = {};
      for (const item of (data.photos || []) as PhotoItem[]) {
        nextMap[item.slotIndex] = item;
        nextDrafts[item.slotIndex] = item.caption || '';
      }
      photosBySlot = nextMap;
      captionDrafts = nextDrafts;
      emitCount();
    } catch {
      photoError = 'Erro de conexão ao carregar fotos.';
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    const id = recordId || '';
    if (!id) {
      loadedForRecordId = '';
      photosBySlot = {};
      captionDrafts = {};
      emitCount();
      return;
    }
    if (id !== loadedForRecordId) {
      loadedForRecordId = id;
      loadPhotos(id);
    }
  });

  // Mantém a imagem original em HD se <= 6 MB; apenas otimiza para 1920px HD se for muito grande
  async function prepareHdImage(file: File): Promise<File> {
    const isSupported = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (isSupported && file.size <= 6 * 1024 * 1024) {
      return file;
    }

    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxDim = 1920;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const nameBase = file.name.replace(/\.[^.]+$/, '') || 'procedimento';
            resolve(new File([blob], `${nameBase}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.9
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  async function uploadToSlot(slot: number, rawFile: File) {
    if (!recordId) return;
    if (!rawFile.type.startsWith('image/')) {
      photoError = 'Selecione apenas arquivos de imagem (JPG, PNG ou WebP).';
      return;
    }

    photoError = null;
    photoNotice = null;
    busySlots = { ...busySlots, [slot]: true };

    try {
      const file = await prepareHdImage(rawFile);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('caption', captionDrafts[slot] || '');

      const res = await fetch(`/api/admin/records/${recordId}/photos/${slot}`, {
        method: 'PUT',
        body: fd
      });
      const data = await res.json();
      if (!res.ok) {
        photoError = data.error || `Erro ao enviar a Foto ${slot + 1}.`;
        return;
      }
      photosBySlot = { ...photosBySlot, [slot]: data.photo };
      captionDrafts = { ...captionDrafts, [slot]: data.photo.caption || '' };
      photoNotice = `Foto ${slot + 1} salva em HD com sucesso!`;
      emitCount();
    } catch {
      photoError = `Erro de conexão ao enviar a Foto ${slot + 1}.`;
    } finally {
      busySlots = { ...busySlots, [slot]: false };
    }
  }

  async function saveCaption(slot: number) {
    if (!recordId || !photosBySlot[slot]) return;
    const caption = (captionDrafts[slot] || '').trim();
    if (caption === (photosBySlot[slot]?.caption || '')) return;
    try {
      const res = await fetch(`/api/admin/records/${recordId}/photos/${slot}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption })
      });
      if (res.ok && photosBySlot[slot]) {
        photosBySlot = {
          ...photosBySlot,
          [slot]: { ...photosBySlot[slot]!, caption }
        };
      }
    } catch {
      // Silencioso
    }
  }

  async function deleteSlot(slot: number) {
    if (!recordId || !photosBySlot[slot]) return;
    if (!confirm(`Remover a Foto ${slot + 1} desta cliente?`)) return;
    photoError = null;
    photoNotice = null;
    busySlots = { ...busySlots, [slot]: true };
    try {
      const res = await fetch(`/api/admin/records/${recordId}/photos/${slot}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        photoError = d.error || 'Erro ao remover foto.';
        return;
      }
      const next = { ...photosBySlot };
      delete next[slot];
      photosBySlot = next;
      captionDrafts = { ...captionDrafts, [slot]: '' };
      emitCount();
    } catch {
      photoError = 'Erro de conexão ao remover foto.';
    } finally {
      busySlots = { ...busySlots, [slot]: false };
    }
  }

  function handleSlotDrop(slot: number, e: DragEvent) {
    e.preventDefault();
    dragOverSlot = null;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void uploadToSlot(slot, file);
    }
  }

  function handleSlotFileInput(slot: number, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      void uploadToSlot(slot, file);
    }
  }

  async function handleBulkFiles(fileList: FileList | null | undefined) {
    if (!recordId || !fileList || fileList.length === 0) return;
    const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      photoError = 'Nenhum arquivo de imagem válido foi selecionado.';
      return;
    }
    const freeSlots = SLOTS.filter((i) => !photosBySlot[i]);
    if (freeSlots.length === 0) {
      photoError = 'Todos os 10 espaços de foto já estão preenchidos. Arraste diretamente sobre um espaço para substituir.';
      return;
    }
    const toUpload = imageFiles.slice(0, freeSlots.length);
    for (let idx = 0; idx < toUpload.length; idx++) {
      await uploadToSlot(freeSlots[idx], toUpload[idx]);
    }
  }

  function handleBulkDrop(e: DragEvent) {
    e.preventDefault();
    bulkDragOver = false;
    void handleBulkFiles(e.dataTransfer?.files);
  }
</script>

<div class="photos-section">
  <div class="section-bar">FOTOS DOS PROCEDIMENTOS (ATÉ 10 IMAGENS EM HD)</div>
  <div class="photos-body">
    {#if !recordId}
      <div class="photos-locked-box">
        <strong>📌 Salve o cadastro da cliente primeiro</strong>
        <p>
          Assim que você salvar os dados básicos da cliente (nome e WhatsApp), os <strong>10 espaços de foto em HD</strong> com arrastar e soltar serão liberados automaticamente.
        </p>
      </div>
    {:else}
      <!-- Área rápida para arrastar várias fotos de uma vez -->
      <label
        class="bulk-dropzone {bulkDragOver ? 'drag-over' : ''}"
        ondragover={(e) => {
          e.preventDefault();
          bulkDragOver = true;
        }}
        ondragleave={() => (bulkDragOver = false)}
        ondrop={handleBulkDrop}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          class="hidden-file-input"
          onchange={(e) => {
            const input = e.currentTarget as HTMLInputElement;
            void handleBulkFiles(input.files);
            input.value = '';
          }}
        />
        <span class="bulk-icon">📸</span>
        <div>
          <strong>Arraste e solte até 10 fotos aqui (ou clique para selecionar várias)</strong>
          <span>Qualidade HD (JPG, PNG ou WebP até 8 MB por foto) · Salvas automaticamente no banco de dados</span>
        </div>
      </label>

      {#if photoError}
        <div class="photo-alert error">{photoError}</div>
      {/if}
      {#if photoNotice}
        <div class="photo-alert ok">{photoNotice}</div>
      {/if}

      {#if loading}
        <p class="photos-loading">Carregando fotos da cliente...</p>
      {:else}
        <div class="photo-slots-grid">
          {#each SLOTS as slot (slot)}
            {@const photo = photosBySlot[slot]}
            {@const isBusy = Boolean(busySlots[slot])}
            <div
              class="photo-slot {photo ? 'filled' : ''} {dragOverSlot === slot ? 'drag-over' : ''}"
              role="region"
              aria-label={`Espaço da Foto ${slot + 1}`}
              ondragover={(e) => {
                e.preventDefault();
                dragOverSlot = slot;
              }}
              ondragleave={() => {
                if (dragOverSlot === slot) dragOverSlot = null;
              }}
              ondrop={(e) => handleSlotDrop(slot, e)}
            >
              <div class="slot-head">
                <span class="slot-num">Foto {slot + 1} de 10</span>
                {#if photo}
                  <span class="slot-size">{formatSize(photo.sizeBytes)}</span>
                {/if}
              </div>

              {#if isBusy}
                <div class="slot-drop-area busy">
                  <span>Enviando foto em HD...</span>
                </div>
              {:else if photo}
                <div class="slot-preview-wrap">
                  <button
                    type="button"
                    class="slot-img-btn"
                    onclick={() => {
                      lightboxUrl = photo.url;
                      lightboxTitle = photo.caption || `Foto ${slot + 1}`;
                    }}
                    title="Clique para ampliar em HD"
                  >
                    <img src={photo.url} alt={photo.caption || `Foto ${slot + 1}`} loading="lazy" />
                  </button>
                </div>

                <input
                  type="text"
                  class="slot-caption-input"
                  bind:value={captionDrafts[slot]}
                  maxlength={140}
                  placeholder="Legenda (ex.: Antes / Depois)"
                  onblur={() => saveCaption(slot)}
                />

                <div class="slot-actions">
                  <label class="slot-btn replace">
                    Trocar
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      class="hidden-file-input"
                      onchange={(e) => handleSlotFileInput(slot, e)}
                    />
                  </label>
                  <button
                    type="button"
                    class="slot-btn remove"
                    onclick={() => deleteSlot(slot)}
                  >
                    Remover
                  </button>
                </div>
              {:else}
                <label class="slot-drop-area">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    class="hidden-file-input"
                    onchange={(e) => handleSlotFileInput(slot, e)}
                  />
                  <span class="drop-plus">+</span>
                  <strong>Arraste e solte a foto</strong>
                  <span>ou clique para escolher</span>
                </label>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
</div>

{#if lightboxUrl}
  <div
    class="lightbox-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) lightboxUrl = null;
    }}
  >
    <div
      class="lightbox-card"
      role="dialog"
      aria-modal="true"
      aria-label="Visualizar foto em HD"
      tabindex="-1"
      onkeydown={(e) => {
        if (e.key === 'Escape') lightboxUrl = null;
      }}
    >
      <div class="lightbox-head">
        <strong>{lightboxTitle}</strong>
        <button type="button" class="lightbox-close" onclick={() => (lightboxUrl = null)}>×</button>
      </div>
      <img src={lightboxUrl} alt={lightboxTitle} class="lightbox-img" />
    </div>
  </div>
{/if}

<style>
  .photos-section {
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-card);
    overflow: hidden;
  }
  .section-bar {
    background: #753c12;
    color: #fffaf4;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 1.4px;
    padding: 8px 14px;
  }
  .photos-body {
    padding: 14px;
    display: grid;
    gap: 12px;
  }

  .photos-locked-box {
    padding: 18px;
    border-radius: 10px;
    background: var(--surface-soft);
    border: 1px dashed var(--line);
    text-align: center;
  }
  .photos-locked-box strong {
    display: block;
    font-size: 14px;
    color: var(--espresso);
    margin-bottom: 4px;
  }
  .photos-locked-box p {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted, #7a6658);
  }

  .hidden-file-input {
    display: none;
  }

  .bulk-dropzone {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 10px;
    border: 2px dashed rgba(189, 150, 94, 0.55);
    background: var(--surface-soft);
    cursor: pointer;
    transition: all 0.15s;
  }
  .bulk-dropzone:hover,
  .bulk-dropzone.drag-over {
    border-color: var(--gold);
    background: var(--sand);
  }
  .bulk-icon {
    font-size: 24px;
    line-height: 1;
  }
  .bulk-dropzone strong {
    display: block;
    font-size: 13px;
    color: var(--espresso);
  }
  .bulk-dropzone span {
    display: block;
    font-size: 11.5px;
    color: var(--muted, #7a6658);
    margin-top: 2px;
  }

  .photo-alert {
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 600;
  }
  .photo-alert.error {
    background: #fdeceb;
    color: #9b2626;
    border: 1px solid rgba(155, 38, 38, 0.25);
  }
  .photo-alert.ok {
    background: #eaf6ed;
    color: #1f5c33;
    border: 1px solid rgba(31, 92, 51, 0.25);
  }

  .photos-loading {
    text-align: center;
    font-size: 13px;
    color: var(--muted, #7a6658);
    margin: 12px 0;
  }

  .photo-slots-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .photo-slot {
    border: 1.5px dashed var(--line);
    border-radius: 12px;
    background: var(--surface-soft);
    padding: 10px;
    display: grid;
    gap: 8px;
    transition: border-color 0.15s, background 0.15s, transform 0.15s;
  }
  .photo-slot.filled {
    border-style: solid;
    border-color: var(--line);
    background: var(--surface-card);
  }
  .photo-slot.drag-over {
    border-color: var(--gold);
    border-style: solid;
    background: var(--sand);
    transform: scale(1.01);
  }

  .slot-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
    font-weight: 700;
    color: var(--espresso);
  }
  .slot-size {
    font-weight: 500;
    color: var(--muted, #7a6658);
    font-size: 11px;
  }

  .slot-drop-area {
    height: 150px;
    border-radius: 8px;
    background: var(--cream);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    text-align: center;
    cursor: pointer;
    padding: 10px;
    color: var(--espresso);
  }
  .slot-drop-area:hover {
    background: var(--sand);
  }
  .slot-drop-area.busy {
    cursor: wait;
    font-size: 12.5px;
    font-weight: 600;
  }
  .drop-plus {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: rgba(117, 60, 18, 0.12);
    color: #753c12;
    font-size: 20px;
    font-weight: 700;
    display: grid;
    place-content: center;
  }
  .slot-drop-area strong {
    font-size: 12.5px;
  }
  .slot-drop-area span {
    font-size: 11px;
    color: var(--muted, #7a6658);
  }

  .slot-preview-wrap {
    border-radius: 8px;
    overflow: hidden;
    background: #f5efe7;
    height: 165px;
  }
  .slot-img-btn {
    border: none;
    padding: 0;
    margin: 0;
    width: 100%;
    height: 100%;
    background: transparent;
    cursor: zoom-in;
    display: block;
  }
  .slot-img-btn img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .slot-caption-input {
    width: 100%;
    padding: 7px 9px;
    border: 1px solid var(--line);
    border-radius: 7px;
    font-family: inherit;
    font-size: 12px;
    color: var(--ink, #2b1d16);
    background: var(--surface-input);
  }
  .slot-caption-input:focus {
    outline: none;
    border-color: #bd965e;
  }

  .slot-actions {
    display: flex;
    gap: 6px;
  }
  .slot-btn {
    flex: 1;
    text-align: center;
    padding: 6px 8px;
    border-radius: 7px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid var(--line);
    background: var(--surface-card);
    color: var(--espresso, #3e2a20);
  }
  .slot-btn.replace:hover {
    background: var(--sand);
  }
  .slot-btn.remove {
    color: #9b2626;
    border-color: rgba(155, 38, 38, 0.3);
  }
  .slot-btn.remove:hover {
    background: #fdeceb;
  }

  /* Lightbox HD */
  .lightbox-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10000;
    background: rgba(24, 15, 10, 0.85);
    display: grid;
    place-items: center;
    padding: 18px;
  }
  .lightbox-card {
    max-width: 92vw;
    max-height: 90vh;
    background: #fffcf7;
    border-radius: 14px;
    padding: 12px;
    display: grid;
    gap: 10px;
  }
  .lightbox-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 13.5px;
    color: var(--espresso, #3e2a20);
  }
  .lightbox-close {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 1px solid rgba(62, 42, 32, 0.2);
    background: #fff;
    font-size: 18px;
    cursor: pointer;
  }
  .lightbox-img {
    max-width: 88vw;
    max-height: 78vh;
    object-fit: contain;
    border-radius: 8px;
    display: block;
  }

  @media (max-width: 640px) {
    .photo-slots-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
