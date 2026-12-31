<script lang="ts">
  import { RESPONSIBILITY_TERM_TEXT, type AnamnesisData } from '$lib/anamnesis';

  export interface ClientPhotoMeta {
    slotIndex: number;
    caption: string;
    updatedAt: string | null;
    url: string;
  }

  let {
    anamnesis,
    photos = [],
    clientName,
    clientPhone,
    birthDate = '',
    updatedAt = null
  }: {
    anamnesis: AnamnesisData | null;
    photos?: ClientPhotoMeta[];
    clientName: string;
    clientPhone: string;
    birthDate?: string;
    updatedAt?: string | null;
  } = $props();

  let expanded = $state(false);
  let lightboxPhoto = $state<ClientPhotoMeta | null>(null);

  function formatIsoDateBR(iso: string): string {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function formatUpdatedBR(iso: string | null): string {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }).format(new Date(iso));
    } catch {
      return '';
    }
  }

  function formatTriState(val: boolean | null): string {
    if (val === true) return 'Sim';
    if (val === false) return 'Não';
    return 'Não informado';
  }

  let hasBrows = $derived(
    Boolean(
      anamnesis &&
        (anamnesis.browsProcedures.length > 0 ||
          anamnesis.browLamination ||
          anamnesis.browLaminationTime ||
          anamnesis.browLaminationColor ||
          anamnesis.browMicro ||
          anamnesis.browMicroBlade ||
          anamnesis.browMicroColor ||
          anamnesis.browMicroStyle ||
          anamnesis.browsNotes)
    )
  );

  let hasLashes = $derived(
    Boolean(
      anamnesis &&
        (anamnesis.lashLifting ||
          anamnesis.lashLiftingTime ||
          anamnesis.lashLiftingMold ||
          anamnesis.lashLiftingColor ||
          anamnesis.lashExtension ||
          anamnesis.lashExtensionModel ||
          anamnesis.lashExtensionAdhesive ||
          anamnesis.lashExtensionMapping ||
          anamnesis.lashesNotes)
    )
  );

  let hasLips = $derived(
    Boolean(
      anamnesis &&
        (anamnesis.lipsHydragloss ||
          anamnesis.lipsMicro ||
          anamnesis.lipsMicroBlade ||
          anamnesis.lipsMicroColor ||
          anamnesis.lipsMicroPasses ||
          anamnesis.lipsNotes)
    )
  );
</script>

