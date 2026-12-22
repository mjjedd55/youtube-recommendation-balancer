import type {
  DiscoveryResult,
  DistributionPlanResult,
  ExtensionState,
  ScoredCandidate,
} from '../core/types';
import type { HybridBlendReport } from '../engine/hybridBlender';

const HOST_ID = 'yt-rec-balancer-panel-host';

export interface PanelCallbacks {
  onFeedback: (candidate: ScoredCandidate, sentiment: 'positive' | 'negative') => void;
  onSaveVideo: (candidate: ScoredCandidate) => void;
  onRefresh: () => void;
  onOpenOptions: () => void;
}

export interface BalancedPanelRenderInput {
  state: ExtensionState;
  plan: DistributionPlanResult;
  discovery?: DiscoveryResult;
  hybridReport?: HybridBlendReport;
  surfaceSupported: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a compact, Swiss-inspired editorial utility panel inside an isolated Shadow DOM
 * for Custom Mode, Hybrid Mode, or when native DOM selectors are unsupported.
 */
export function renderBalancedPanel(
  doc: Document,
  input: BalancedPanelRenderInput,
  callbacks: PanelCallbacks
): void {
  let host = doc.getElementById(HOST_ID);
  if (!host) {
    host = doc.createElement('div');
    host.id = HOST_ID;
    doc.body.appendChild(host);
  }

  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  const { state, plan, discovery, hybridReport } = input;
  const isCollapsed = host.getAttribute('data-collapsed') === 'true';

  const modeLabel =
    state.mode === 'custom'
      ? 'MODE B — CUSTOM'
      : state.mode === 'hybrid'
        ? `MODE C — HYBRID (${state.hybridSplit.youtubePercent}% YT / ${state.hybridSplit.customPercent}% CUSTOM)`
        : 'MODE A — YOUTUBE';

  const cardsHtml =
    plan.ordered.length > 0
      ? plan.ordered
          .slice(0, 12)
          .map((item, idx) => {
            const c = item.candidate;
            const b = item.breakdown;
            const debugRow = state.debugMode
              ? `<div class="debug">LT:${b.longTermScore.toFixed(2)} TMP:${b.temporaryScore.toFixed(2)} REL:${b.relevanceScore.toFixed(2)} DIV:${b.diversityBonus.toFixed(2)} DISC:${b.discoveryBonus.toFixed(2)} REP:-${b.repetitionPenalty.toFixed(2)} EXP:-${b.recentExposurePenalty.toFixed(2)}</div>`
              : '';
            return `
              <article class="card" data-idx="${idx}">
                <div class="meta-row">
                  <span class="tag">${escapeHtml(b.bucket)}</span>
                  <span class="src">${escapeHtml(c.source.replace('_', ' '))}</span>
                  <span class="score">${b.finalScore.toFixed(2)}</span>
                </div>
                <a class="title" href="${escapeHtml(c.url)}" rel="noopener noreferrer">${escapeHtml(c.title)}</a>
                <div class="channel">${escapeHtml(c.channelName)}</div>
                ${debugRow}
                <div class="actions">
                  <button type="button" data-action="pos" data-idx="${idx}">+ More</button>
                  <button type="button" data-action="neg" data-idx="${idx}">- Less</button>
                  <button type="button" data-action="save" data-idx="${idx}">Save</button>
                </div>
              </article>
            `;
          })
          .join('')
      : `
        <div class="empty">
          <strong>No candidates available for ${escapeHtml(modeLabel)}.</strong>
          <p>${
            discovery?.statuses.map((s) => `${s.name}: ${s.reason ?? `${s.itemCount} items`}`).join(' | ') ||
            'Configure a YouTube Data API v3 key in the Dashboard or save videos to your local collection.'
          }</p>
          <button type="button" id="open-options-empty" class="primary">Open Dashboard</button>
        </div>
      `;

  const notices: string[] = [];
  if (hybridReport?.fallbackNotice) notices.push(hybridReport.fallbackNotice);
  for (const shift of plan.fallbackShifts) {
    notices.push(shift.reason);
  }
  if (discovery?.errors.length) {
    notices.push(...discovery.errors);
  }

  const noticeHtml =
    notices.length > 0
      ? `<div class="notice">${notices.map((n) => `<div>${escapeHtml(n)}</div>`).join('')}</div>`
      : '';

  shadow.innerHTML = `
    <style>
      :host {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 9999;
        font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #111111;
      }
      * { box-sizing: border-box; border-radius: 0; }
      .shell {
        width: ${isCollapsed ? '260px' : '360px'};
        max-height: 78vh;
        background: #FAFAF9;
        border: 1px solid #111111;
        display: flex;
        flex-direction: column;
        box-shadow: 4px 4px 0 rgba(17, 17, 17, 0.14);
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 12px;
        background: #111111;
        color: #FAFAF9;
        border-bottom: 1px solid #111111;
      }
      .brand {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .hdr-actions { display: flex; gap: 6px; }
      .hdr-actions button {
        background: transparent;
        color: #FAFAF9;
        border: 1px solid #525252;
        font-size: 11px;
        padding: 2px 7px;
        cursor: pointer;
      }
      .hdr-actions button:hover { border-color: #FAFAF9; }
      .subbar {
        padding: 6px 12px;
        font-size: 11px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        border-bottom: 1px solid #D6D3D1;
        background: #F5F5F4;
        display: flex;
        justify-content: space-between;
      }
      .notice {
        padding: 8px 12px;
        font-size: 11px;
        background: #FEF2F2;
        border-bottom: 1px solid #D9381E;
        color: #991B1B;
      }
      .list {
        overflow-y: auto;
        display: ${isCollapsed ? 'none' : 'block'};
      }
      .card {
        padding: 10px 12px;
        border-bottom: 1px solid #E7E5E4;
      }
      .meta-row {
        display: flex;
        gap: 6px;
        align-items: center;
        margin-bottom: 4px;
        font-size: 10px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        text-transform: uppercase;
      }
      .tag {
        background: #111111;
        color: #FAFAF9;
        padding: 1px 5px;
      }
      .src {
        border: 1px solid #A8A29E;
        padding: 0 4px;
        color: #44403C;
      }
      .score {
        margin-left: auto;
        color: #D9381E;
        font-weight: 700;
      }
      .title {
        display: block;
        color: #111111;
        text-decoration: none;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.3;
        margin-bottom: 2px;
      }
      .title:hover { text-decoration: underline; }
      .channel { font-size: 11px; color: #57534E; margin-bottom: 6px; }
      .debug {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10px;
        background: #111111;
        color: #E7E5E4;
        padding: 4px 6px;
        margin-bottom: 6px;
      }
      .actions { display: flex; gap: 6px; }
      .actions button, .primary {
        background: #FFFFFF;
        color: #111111;
        border: 1px solid #A8A29E;
        font-size: 11px;
        padding: 3px 8px;
        cursor: pointer;
      }
      .actions button:hover { border-color: #111111; background: #F5F5F4; }
      .primary { background: #111111; color: #FAFAF9; border-color: #111111; margin-top: 8px; }
      .empty { padding: 14px 12px; font-size: 12px; line-height: 1.45; }
    </style>
    <section class="shell" aria-label="YouTube Recommendation Balancer Panel">
      <header>
        <span class="brand">REC BALANCER</span>
        <div class="hdr-actions">
          <button type="button" id="btn-refresh">Refresh</button>
          <button type="button" id="btn-toggle">${isCollapsed ? 'Expand' : 'Hide'}</button>
        </div>
      </header>
      <div class="subbar">
        <span>${escapeHtml(modeLabel)}</span>
        <span>${plan.ordered.length} items</span>
      </div>
      ${noticeHtml}
      <div class="list">${cardsHtml}</div>
    </section>
  `;

  shadow.getElementById('btn-toggle')?.addEventListener('click', () => {
    const next = host!.getAttribute('data-collapsed') === 'true' ? 'false' : 'true';
    host!.setAttribute('data-collapsed', next);
    renderBalancedPanel(doc, input, callbacks);
  });

  shadow.getElementById('btn-refresh')?.addEventListener('click', () => callbacks.onRefresh());
  shadow.getElementById('open-options-empty')?.addEventListener('click', () =>
    callbacks.onOpenOptions()
  );

  shadow.querySelectorAll<HTMLButtonElement>('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-idx'));
      const action = btn.getAttribute('data-action');
      const item = plan.ordered[idx];
      if (!item) return;
      if (action === 'pos') callbacks.onFeedback(item, 'positive');
      else if (action === 'neg') callbacks.onFeedback(item, 'negative');
      else if (action === 'save') callbacks.onSaveVideo(item);
    });
  });
}

export function removeBalancedPanel(doc: Document): void {
  doc.getElementById(HOST_ID)?.remove();
}
