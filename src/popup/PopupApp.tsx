import { useEffect, useState } from 'react';
import type { BalancerMode, ExtensionState } from '../core/types';
import { setHybridYoutubePercent } from '../distribution/distributionManager';
import { StateRepository } from '../storage/storage';
import { DistributionBar, ModeSelector, ToggleRow } from '../ui/components';

const repo = new StateRepository();

export function PopupApp() {
  const [state, setState] = useState<ExtensionState | null>(null);
  const [hasYoutubeAccess, setHasYoutubeAccess] = useState<boolean>(true);

  useEffect(() => {
    void repo.load().then(setState);
    if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
      void chrome.permissions
        .contains({ origins: ['https://www.youtube.com/*'] })
        .then(setHasYoutubeAccess)
        .catch(() => setHasYoutubeAccess(true));
    }
  }, []);

  const requestYoutubeAccess = async () => {
    if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
      const granted = await chrome.permissions.request({
        origins: ['https://www.youtube.com/*'],
      });
      setHasYoutubeAccess(granted);
    }
  };

  if (!state) {
    return (
      <div className="popup-shell">
        <div className="popup-body">Loading profile...</div>
      </div>
    );
  }

  const updateState = async (patch: Partial<ExtensionState>) => {
    const next = await repo.update((curr) => ({ ...curr, ...patch }));
    setState(next);
  };

  const handleModeChange = (mode: BalancerMode) => {
    void updateState({ mode });
  };

  const longTermCount = state.interests.filter((i) => i.type === 'long-term').length;
  const tempCount = state.interests.filter((i) => i.type === 'temporary').length;

  const openDashboard = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open('options.html', '_blank', 'noopener');
    }
  };

  return (
    <div className="popup-shell">
      <header className="popup-header">
        <div>
          <div className="kicker" style={{ color: '#a8a29e' }}>
            YT BALANCER v1.0
          </div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Recommendation Control</div>
        </div>
        <button
          type="button"
          className={`toggle-btn ${state.enabled ? 'on' : ''}`}
          style={{ borderColor: '#fafaf9' }}
          onClick={() => void updateState({ enabled: !state.enabled })}
        >
          {state.enabled ? 'ACTIVE' : 'PAUSED'}
        </button>
      </header>

      <main className="popup-body">
        {!hasYoutubeAccess && (
          <div className="banner banner-error" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>YouTube site permission is not granted yet (required on Firefox MV3).</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void requestYoutubeAccess()}
            >
              Grant youtube.com Access
            </button>
          </div>
        )}
        <section>
          <div className="kicker" style={{ marginBottom: 6 }}>
            Operating Mode
          </div>
          <ModeSelector mode={state.mode} onChange={handleModeChange} />
          {state.mode === 'hybrid' && (
            <div className="panel" style={{ marginTop: 8, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span>YouTube: {state.hybridSplit.youtubePercent}%</span>
                <span>Custom: {state.hybridSplit.customPercent}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={state.hybridSplit.youtubePercent}
                onChange={(e) =>
                  void updateState({
                    hybridSplit: setHybridYoutubePercent(Number(e.target.value)),
                  })
                }
              />
            </div>
          )}
        </section>

        <section className="panel" style={{ padding: 12 }}>
          <div className="kicker" style={{ marginBottom: 8 }}>
            Target Distribution
          </div>
          <DistributionBar distribution={state.distribution} />
        </section>

        <section className="panel" style={{ padding: '4px 12px' }}>
          <ToggleRow
            label="Local Behavior Learning"
            description={`${longTermCount} long-term / ${tempCount} temporary topics`}
            checked={state.learning.enabled}
            onChange={(enabled) =>
              void updateState({ learning: { ...state.learning, enabled } })
            }
          />
          <ToggleRow
            label="Scoring Debug Overlay"
            description="Show score factors on YouTube cards"
            checked={state.debugMode}
            onChange={(debugMode) => void updateState({ debugMode })}
          />
        </section>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={openDashboard}
          >
            Open Dashboard
          </button>
        </div>
      </main>
    </div>
  );
}