<section class="anamnesis-viewer-card" aria-label="Minha ficha de anamnese">
  <div class="viewer-header">
    <div>
      <span class="viewer-kicker">THAIS LEITE · BEAUTY CARE</span>
      <h3>📋 Minha Ficha de Atendimento (Anamnese)</h3>
      {#if anamnesis && updatedAt}
        <p class="viewer-sub">Atualizada pelo estúdio em {formatUpdatedBR(updatedAt)}</p>
      {:else}
        <p class="viewer-sub">Registro oficial do seu atendimento e histórico técnico</p>
      {/if}
    </div>
    <div class="viewer-header-right">
      <span class="readonly-badge">🔒 Somente visualização</span>
      {#if anamnesis}
        <button
          type="button"
          class="viewer-toggle-btn"
          aria-expanded={expanded}
          onclick={() => (expanded = !expanded)}
        >
          {expanded ? 'Ocultar ficha ▲' : 'Visualizar ficha ▼'}
        </button>
      {/if}
    </div>
  </div>

  {#if !anamnesis}
    <div class="viewer-empty">
      <p>Sua ficha de anamnese ainda não foi preenchida pelo estúdio.</p>
      <span>Ela será preenchida pela profissional durante o seu atendimento e ficará disponível aqui para consulta.</span>
    </div>
  {:else if expanded}
    <div class="viewer-body">
      <!-- CADASTRO & PROCEDIMENTO -->
      <div class="v-section">
        <div class="v-bar">CADASTRO & PROCEDIMENTO</div>
        <div class="v-content v-info-grid">
          <div><span>Nome</span><strong>{clientName}</strong></div>
          <div><span>Telefone</span><strong>{clientPhone}</strong></div>
          {#if birthDate}
            <div><span>Data de Nascimento</span><strong>{formatIsoDateBR(birthDate)}</strong></div>
          {/if}
          {#if anamnesis.cpf}
            <div><span>CPF</span><strong>{anamnesis.cpf}</strong></div>
          {/if}
          {#if anamnesis.address}
            <div class="v-span-2"><span>Endereço</span><strong>{anamnesis.address}</strong></div>
          {/if}
          {#if anamnesis.howFound}
            <div><span>Como nos conheceu</span><strong>{anamnesis.howFound}</strong></div>
          {/if}
          {#if anamnesis.procedureSummary}
            <div class="v-span-2"><span>Procedimento</span><strong>{anamnesis.procedureSummary}</strong></div>
          {/if}
        </div>
      </div>

      <!-- AVALIAÇÃO -->
      <div class="v-section">
        <div class="v-bar">AVALIAÇÃO</div>
        <div class="v-content">
          <ul class="v-eval-list">
            <li>
              <span>Já fez o procedimento antes?</span>
              <strong>{formatTriState(anamnesis.doneBefore)}</strong>
            </li>
            <li>
              <span>Possui alguma alergia?</span>
              <strong>
                {formatTriState(anamnesis.hasAllergy)}{#if anamnesis.hasAllergy && anamnesis.allergyDetails} — {anamnesis.allergyDetails}{/if}
              </strong>
            </li>
            <li>
              <span>É gestante?</span>
              <strong>{formatTriState(anamnesis.isPregnant)}</strong>
            </li>
            <li>
              <span>Faz algum tipo de tratamento (pele e/ou olhos)?</span>
              <strong>
                {formatTriState(anamnesis.inTreatment)}{#if anamnesis.inTreatment && anamnesis.treatmentDetails} — {anamnesis.treatmentDetails}{/if}
              </strong>
            </li>
          </ul>

          {#if anamnesis.conditions.length > 0}
            <div class="v-subblock">
              <span class="v-label">Informações adicionais:</span>
              <div class="v-tags">
                {#each anamnesis.conditions as cond}
                  <span class="v-tag">{cond}</span>
                {/each}
              </div>
            </div>
          {/if}

          {#if anamnesis.professionalNotes}
            <div class="v-note-box">
              <span class="v-label">Informações ao profissional:</span>
              <p>{anamnesis.professionalNotes}</p>
            </div>
          {/if}
        </div>
      </div>

      <!-- TERMO DE RESPONSABILIDADE -->
      <div class="v-section">
        <div class="v-bar">TERMO DE RESPONSABILIDADE</div>
        <div class="v-content">
          <p class="v-term">{RESPONSIBILITY_TERM_TEXT}</p>
          {#if anamnesis.signatureImage}
            <div class="v-signature-box">
              <img
                src={anamnesis.signatureImage}
                alt="Assinatura digital da cliente"
                class="v-signature-img"
              />
              <span class="v-signature-line">Assinatura digital registrada em atendimento</span>
            </div>
          {/if}
          <div class="v-consent-row">
            <span class="v-consent-pill {anamnesis.consentAccepted ? 'accepted' : ''}">
              {anamnesis.consentAccepted ? '✓ Termo autorizado' : 'Pendente de assinatura'}
            </span>
            {#if anamnesis.signatureName}
              <span>Assinatura: <strong>{anamnesis.signatureName}</strong></span>
            {/if}
            {#if anamnesis.consentDate}
              <span>Data: <strong>{formatIsoDateBR(anamnesis.consentDate)}</strong></span>
            {/if}
          </div>
        </div>
      </div>

      <!-- SOBRANCELHAS -->
      {#if hasBrows}
        <div class="v-section">
          <div class="v-bar">SOBRANCELHAS</div>
          <div class="v-content">
            {#if anamnesis.browsProcedures.length > 0}
              <div class="v-tags">
                {#each anamnesis.browsProcedures as proc}
                  <span class="v-tag">{proc}</span>
                {/each}
              </div>
            {/if}
            {#if anamnesis.browLamination || anamnesis.browLaminationTime || anamnesis.browLaminationColor}
              <div class="v-tech-item">
                <strong>Brow Lamination</strong>
                <span>
                  {#if anamnesis.browLaminationTime}Tempo: <b>{anamnesis.browLaminationTime}</b>{/if}
                  {#if anamnesis.browLaminationColor} · Cor: <b>{anamnesis.browLaminationColor}</b>{/if}
                </span>
              </div>
            {/if}
            {#if anamnesis.browMicro || anamnesis.browMicroBlade || anamnesis.browMicroColor || anamnesis.browMicroStyle}
              <div class="v-tech-item">
                <strong>Micropigmentação</strong>
                <span>
                  {#if anamnesis.browMicroBlade}Lâmina: <b>{anamnesis.browMicroBlade}</b>{/if}
                  {#if anamnesis.browMicroColor} · Cor: <b>{anamnesis.browMicroColor}</b>{/if}
                  {#if anamnesis.browMicroStyle} · Estilo: <b>{anamnesis.browMicroStyle}</b>{/if}
                </span>
              </div>
            {/if}
            {#if anamnesis.browsNotes}
              <div class="v-note-box">
                <span class="v-label">Observações:</span>
                <p>{anamnesis.browsNotes}</p>
              </div>
            {/if}
          </div>
        </div>
      {/if}

      <!-- CÍLIOS -->
      {#if hasLashes}
        <div class="v-section">
          <div class="v-bar">CÍLIOS</div>
          <div class="v-content">
            {#if anamnesis.lashLifting || anamnesis.lashLiftingTime || anamnesis.lashLiftingMold || anamnesis.lashLiftingColor}
              <div class="v-tech-item">
                <strong>Lash Lifting</strong>
                <span>
                  {#if anamnesis.lashLiftingTime}Tempo: <b>{anamnesis.lashLiftingTime}</b>{/if}
                  {#if anamnesis.lashLiftingMold} · Molde: <b>{anamnesis.lashLiftingMold}</b>{/if}
                  {#if anamnesis.lashLiftingColor} · Cor: <b>{anamnesis.lashLiftingColor}</b>{/if}
                </span>
              </div>
            {/if}
            {#if anamnesis.lashExtension || anamnesis.lashExtensionModel || anamnesis.lashExtensionAdhesive || anamnesis.lashExtensionMapping}
              <div class="v-tech-item">
                <strong>Extensão</strong>
                <span>
                  {#if anamnesis.lashExtensionModel}Modelo: <b>{anamnesis.lashExtensionModel}</b>{/if}
                  {#if anamnesis.lashExtensionAdhesive} · Adesivo: <b>{anamnesis.lashExtensionAdhesive}</b>{/if}
                  {#if anamnesis.lashExtensionMapping} · Mapping: <b>{anamnesis.lashExtensionMapping}</b>{/if}
                </span>
              </div>
            {/if}
            {#if anamnesis.lashesNotes}
              <div class="v-note-box">
                <span class="v-label">Observações:</span>
                <p>{anamnesis.lashesNotes}</p>
              </div>
            {/if}
          </div>
        </div>
      {/if}

      <!-- LÁBIOS -->
      {#if hasLips}
        <div class="v-section">
          <div class="v-bar">LÁBIOS</div>
          <div class="v-content">
            {#if anamnesis.lipsHydragloss}
              <div class="v-tags">
                <span class="v-tag">Hydragloss</span>
              </div>
            {/if}
            {#if anamnesis.lipsMicro || anamnesis.lipsMicroBlade || anamnesis.lipsMicroColor || anamnesis.lipsMicroPasses}
              <div class="v-tech-item">
                <strong>Micropigmentação Labial</strong>
                <span>
                  {#if anamnesis.lipsMicroBlade}Lâmina: <b>{anamnesis.lipsMicroBlade}</b>{/if}
                  {#if anamnesis.lipsMicroColor} · Cor: <b>{anamnesis.lipsMicroColor}</b>{/if}
                  {#if anamnesis.lipsMicroPasses} · Passadas: <b>{anamnesis.lipsMicroPasses}</b>{/if}
                </span>
              </div>
            {/if}
            {#if anamnesis.lipsNotes}
              <div class="v-note-box">
                <span class="v-label">Observações:</span>
                <p>{anamnesis.lipsNotes}</p>
              </div>
            {/if}
          </div>
        </div>
      {/if}

      <!-- RETORNOS & PROFISSIONAL -->
      {#if anamnesis.returnsNotes || anamnesis.professionalName || anamnesis.attendanceDate}
        <div class="v-section">
          <div class="v-bar">RETORNOS & ATENDIMENTO</div>
          <div class="v-content">
            {#if anamnesis.returnsNotes}
              <div class="v-note-box">
                <span class="v-label">Anotações de retorno:</span>
                <p>{anamnesis.returnsNotes}</p>
              </div>
            {/if}
            <div class="v-footer-meta">
              {#if anamnesis.professionalName}
                <span>Profissional: <strong>{anamnesis.professionalName}</strong></span>
              {/if}
              {#if anamnesis.attendanceDate}
                <span>Data: <strong>{formatIsoDateBR(anamnesis.attendanceDate)}</strong></span>
              {/if}
            </div>
          </div>
        </div>
      {/if}
      <!-- FOTOS DOS PROCEDIMENTOS (SOMENTE VISUALIZAÇÃO) -->
      {#if photos.length > 0}
        <div class="v-section">
          <div class="v-bar">FOTOS DOS PROCEDIMENTOS ({photos.length})</div>
          <div class="v-content">
            <div class="v-photos-grid">
              {#each photos as p (p.slotIndex)}
                <button
                  type="button"
                  class="v-photo-card"
                  onclick={() => (lightboxPhoto = p)}
                  title="Clique para ampliar em HD"
                >
                  <img src={p.url} alt={p.caption || `Foto ${p.slotIndex + 1}`} loading="lazy" />
                  {#if p.caption}
                    <span class="v-photo-cap">{p.caption}</span>
                  {/if}
                </button>
              {/each}
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/if}
</section>

{#if lightboxPhoto}
  <div
    class="v-lightbox-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) lightboxPhoto = null;
    }}
  >
    <div
      class="v-lightbox-card"
      role="dialog"
      aria-modal="true"
      aria-label="Visualizar foto em HD"
      tabindex="-1"
      onkeydown={(e) => {
        if (e.key === 'Escape') lightboxPhoto = null;
      }}
    >
      <div class="v-lightbox-head">
        <strong>{lightboxPhoto.caption || `Foto ${lightboxPhoto.slotIndex + 1}`}</strong>
        <button type="button" class="v-lightbox-close" onclick={() => (lightboxPhoto = null)}>×</button>
      </div>
      <img src={lightboxPhoto.url} alt={lightboxPhoto.caption || 'Foto do procedimento'} class="v-lightbox-img" />
    </div>
  </div>
{/if}

<style>
  .anamnesis-viewer-card {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 22px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
  }

  .viewer-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  .viewer-kicker {
    display: block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1.8px;
    color: var(--gold);
    margin-bottom: 4px;
  }
  .viewer-header h3 {
    margin: 0;
    font: 500 20px/1.2 "Playfair Display", Georgia, serif;
    color: var(--espresso, #3e2a20);
  }
  .viewer-sub {
    margin: 4px 0 0;
    font-size: 12.5px;
    color: var(--muted, #7a6658);
  }

  .viewer-header-right {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .readonly-badge {
    font-size: 11px;
    font-weight: 600;
    padding: 5px 10px;
    border-radius: 999px;
    background: var(--sand);
    color: var(--espresso);
    border: 1px solid var(--line);
  }
  .viewer-toggle-btn {
    border: 1px solid #753c12;
    background: #753c12;
    color: #fffaf4;
    border-radius: 999px;
    padding: 8px 16px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: opacity 0.15s;
  }
  .viewer-toggle-btn:hover {
    opacity: 0.9;
  }

  .viewer-empty {
    margin-top: 14px;
    padding: 16px;
    border-radius: 12px;
    background: var(--surface-soft);
    border: 1px dashed var(--line);
  }
  .viewer-empty p {
    margin: 0 0 4px;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--espresso, #3e2a20);
  }
  .viewer-empty span {
    font-size: 12.5px;
    color: var(--muted, #7a6658);
  }

  .viewer-body {
    margin-top: 18px;
    display: grid;
    gap: 14px;
  }

  .v-section {
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface-card);
    overflow: hidden;
  }
  .v-bar {
    background: #753c12;
    color: #fffaf4;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 1.5px;
    padding: 8px 14px;
  }
  .v-content {
    padding: 14px;
    display: grid;
    gap: 10px;
  }

  .v-info-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .v-info-grid > div {
    display: grid;
    gap: 2px;
  }
  .v-info-grid span,
  .v-label {
    font-size: 11px;
    color: var(--muted, #7a6658);
    text-transform: uppercase;
    letter-spacing: 0.6px;
    font-weight: 600;
  }
  .v-info-grid strong {
    font-size: 13.5px;
    color: var(--espresso, #3e2a20);
  }
  .v-span-2 {
    grid-column: span 2;
  }

  .v-eval-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 7px;
  }
  .v-eval-list li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 10px;
    border-radius: 8px;
    background: var(--surface-soft);
    font-size: 13px;
    color: var(--espresso, #3e2a20);
  }

  .v-subblock {
    display: grid;
    gap: 6px;
  }
  .v-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .v-tag {
    font-size: 12px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--sand);
    color: var(--espresso);
  }

  .v-tech-item {
    display: grid;
    gap: 3px;
    padding: 9px 11px;
    border-radius: 8px;
    background: var(--surface-soft);
    font-size: 13px;
    color: var(--espresso, #3e2a20);
  }
  .v-tech-item strong {
    color: var(--gold);
  }

  .v-note-box {
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--surface-soft);
    display: grid;
    gap: 4px;
  }
  .v-note-box p {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--espresso, #3e2a20);
    white-space: pre-wrap;
  }

  .v-term {
    margin: 0;
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--surface-soft);
    border-left: 3px solid var(--gold);
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--espresso, #3e2a20);
  }
  .v-consent-row,
  .v-footer-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    font-size: 12.5px;
    color: var(--espresso, #3e2a20);
  }
  .v-consent-pill {
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 600;
    background: #f3e6d6;
    color: #5c2e0e;
  }
  .v-consent-pill.accepted {
    background: #e6f4ea;
    color: #1f5c33;
  }
  .v-signature-box {
    border: 1px solid rgba(117, 60, 18, 0.2);
    border-radius: 10px;
    background: #fffdf9;
    padding: 12px 16px 10px;
    display: grid;
    justify-items: center;
    gap: 6px;
  }
  .v-signature-img {
    max-width: 100%;
    max-height: 115px;
    object-fit: contain;
    display: block;
  }
  .v-signature-line {
    width: 100%;
    max-width: 340px;
    text-align: center;
    padding-top: 6px;
    border-top: 1px solid rgba(117, 60, 18, 0.25);
    font-size: 11px;
    color: var(--muted, #7a6658);
  }
  .v-photos-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .v-photo-card {
    border: 1px solid rgba(117, 60, 18, 0.2);
    border-radius: 10px;
    overflow: hidden;
    background: #fffdf9;
    padding: 0;
    cursor: zoom-in;
    text-align: left;
    display: grid;
  }
  .v-photo-card img {
    width: 100%;
    height: 170px;
    object-fit: cover;
    display: block;
  }
  .v-photo-cap {
    padding: 7px 10px;
    font-size: 12px;
    color: var(--espresso, #3e2a20);
  }
  .v-lightbox-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10000;
    background: rgba(24, 15, 10, 0.85);
    display: grid;
    place-items: center;
    padding: 18px;
  }
  .v-lightbox-card {
    max-width: 92vw;
    max-height: 90vh;
    background: #fffcf7;
    border-radius: 14px;
    padding: 12px;
    display: grid;
    gap: 10px;
  }
  .v-lightbox-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 13.5px;
    color: var(--espresso, #3e2a20);
  }
  .v-lightbox-close {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 1px solid rgba(62, 42, 32, 0.2);
    background: #fff;
    font-size: 18px;
    cursor: pointer;
  }
  .v-lightbox-img {
    max-width: 88vw;
    max-height: 78vh;
    object-fit: contain;
    border-radius: 8px;
    display: block;
  }

  @media (max-width: 640px) {
    .v-info-grid {
      grid-template-columns: 1fr;
    }
    .v-span-2 {
      grid-column: span 1;
    }
    .v-eval-list li {
      flex-direction: column;
      gap: 3px;
    }
  }
</style>
