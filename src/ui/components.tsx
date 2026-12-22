import type { BalancerMode, DistributionConfig } from '../core/types';

export function DistributionBar({ distribution }: { distribution: DistributionConfig }) {
  return (
    <div>
      <div className="dist-bar" role="img" aria-label="Recommendation distribution chart">
        {distribution.currentTopic > 0 && (
          <div
            className="dist-seg-current"
            style={{ width: `${distribution.currentTopic}%` }}
            title={`Current Topic: ${distribution.currentTopic}%`}
          />
        )}
        {distribution.longTerm > 0 && (
          <div
            className="dist-seg-longterm"
            style={{ width: `${distribution.longTerm}%` }}
            title={`Long-Term Interests: ${distribution.longTerm}%`}
          />
        )}
        {distribution.related > 0 && (
          <div
            className="dist-seg-related"
            style={{ width: `${distribution.related}%` }}
            title={`Related Interests: ${distribution.related}%`}
          />
        )}
        {distribution.discovery > 0 && (
          <div
            className="dist-seg-discovery"
            style={{ width: `${distribution.discovery}%` }}
            title={`New Discoveries: ${distribution.discovery}%`}
          />
        )}
      </div>
      <div className="dist-legend">
        <div className="legend-item">
          <span>
            <span className="legend-swatch dist-seg-current" />
            Current Topic
          </span>
          <span className="mono">{distribution.currentTopic}%</span>
        </div>
        <div className="legend-item">
          <span>
            <span className="legend-swatch dist-seg-longterm" />
            Long-Term
          </span>
          <span className="mono">{distribution.longTerm}%</span>
        </div>
        <div className="legend-item">
          <span>
            <span className="legend-swatch dist-seg-related" />
            Related
          </span>
          <span className="mono">{distribution.related}%</span>
        </div>
        <div className="legend-item">
          <span>
            <span className="legend-swatch dist-seg-discovery" />
            Discovery
          </span>
          <span className="mono">{distribution.discovery}%</span>
        </div>
      </div>
    </div>
  );
}

export function ModeSelector({
  mode,
  onChange,
}: {
  mode: BalancerMode;
  onChange: (mode: BalancerMode) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label="Recommendation mode">
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'youtube'}
        className={mode === 'youtube' ? 'active' : ''}
        onClick={() => onChange('youtube')}
      >
        A: YouTube
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'custom'}
        className={mode === 'custom' ? 'active' : ''}
        onClick={() => onChange('custom')}
      >
        B: Custom
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={mode === 'hybrid'}
        className={mode === 'hybrid' ? 'active' : ''}
        onClick={() => onChange('hybrid')}
      >
        C: Hybrid
      </button>
    </div>
  );
}

export function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="toggle-row">
      <div>
        <div style={{ fontWeight: 600 }}>{label}</div>
        {description && (
          <div style={{ fontSize: 11, color: 'var(--color-ink-secondary)', marginTop: 2 }}>
            {description}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`toggle-btn ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        {checked ? 'ON' : 'OFF'}
      </button>
    </div>
  );
}
