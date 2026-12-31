<script lang="ts">
  import {
    ANAMNESIS_CONDITIONS,
    BROW_PROCEDURE_OPTIONS,
    RESPONSIBILITY_TERM_TEXT,
    type AnamnesisData
  } from '$lib/anamnesis';
  import SignaturePad from '$lib/components/SignaturePad.svelte';
  import AnamnesisPhotoGrid from '$lib/components/AnamnesisPhotoGrid.svelte';

  let {
    value = $bindable(),
    clientName = '',
    recordId = null,
    expanded = $bindable(false)
  }: {
    value: AnamnesisData;
    clientName?: string;
    recordId?: string | null;
    expanded?: boolean;
  } = $props();

  let activePage = $state<'page1' | 'page2' | 'photos'>('page1');
  let photoCount = $state(0);

  function formatCpfMask(raw: string): string {
    const d = raw.replace(/\D/g, '').slice(0, 11);
    if (d.length > 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    if (d.length > 6) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    if (d.length > 3) return `${d.slice(0, 3)}.${d.slice(3)}`;
    return d;
  }

  function toggleCondition(cond: string) {
    if (value.conditions.includes(cond)) {
      value.conditions = value.conditions.filter((c) => c !== cond);
    } else {
      value.conditions = [...value.conditions, cond];
    }
  }

  function toggleBrowProc(proc: string) {
    if (value.browsProcedures.includes(proc)) {
      value.browsProcedures = value.browsProcedures.filter((p) => p !== proc);
    } else {
      value.browsProcedures = [...value.browsProcedures, proc];
    }
  }

  function handleDigitalSigned() {
    value.consentAccepted = true;
    if (!value.consentDate) {
      const now = new Date();
      value.consentDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
    if (!value.signatureName && clientName) {
      value.signatureName = clientName;
    }
  }

  function setTriState(
    field: 'doneBefore' | 'hasAllergy' | 'isPregnant' | 'inTreatment',
    next: boolean
  ) {
    value[field] = value[field] === next ? null : next;
    if (field === 'hasAllergy' && value.hasAllergy === false) {
      value.allergyDetails = '';
    }
    if (field === 'inTreatment' && value.inTreatment === false) {
      value.treatmentDetails = '';
    }
  }
</script>

<div class="anamnesis-wrap">
  <button
    type="button"
    class="anamnesis-toggle"
    aria-expanded={expanded}
    onclick={() => (expanded = !expanded)}
  >
    <div class="anamnesis-toggle-left">
      <span class="anamnesis-badge-icon">📋</span>
      <div>
        <strong>Ficha de Atendimento & Anamnese</strong>
        <span>THAIS LEITE · Beauty Care — Avaliação, Termo, Sobrancelhas, Cílios, Lábios, Retornos e Fotos HD</span>
      </div>
    </div>
    <span class="anamnesis-toggle-action">
      {expanded ? 'Recolher ficha ▲' : 'Abrir / Preencher ficha ▼'}
    </span>
  </button>

  {#if expanded}
    <div class="anamnesis-sheet">
      <div class="sheet-top-bar">
        <div>
          <span class="sheet-title">Ficha de atendimento</span>
          <span class="sheet-brand">THAIS LEITE · Beauty Care</span>
        </div>
        <div class="sheet-page-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activePage === 'page1'}
            class:active={activePage === 'page1'}
            onclick={() => (activePage = 'page1')}
          >
            1. Avaliação & Termo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePage === 'page2'}
            class:active={activePage === 'page2'}
            onclick={() => (activePage = 'page2')}
          >
            2. Procedimentos & Retornos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePage === 'photos'}
            class:active={activePage === 'photos'}
            onclick={() => (activePage = 'photos')}
          >
            3. Fotos ({photoCount}/10)
          </button>
        </div>
      </div>

      {#if activePage === 'page1'}
        <!-- CADASTRO COMPLEMENTAR -->
        <div class="sheet-section">
          <div class="section-bar">CADASTRO COMPLEMENTAR</div>
          <div class="section-body">
            <div class="an-grid-3">
              <div class="an-field">
                <label for="an-cpf">CPF</label>
                <input
                  id="an-cpf"
                  type="text"
                  value={value.cpf}
                  oninput={(e) => (value.cpf = formatCpfMask(e.currentTarget.value))}
                  placeholder="000.000.000-00"
                />
              </div>
              <div class="an-field an-span-2">
                <label for="an-address">Endereço</label>
                <input
                  id="an-address"
                  type="text"
                  bind:value={value.address}
                  maxlength={180}
                  placeholder="Rua, número, bairro, cidade"
                />
              </div>
            </div>

            <div class="an-grid-2">
              <div class="an-field">
                <label for="an-how">Como nos conheceu?</label>
                <input
                  id="an-how"
                  type="text"
                  bind:value={value.howFound}
                  maxlength={120}
                  placeholder="Ex.: Instagram, indicação, Google..."
                />
              </div>
              <div class="an-field">
                <label for="an-proc">Procedimento</label>
                <input
                  id="an-proc"
                  type="text"
                  bind:value={value.procedureSummary}
                  maxlength={200}
                  placeholder="Ex.: Extensão de Cílios, Design + Henna, Lash Lifting..."
                />
              </div>
            </div>
          </div>
        </div>

        <!-- AVALIAÇÃO -->
        <div class="sheet-section">
          <div class="section-bar">AVALIAÇÃO</div>
          <div class="section-body">
            <div class="eval-list">
              <div class="eval-row">
                <span class="eval-question">• Já fez o procedimento antes?</span>
                <div class="yn-group">
                  <button
                    type="button"
                    class="yn-btn {value.doneBefore === true ? 'selected-yes' : ''}"
                    onclick={() => setTriState('doneBefore', true)}
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    class="yn-btn {value.doneBefore === false ? 'selected-no' : ''}"
                    onclick={() => setTriState('doneBefore', false)}
                  >
                    Não
                  </button>
                </div>
              </div>

              <div class="eval-row eval-row-expand">
                <div class="eval-row-main">
                  <span class="eval-question">• Possui alguma alergia?</span>
                  <div class="yn-group">
                    <button
                      type="button"
                      class="yn-btn {value.hasAllergy === true ? 'selected-yes' : ''}"
                      onclick={() => setTriState('hasAllergy', true)}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      class="yn-btn {value.hasAllergy === false ? 'selected-no' : ''}"
                      onclick={() => setTriState('hasAllergy', false)}
                    >
                      Não
                    </button>
                  </div>
                </div>
                {#if value.hasAllergy === true}
                  <input
                    type="text"
                    class="qual-input"
                    bind:value={value.allergyDetails}
                    maxlength={160}
                    placeholder="Qual alergia?"
                  />
                {/if}
              </div>

              <div class="eval-row">
                <span class="eval-question">• É gestante?</span>
                <div class="yn-group">
                  <button
                    type="button"
                    class="yn-btn {value.isPregnant === true ? 'selected-yes' : ''}"
                    onclick={() => setTriState('isPregnant', true)}
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    class="yn-btn {value.isPregnant === false ? 'selected-no' : ''}"
                    onclick={() => setTriState('isPregnant', false)}
                  >
                    Não
                  </button>
                </div>
              </div>

              <div class="eval-row eval-row-expand">
                <div class="eval-row-main">
                  <span class="eval-question">• Faz algum tipo de tratamento? <small>(Pele e/ou olhos)</small></span>
                  <div class="yn-group">
                    <button
                      type="button"
                      class="yn-btn {value.inTreatment === true ? 'selected-yes' : ''}"
                      onclick={() => setTriState('inTreatment', true)}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      class="yn-btn {value.inTreatment === false ? 'selected-no' : ''}"
                      onclick={() => setTriState('inTreatment', false)}
                    >
                      Não
                    </button>
                  </div>
                </div>
                {#if value.inTreatment === true}
                  <input
                    type="text"
                    class="qual-input"
                    bind:value={value.treatmentDetails}
                    maxlength={160}
                    placeholder="Qual tratamento?"
                  />
                {/if}
              </div>
            </div>

            <div class="an-subblock">
              <span class="an-sublabel">• Informações adicionais:</span>
              <div class="chip-check-grid">
                {#each ANAMNESIS_CONDITIONS as cond}
                  {@const checked = value.conditions.includes(cond)}
                  <label class="chip-check {checked ? 'checked' : ''}">
                    <input
                      type="checkbox"
                      {checked}
                      onchange={() => toggleCondition(cond)}
                    />
                    <span>{cond}</span>
                  </label>
                {/each}
              </div>
            </div>

            <div class="an-field">
              <label for="an-prof-notes">• Alguma informação que julgue ser necessário falar ao profissional?</label>
              <textarea
                id="an-prof-notes"
                rows={2}
                bind:value={value.professionalNotes}
                maxlength={800}
                placeholder="Informações relevantes relatadas pela cliente..."
              ></textarea>
            </div>
          </div>
        </div>

        <!-- TERMO DE RESPONSABILIDADE -->
        <div class="sheet-section">
          <div class="section-bar">TERMO DE RESPONSABILIDADE</div>
          <div class="section-body">
            <p class="term-text">{RESPONSIBILITY_TERM_TEXT}</p>

            <label class="consent-check {value.consentAccepted ? 'checked' : ''}">
              <input type="checkbox" bind:checked={value.consentAccepted} />
              <span>Cliente declarou ciência e autorizou o termo de responsabilidade</span>
            </label>

            <div class="an-grid-2">
              <div class="an-field">
                <label for="an-sign">Nome completo (assinatura)</label>
                <input
                  id="an-sign"
                  type="text"
                  bind:value={value.signatureName}
                  maxlength={100}
                  placeholder={clientName || 'Nome da cliente'}
                />
              </div>
              <div class="an-field">
                <label for="an-sign-date">Data da assinatura</label>
                <input id="an-sign-date" type="date" bind:value={value.consentDate} />
              </div>
            </div>

            <SignaturePad
              bind:value={value.signatureImage}
              {clientName}
              onSigned={handleDigitalSigned}
            />
          </div>
        </div>

        <div class="page-nav-hint">
          <button type="button" class="btn-next-page" onclick={() => (activePage = 'page2')}>
            Ir para Página 2: Sobrancelhas, Cílios, Lábios e Retornos →
          </button>
        </div>
      {:else if activePage === 'page2'}
        <!-- SOBRANCELHAS -->
        <div class="sheet-section">
          <div class="section-bar">SOBRANCELHAS</div>
          <div class="section-body">
            <div class="chip-check-grid">
              {#each BROW_PROCEDURE_OPTIONS as proc}
                {@const checked = value.browsProcedures.includes(proc)}
                <label class="chip-check {checked ? 'checked' : ''}">
                  <input
                    type="checkbox"
                    {checked}
                    onchange={() => toggleBrowProc(proc)}
                  />
                  <span>{proc}</span>
                </label>
              {/each}
            </div>

            <div class="tech-row">
              <label class="tech-check">
                <input type="checkbox" bind:checked={value.browLamination} />
                <strong>Brow Lamination</strong>
              </label>
              <div class="an-grid-2">
                <div class="an-field">
                  <label for="an-bl-time">Tempo</label>
                  <input id="an-bl-time" type="text" bind:value={value.browLaminationTime} maxlength={60} placeholder="Ex.: 8 min" />
                </div>
                <div class="an-field">
                  <label for="an-bl-color">Cor</label>
                  <input id="an-bl-color" type="text" bind:value={value.browLaminationColor} maxlength={60} placeholder="Ex.: Castanho médio" />
                </div>
              </div>
            </div>

            <div class="tech-row">
              <label class="tech-check">
                <input type="checkbox" bind:checked={value.browMicro} />
                <strong>Micropigmentação</strong>
              </label>
              <div class="an-grid-3">
                <div class="an-field">
                  <label for="an-bm-blade">Lâmina</label>
                  <input id="an-bm-blade" type="text" bind:value={value.browMicroBlade} maxlength={60} placeholder="Ex.: 14U" />
                </div>
                <div class="an-field">
                  <label for="an-bm-color">Cor</label>
                  <input id="an-bm-color" type="text" bind:value={value.browMicroColor} maxlength={60} placeholder="Ex.: Castanho escuro" />
                </div>
                <div class="an-field">
                  <label for="an-bm-style">Estilo</label>
                  <input id="an-bm-style" type="text" bind:value={value.browMicroStyle} maxlength={80} placeholder="Ex.: Fio a fio / Shadow" />
                </div>
              </div>
            </div>

            <div class="an-field">
              <label for="an-brows-notes">Observações (Sobrancelhas)</label>
              <textarea id="an-brows-notes" rows={2} bind:value={value.browsNotes} maxlength={800} placeholder="Observações técnicas de sobrancelhas..."></textarea>
            </div>
          </div>
        </div>

        <!-- CÍLIOS -->
        <div class="sheet-section">
          <div class="section-bar">CÍLIOS</div>
          <div class="section-body">
            <div class="tech-row">
              <label class="tech-check">
                <input type="checkbox" bind:checked={value.lashLifting} />
                <strong>Lash Lifting</strong>
              </label>
              <div class="an-grid-3">
                <div class="an-field">
                  <label for="an-ll-time">Tempo</label>
                  <input id="an-ll-time" type="text" bind:value={value.lashLiftingTime} maxlength={60} placeholder="Ex.: 10 min" />
                </div>
                <div class="an-field">
                  <label for="an-ll-mold">Molde</label>
                  <input id="an-ll-mold" type="text" bind:value={value.lashLiftingMold} maxlength={60} placeholder="Ex.: M / L" />
                </div>
                <div class="an-field">
                  <label for="an-ll-color">Cor</label>
                  <input id="an-ll-color" type="text" bind:value={value.lashLiftingColor} maxlength={60} placeholder="Ex.: Preto" />
                </div>
              </div>
            </div>

            <div class="tech-row">
              <label class="tech-check">
                <input type="checkbox" bind:checked={value.lashExtension} />
                <strong>Extensão</strong>
              </label>
              <div class="an-grid-3">
                <div class="an-field">
                  <label for="an-le-model">Modelo</label>
                  <input id="an-le-model" type="text" bind:value={value.lashExtensionModel} maxlength={80} placeholder="Ex.: Volume Brasileiro" />
                </div>
                <div class="an-field">
                  <label for="an-le-adh">Adesivo</label>
                  <input id="an-le-adh" type="text" bind:value={value.lashExtensionAdhesive} maxlength={80} placeholder="Ex.: Elite HS-10" />
                </div>
                <div class="an-field">
                  <label for="an-le-map">Mapping</label>
                  <input id="an-le-map" type="text" bind:value={value.lashExtensionMapping} maxlength={100} placeholder="Ex.: 9-10-11-12-11 (Gatinho)" />
                </div>
              </div>
            </div>

            <div class="an-field">
              <label for="an-lashes-notes">Observações (Cílios)</label>
              <textarea id="an-lashes-notes" rows={2} bind:value={value.lashesNotes} maxlength={800} placeholder="Observações técnicas de cílios..."></textarea>
            </div>
          </div>
        </div>

        <!-- LÁBIOS -->
        <div class="sheet-section">
          <div class="section-bar">LÁBIOS</div>
          <div class="section-body">
            <div class="chip-check-grid">
              <label class="chip-check {value.lipsHydragloss ? 'checked' : ''}">
                <input type="checkbox" bind:checked={value.lipsHydragloss} />
                <span>Hydragloss</span>
              </label>
            </div>

            <div class="tech-row">
              <label class="tech-check">
                <input type="checkbox" bind:checked={value.lipsMicro} />
                <strong>Micropigmentação Labial</strong>
              </label>
              <div class="an-grid-3">
                <div class="an-field">
                  <label for="an-lm-blade">Lâmina</label>
                  <input id="an-lm-blade" type="text" bind:value={value.lipsMicroBlade} maxlength={60} placeholder="Ex.: 1RL / 3RL" />
                </div>
                <div class="an-field">
                  <label for="an-lm-color">Cor</label>
                  <input id="an-lm-color" type="text" bind:value={value.lipsMicroColor} maxlength={60} placeholder="Ex.: Terracota / Rose" />
                </div>
                <div class="an-field">
                  <label for="an-lm-pass">Passadas</label>
                  <input id="an-lm-pass" type="text" bind:value={value.lipsMicroPasses} maxlength={60} placeholder="Ex.: 3 passadas" />
                </div>
              </div>
            </div>

            <div class="an-field">
              <label for="an-lips-notes">Observações (Lábios)</label>
              <textarea id="an-lips-notes" rows={2} bind:value={value.lipsNotes} maxlength={800} placeholder="Observações técnicas de lábios..."></textarea>
            </div>
          </div>
        </div>

        <!-- RETORNOS & PROFISSIONAL -->
        <div class="sheet-section">
          <div class="section-bar">RETORNOS</div>
          <div class="section-body">
            <div class="an-field">
              <label for="an-returns">Histórico e anotações de retornos</label>
              <textarea
                id="an-returns"
                rows={4}
                bind:value={value.returnsNotes}
                maxlength={2000}
                placeholder="Registre datas de retorno, retoques, evolução da cicatrização ou ajustes..."
              ></textarea>
            </div>

            <div class="an-grid-2">
              <div class="an-field">
                <label for="an-prof">Profissional</label>
                <input
                  id="an-prof"
                  type="text"
                  bind:value={value.professionalName}
                  maxlength={80}
                  placeholder="Thais Leite"
                />
              </div>
              <div class="an-field">
                <label for="an-att-date">Data do atendimento</label>
                <input id="an-att-date" type="date" bind:value={value.attendanceDate} />
              </div>
            </div>
          </div>
        </div>

        <div class="page-nav-hint">
          <button type="button" class="btn-next-page" onclick={() => (activePage = 'page1')}>
            ← Voltar para Página 1
          </button>
          <button type="button" class="btn-next-page" onclick={() => (activePage = 'photos')}>
            Ir para 3. Fotos dos Procedimentos ({photoCount}/10) →
          </button>
        </div>
      {:else}
        <AnamnesisPhotoGrid {recordId} onCountChange={(c) => (photoCount = c)} />

        <div class="page-nav-hint">
          <button type="button" class="btn-next-page" onclick={() => (activePage = 'page2')}>
            ← Voltar para 2. Procedimentos & Retornos
          </button>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .anamnesis-wrap {
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface-card);
    overflow: hidden;
  }

  .anamnesis-toggle {
    width: 100%;
    border: none;
    background: var(--surface-soft);
    padding: 15px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    cursor: pointer;
    text-align: left;
    transition: background 0.15s;
  }
  .anamnesis-toggle:hover {
    background: var(--sand);
  }
  .anamnesis-toggle-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .anamnesis-badge-icon {
    font-size: 22px;
    line-height: 1;
  }
  .anamnesis-toggle-left strong {
    display: block;
    font-size: 14.5px;
    color: var(--espresso);
  }
  .anamnesis-toggle-left span {
    display: block;
    font-size: 12px;
    color: var(--muted, #7a6658);
    margin-top: 2px;
  }
  .anamnesis-toggle-action {
    font-size: 12px;
    font-weight: 600;
    color: var(--gold);
    white-space: nowrap;
  }

  .anamnesis-sheet {
    padding: 18px;
    border-top: 1px solid rgba(117, 60, 18, 0.18);
    display: grid;
    gap: 16px;
  }

  .sheet-top-bar {
    background: #753c12;
    color: #fffaf4;
    border-radius: 10px;
    padding: 14px 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .sheet-title {
    display: block;
    font: 500 20px/1.15 "Playfair Display", Georgia, serif;
    font-style: italic;
  }
  .sheet-brand {
    display: block;
    font-size: 10px;
    letter-spacing: 1.8px;
    text-transform: uppercase;
    opacity: 0.88;
    margin-top: 2px;
  }
  .sheet-page-tabs {
    display: inline-flex;
    gap: 6px;
    background: rgba(255, 250, 244, 0.14);
    padding: 4px;
    border-radius: 8px;
  }
  .sheet-page-tabs button {
    border: none;
    border-radius: 6px;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 600;
    background: transparent;
    color: rgba(255, 250, 244, 0.88);
    cursor: pointer;
    transition: background 0.15s, color 0.15s;
  }
  .sheet-page-tabs button.active {
    background: #fffaf4;
    color: #5c2e0e;
  }

  .sheet-section {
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
  .section-body {
    padding: 14px;
    display: grid;
    gap: 12px;
  }

  .an-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .an-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .an-span-2 {
    grid-column: span 2;
  }

  .an-field {
    display: grid;
    gap: 5px;
  }
  .an-field label,
  .an-sublabel {
    font-size: 12px;
    font-weight: 600;
    color: var(--espresso, #3e2a20);
  }
  .an-field input,
  .an-field textarea,
  .qual-input {
    width: 100%;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface-input);
    font-family: inherit;
    font-size: 13px;
    color: var(--ink, #2b1d16);
  }
  .an-field input:focus,
  .an-field textarea:focus,
  .qual-input:focus {
    outline: none;
    border-color: #bd965e;
    box-shadow: 0 0 0 3px rgba(189, 150, 94, 0.16);
  }

  .eval-list {
    display: grid;
    gap: 8px;
  }
  .eval-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--surface-soft);
  }
  .eval-row-expand {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .eval-row-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .eval-question {
    font-size: 13px;
    color: var(--espresso, #3e2a20);
  }
  .eval-question small {
    color: var(--muted, #7a6658);
  }

  .yn-group {
    display: inline-flex;
    gap: 6px;
    flex-shrink: 0;
  }
  .yn-btn {
    border: 1px solid var(--line);
    background: var(--surface-card);
    color: var(--espresso, #3e2a20);
    border-radius: 7px;
    padding: 5px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s;
  }
  .yn-btn.selected-yes {
    background: #753c12;
    border-color: #753c12;
    color: #fff;
  }
  .yn-btn.selected-no {
    background: #4e3b31;
    border-color: #4e3b31;
    color: #fff;
  }

  .an-subblock {
    display: grid;
    gap: 8px;
  }
  .chip-check-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip-check {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 12px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--surface-card);
    font-size: 12.5px;
    color: var(--espresso, #3e2a20);
    cursor: pointer;
    user-select: none;
  }
  .chip-check.checked {
    background: var(--sand);
    border-color: var(--gold);
    color: var(--espresso);
    font-weight: 600;
  }
  .chip-check input {
    width: auto;
    margin: 0;
    accent-color: #753c12;
  }

  .term-text {
    margin: 0;
    padding: 12px 14px;
    border-radius: 8px;
    background: var(--surface-soft);
    border-left: 3px solid var(--gold);
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--espresso, #3e2a20);
  }
  .consent-check {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--surface-card);
    font-size: 13px;
    font-weight: 600;
    color: var(--espresso, #3e2a20);
    cursor: pointer;
  }
  .consent-check.checked {
    background: rgba(47, 125, 71, 0.16);
    border-color: #2f7d47;
    color: var(--espresso);
  }
  .consent-check input {
    width: auto;
    margin: 0;
    accent-color: #2f7d47;
  }

  .tech-row {
    padding: 11px 12px;
    border-radius: 8px;
    background: var(--surface-soft);
    display: grid;
    gap: 10px;
  }
  .tech-check {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: var(--espresso);
    cursor: pointer;
  }
  .tech-check input {
    width: auto;
    margin: 0;
    accent-color: #753c12;
  }

  .page-nav-hint {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .btn-next-page {
    border: 1px solid var(--line);
    background: var(--surface-card);
    color: var(--espresso);
    border-radius: 8px;
    padding: 8px 14px;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-next-page:hover {
    background: var(--sand);
  }

  @media (max-width: 720px) {
    .an-grid-2,
    .an-grid-3 {
      grid-template-columns: 1fr;
    }
    .an-span-2 {
      grid-column: span 1;
    }
    .anamnesis-toggle {
      flex-direction: column;
      align-items: flex-start;
    }
    .eval-row,
    .eval-row-main {
      flex-direction: column;
      align-items: flex-start;
    }
  }
</style>
