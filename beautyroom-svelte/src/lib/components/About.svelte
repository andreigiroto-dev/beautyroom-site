<script lang="ts">
  import { STUDIO_LOCATION } from "$lib/config";

  let copied = $state(false);

  async function copyAddress() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(STUDIO_LOCATION.fullAddress);
      copied = true;
      setTimeout(() => (copied = false), 2200);
    } catch {
      // Silencioso
    }
  }
</script>

<section class="section-wrap intro" id="sobre">
  <div class="eyebrow">
    <span></span> O ESPAÇO
  </div>
  <div class="intro-content">
    <h2>
      Um refúgio criado para cuidar da sua <em>autoestima</em> com carinho.
    </h2>
    <div class="intro-description">
      <p>
        No Beauty Room, cada detalhe foi pensado para proporcionar uma
        experiência de calma, conforto e beleza. O atendimento é privativo, com
        hora marcada e foco total no que combina harmoniosamente com a sua
        identidade.
      </p>
      <a href="#servicos" class="text-link">
        Conheça os procedimentos <span>↓</span>
      </a>
    </div>
  </div>

  <!-- Localização do Estúdio + Google Maps & Uber -->
  <div class="location-card">
    <div class="location-info">
      <h3 class="loc-heading">
        <span class="loc-pin" aria-hidden="true">📍</span>
        <span>Onde <em>Estamos</em></span>
      </h3>
      <address class="loc-address">
        <strong>{STUDIO_LOCATION.street}</strong>
        <span>
          {STUDIO_LOCATION.neighborhood} · {STUDIO_LOCATION.cityState}
        </span>
        <span class="loc-cep">CEP {STUDIO_LOCATION.cep}</span>
      </address>

      <div class="loc-actions">
        <a
          href={STUDIO_LOCATION.googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="loc-btn loc-btn-maps"
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          Abrir no Google Maps
        </a>

        <a
          href={STUDIO_LOCATION.uberUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="loc-btn loc-btn-uber"
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
            <circle cx="7.5" cy="17.5" r="1.5" />
            <circle cx="16.5" cy="17.5" r="1.5" />
          </svg>
          Ir de Uber
        </a>

        <button
          type="button"
          class="loc-btn loc-btn-copy"
          onclick={copyAddress}
        >
          {copied ? "✓ Endereço copiado" : "Copiar endereço"}
        </button>
      </div>
    </div>

    <div class="location-map">
      <iframe
        title="Localização do Beauty Room no Google Maps"
        src={STUDIO_LOCATION.googleMapsEmbedUrl}
        loading="lazy"
        referrerpolicy="no-referrer-when-downgrade"
        allowfullscreen
      ></iframe>
    </div>
  </div>
</section>

<style>
  .intro {
    background: var(--ivory);
  }
  .intro-content {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 9%;
    align-items: end;
    margin-top: 25px;
  }
  .intro h2 {
    font:
      500 clamp(32px, 3.8vw, 52px) / 1.15 "Playfair Display",
      serif;
    letter-spacing: -1px;
    color: var(--espresso);
    margin: 0;
  }
  .intro-description p {
    color: var(--muted);
    font-size: 12.5px;
    line-height: 2;
    margin-bottom: 22px;
  }

  .location-card {
    margin-top: 56px;
    display: grid;
    grid-template-columns: 0.95fr 1.25fr;
    gap: clamp(20px, 4vw, 44px);
    align-items: stretch;
    background: var(--cream);
    border: 1px solid rgba(189, 150, 94, 0.35);
    border-radius: 20px;
    padding: clamp(20px, 3vw, 32px);
    box-shadow: 0 12px 32px rgba(62, 42, 32, 0.06);
  }

  .location-info {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
  }

  .loc-heading {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font:
      500 clamp(24px, 2.6vw, 32px) / 1.15 "Playfair Display",
      serif;
    color: var(--espresso);
    margin: 0 0 4px;
  }
  .loc-heading em {
    color: var(--brown);
    font-weight: 400;
  }
  .loc-pin {
    font-size: clamp(22px, 2.4vw, 28px);
    line-height: 1;
  }

  .loc-address {
    font-style: normal;
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--ink);
    font-size: 13.5px;
    line-height: 1.5;
    padding: 12px 14px;
    background: var(--ivory);
    border-left: 3px solid var(--gold);
    border-radius: 10px;
  }
  .loc-address strong {
    font-size: 14.5px;
    color: var(--espresso);
  }
  .loc-cep {
    font-size: 12px;
    color: var(--muted);
  }

  .loc-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 6px;
  }

  .loc-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 11px 16px;
    border-radius: 10px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.4px;
    cursor: pointer;
    transition: all 0.2s ease;
    text-decoration: none;
    border: 1px solid transparent;
    font-family: inherit;
  }
  .loc-btn:hover {
    transform: translateY(-2px);
  }

  .loc-btn-maps {
    background: var(--btn-dark-bg);
    color: var(--btn-dark-text);
  }
  .loc-btn-maps:hover {
    background: var(--btn-dark-hover);
  }

  .loc-btn-uber {
    background: #141414;
    color: #ffffff;
    border-color: rgba(216, 189, 145, 0.25);
  }
  .loc-btn-uber:hover {
    background: #2c2c2c;
  }

  .loc-btn-copy {
    background: var(--ivory);
    color: var(--espresso);
    border-color: var(--line);
  }
  .loc-btn-copy:hover {
    border-color: var(--gold);
    background: var(--sand);
  }

  .location-map {
    min-height: 270px;
    border-radius: 14px;
    overflow: hidden;
    border: 1px solid rgba(189, 150, 94, 0.4);
    background: var(--sand);
  }
  .location-map iframe {
    width: 100%;
    height: 100%;
    min-height: 270px;
    border: 0;
    display: block;
    transition: filter 0.3s ease;
  }
  :global([data-theme="dark"]) .location-map iframe {
    filter: invert(92%) hue-rotate(180deg) brightness(92%) contrast(92%) sepia(14%);
  }

  @media (max-width: 860px) {
    .intro-content,
    .location-card {
      grid-template-columns: 1fr;
      gap: 24px;
    }
    .location-card {
      margin-top: 38px;
    }
    .location-map,
    .location-map iframe {
      min-height: 240px;
    }
  }

  @media (max-width: 640px) {
    .loc-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      width: 100%;
    }
    .loc-btn {
      width: 100%;
      padding: 12px 10px;
      text-align: center;
      white-space: nowrap;
    }
    .loc-btn-copy {
      grid-column: 1 / -1;
    }
  }

  @media (max-width: 360px) {
    .loc-actions {
      grid-template-columns: 1fr;
    }
  }
</style>
