import React, { useEffect, useState } from 'react';
import {
  DEFAULT_DISTRIBUTION,
  DEFAULT_WEIGHTS,
} from '../core/defaults';
import type {
  BalancerMode,
  DiscoveryResult,
  DistributionBucket,
  DistributionConfig,
  ExtensionState,
  InterestType,
  QuotaUsageState,
  ScoringWeights,
} from '../core/types';
import {
  generateDiscoveryQueries,
  runDiscovery,
} from '../discovery/discoveryProviders';
import {
  adjustDistributionLocked,
  DISTRIBUTION_BUCKETS,
  setHybridYoutubePercent,
  validateDistribution,
} from '../distribution/distributionManager';
import {
  addInterest,
  clearTemporaryInterests,
  clearTopicSuppression,
  computeEffectiveImportance,
  demoteToTemporary,
  isTopicSuppressed,
  mergeInterests,
  promoteToLongTerm,
  removeInterest,
  renameInterest,
  setInterestImportance,
  suppressTopicTemporarily,
} from '../profiler/interestProfiler';
import {
  createChromeLocalBackend,
  createChromeSessionBackend,
  getUtcDateKey,
  StateRepository,
} from '../storage/storage';
import { DistributionBar, ModeSelector, ToggleRow } from '../ui/components';
import { extractVideoIdFromHref } from '../youtube/surfaceAdapters';

type TabId =
  | 'overview'
  | 'interests'
  | 'distribution'
  | 'behavior'
  | 'discovery'
  | 'privacy';

const repo = new StateRepository(createChromeLocalBackend());
const sessionBackend = createChromeSessionBackend();

const BUCKET_LABELS: Record<DistributionBucket, string> = {
  currentTopic: 'Current Topic',
  longTerm: 'Long-Term Interests',
  related: 'Related Interests',
  discovery: 'New Discoveries',
};

export function OptionsApp() {
  const [tab, setTab] = useState<TabId>('overview');
  const [state, setState] = useState<ExtensionState | null>(null);
  const [quota, setQuota] = useState<QuotaUsageState>({
    dateKey: getUtcDateKey(),
    unitsUsed: 0,
    requestsMade: 0,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Interests tab form state
  const [newTopicName, setNewTopicName] = useState('');
  const [newTopicType, setNewTopicType] = useState<InterestType>('long-term');
  const [newTopicImportance, setNewTopicImportance] = useState(0.7);
  const [newTopicKeywords, setNewTopicKeywords] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [mergeSourceId, setMergeSourceId] = useState<string>('');
  const [mergeTargetId, setMergeTargetId] = useState<string>('');

  // Distribution tab state
  const [lockTotal, setLockTotal] = useState(true);
  const [draftDist, setDraftDist] = useState<DistributionConfig>(DEFAULT_DISTRIBUTION);

  // Behavior tab collapsible advanced weights
  const [showAdvancedWeights, setShowAdvancedWeights] = useState(false);

  // Discovery tab state
  const [saveUrl, setSaveUrl] = useState('');
  const [saveTitle, setSaveTitle] = useState('');
  const [saveChannel, setSaveChannel] = useState('');
  const [saveTopic, setSaveTopic] = useState('');
  const [discoveryResult, setDiscoveryResult] = useState<DiscoveryResult | null>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);

  // Privacy import state
  const [importText, setImportText] = useState('');

  useEffect(() => {
    void (async () => {
      const loaded = await repo.load();
      setState(loaded);
      setDraftDist(loaded.distribution);
      const q = await repo.loadQuota(getUtcDateKey());
      setQuota(q);
    })();
  }, []);

  if (!state) {
    return <div style={{ padding: 24 }}>Loading dashboard...</div>;
  }

  const flash = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  const commit = async (updater: (curr: ExtensionState) => ExtensionState, notice?: string) => {
    const next = await repo.update(updater);
    setState(next);
    setDraftDist(next.distribution);
    if (notice) flash(notice);
  };

  const now = Date.now();
  const longTermInterests = state.interests.filter((i) => i.type === 'long-term');
  const tempInterests = state.interests.filter((i) => i.type === 'temporary');
  const distValidation = validateDistribution(draftDist);

  const handleDistributionChange = (key: DistributionBucket, val: number) => {
    const clamped = Number.isFinite(val) ? Math.max(0, Math.min(100, Math.round(val))) : 0;
    if (lockTotal) {
      const nextDist = adjustDistributionLocked(state.distribution, key, clamped);
      setDraftDist(nextDist);
      void commit((c) => ({ ...c, distribution: nextDist }));
    } else {
      const nextDraft = { ...draftDist, [key]: clamped };
      setDraftDist(nextDraft);
      if (validateDistribution(nextDraft).valid) {
        void commit((c) => ({ ...c, distribution: nextDraft }));
      }
    }
  };

  const handleAddInterest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicName.trim()) return;
    const keywords = newTopicKeywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    void commit(
      (c) => ({
        ...c,
        interests: addInterest(
          c.interests,
          newTopicName,
          newTopicType,
          newTopicImportance,
          Date.now(),
          keywords
        ),
      }),
      `Added topic "${newTopicName.trim()}".`
    );
    setNewTopicName('');
    setNewTopicKeywords('');
  };

  const handleAddSavedVideo = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractVideoIdFromHref(saveUrl.trim());
    if (!videoId || !saveTitle.trim()) {
      flash('Enter a valid YouTube video URL and title.');
      return;
    }
    void commit(
      (c) => {
        if (c.savedVideos.some((v) => v.videoId === videoId)) return c;
        return {
          ...c,
          savedVideos: [
            {
              videoId,
              title: saveTitle.trim(),
              channelName: saveChannel.trim() || 'Saved Video',
              url: `https://www.youtube.com/watch?v=${videoId}`,
              source: 'local_saved',
              inferredTopics: saveTopic.trim() ? [saveTopic.trim()] : [],
              savedAt: Date.now(),
            },
            ...c.savedVideos,
          ],
        };
      },
      'Saved video to local collection.'
    );
    setSaveUrl('');
    setSaveTitle('');
    setSaveChannel('');
    setSaveTopic('');
  };

  const handleTestDiscovery = async () => {
    setDiscoveryLoading(true);
    try {
      const result = await runDiscovery(
        state,
        {
          sessionBackend,
          loadQuota: (dateKey) => repo.loadQuota(dateKey),
          saveQuota: async (q) => {
            await repo.saveQuota(q);
            setQuota(q);
          },
        },
        { forceRefresh: true }
      );
      setDiscoveryResult(result);
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const requestGoogleApiPermission = async () => {
    if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
      const granted = await chrome.permissions.request({
        origins: ['https://www.googleapis.com/*'],
      });
      flash(
        granted
          ? 'Granted host permission for googleapis.com.'
          : 'Permission declined; YouTube Data API requests remain disabled.'
      );
    } else {
      flash('Host permission request is only available inside Chrome.');
    }
  };

  const handleExport = () => {
    const json = repo.exportJson(state, false);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yt-rec-balancer-profile-${getUtcDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Exported local profile JSON (API key excluded).');
  };

  const handleImport = () => {
    try {
      const imported = repo.importJson(importText);
      void repo.save(imported).then((saved) => {
        setState(saved);
        setDraftDist(saved.distribution);
        setImportText('');
        flash('Imported profile successfully.');
      });
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to parse JSON.');
    }
  };

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'interests', label: 'Interests' },
    { id: 'distribution', label: 'Distribution' },
    { id: 'behavior', label: 'Behavior & Diversity' },
    { id: 'discovery', label: 'Discovery Sources' },
    { id: 'privacy', label: 'Privacy & Data' },
  ];

  return (
    <div className="dash-shell">
      <aside className="dash-nav">
        <div className="dash-brand">
          <div className="kicker" style={{ color: '#a8a29e' }}>
            CHROME MV3 UTILITY
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>
            YouTube Rec Balancer
          </div>
          <div style={{ marginTop: 8 }}>
            <span className="tag" style={{ borderColor: '#57534e', background: '#111111', color: '#fafaf9' }}>
              {state.enabled ? 'ACTIVE' : 'PAUSED'} / {state.mode.toUpperCase()}
            </span>
          </div>
        </div>
        <nav className="dash-nav-list" aria-label="Dashboard sections">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`dash-nav-item ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="dash-main">
        {statusMessage && (
          <div className="banner banner-valid" role="status">
            {statusMessage}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div>
                <div className="kicker">DASHBOARD / OVERVIEW</div>
                <h1 className="section-title" style={{ fontSize: 22, marginTop: 2 }}>
                  Recommendation Profile Summary
                </h1>
              </div>
              <button
                type="button"
                className={`toggle-btn ${state.enabled ? 'on' : ''}`}
                onClick={() => void commit((c) => ({ ...c, enabled: !c.enabled }))}
              >
                {state.enabled ? 'ENABLED' : 'PAUSED'}
              </button>
            </header>

            <section className="metric-grid">
              <div className="metric-cell">
                <div className="kicker">ACTIVE MODE</div>
                <div className="metric-value">{state.mode.toUpperCase()}</div>
              </div>
              <div className="metric-cell">
                <div className="kicker">LONG-TERM TOPICS</div>
                <div className="metric-value">{longTermInterests.length}</div>
              </div>
              <div className="metric-cell">
                <div className="kicker">TEMPORARY TOPICS</div>
                <div className="metric-value">{tempInterests.length}</div>
              </div>
              <div className="metric-cell">
                <div className="kicker">DISCOVERY SHARE</div>
                <div className="metric-value">{state.distribution.discovery}%</div>
              </div>
            </section>

            <section className="panel-strong">
              <div className="kicker" style={{ marginBottom: 8 }}>
                OPERATING MODE (PRESERVES INTEREST PROFILE ACROSS SWITCHES)
              </div>
              <ModeSelector
                mode={state.mode}
                onChange={(mode: BalancerMode) =>
                  void commit((c) => ({ ...c, mode }), `Switched to ${mode.toUpperCase()} mode.`)
                }
              />
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--color-ink-secondary)' }}>
                {state.mode === 'youtube' &&
                  'Mode A scores and reorders eligible organic recommendation cards directly on YouTube Home and Watch Sidebar.'}
                {state.mode === 'custom' &&
                  'Mode B uses independent discovery providers (Local Saved Collection + optional YouTube Data API v3) rendered in the Balanced Feed Panel.'}
                {state.mode === 'hybrid' &&
                  `Mode C blends ${state.hybridSplit.youtubePercent}% YouTube surface candidates with ${state.hybridSplit.customPercent}% Custom discovery candidates.`}
              </div>
            </section>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 10 }}>
                ACTIVE RECOMMENDATION DISTRIBUTION
              </div>
              <DistributionBar distribution={state.distribution} />
            </section>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <section className="panel">
                <div className="kicker" style={{ marginBottom: 8 }}>
                  LONG-TERM INTERESTS ({longTermInterests.length})
                </div>
                {longTermInterests.length === 0 ? (
                  <p style={{ color: 'var(--color-ink-secondary)', fontSize: 12 }}>
                    No long-term interests yet. Add topics in the Interests tab or enable local learning.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {longTermInterests.slice(0, 6).map((t) => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>{t.name}</span>
                        <span className="mono">{Math.round(t.importance * 100)}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="panel">
                <div className="kicker" style={{ marginBottom: 8 }}>
                  TEMPORARY INTERESTS ({tempInterests.length})
                </div>
                {tempInterests.length === 0 ? (
                  <p style={{ color: 'var(--color-ink-secondary)', fontSize: 12 }}>
                    No active temporary interests. Temporary topics decay automatically over{' '}
                    {state.learning.temporaryDecayHalfLifeDays} days.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {tempInterests.slice(0, 6).map((t) => {
                      const eff = computeEffectiveImportance(
                        t,
                        now,
                        state.learning.temporaryDecayHalfLifeDays
                      );
                      return (
                        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{t.name}</span>
                          <span className="mono">{Math.round(eff * 100)}% eff.</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 4 }}>
                SYSTEM STATUS
              </div>
              <ToggleRow
                label="Local Behavior Learning"
                description={`Watch learning: ${state.learning.watchLearningEnabled ? 'ON' : 'OFF'} | Search learning: ${state.learning.searchLearningEnabled ? 'ON' : 'OFF'}`}
                checked={state.learning.enabled}
                onChange={(enabled) =>
                  void commit((c) => ({ ...c, learning: { ...c.learning, enabled } }))
                }
              />
              <ToggleRow
                label="Recommendation Scoring Debug Mode"
                description="Displays transparent score factors on YouTube cards and in the Balanced Feed Panel"
                checked={state.debugMode}
                onChange={(debugMode) => void commit((c) => ({ ...c, debugMode }))}
              />
            </section>
          </>
        )}

        {/* INTERESTS TAB */}
        {tab === 'interests' && (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div>
                <div className="kicker">DASHBOARD / INTEREST PROFILER</div>
                <h1 className="section-title" style={{ fontSize: 22, marginTop: 2 }}>
                  Long-Term &amp; Temporary Interests
                </h1>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={tempInterests.length === 0}
                onClick={() =>
                  void commit(
                    (c) => ({ ...c, interests: clearTemporaryInterests(c.interests) }),
                    'Cleared all temporary interests.'
                  )
                }
              >
                Clear Temporary ({tempInterests.length})
              </button>
            </header>

            <form className="panel" onSubmit={handleAddInterest}>
              <div className="kicker" style={{ marginBottom: 10 }}>
                ADD INTEREST TOPIC
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 2fr auto', gap: 8, alignItems: 'end' }}>
                <div>
                  <label className="kicker">Topic Name</label>
                  <input
                    className="input"
                    placeholder="e.g. Programming, Science"
                    value={newTopicName}
                    onChange={(e) => setNewTopicName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="kicker">Type</label>
                  <select
                    className="select"
                    value={newTopicType}
                    onChange={(e) => setNewTopicType(e.target.value as InterestType)}
                  >
                    <option value="long-term">Long-Term</option>
                    <option value="temporary">Temporary</option>
                  </select>
                </div>
                <div>
                  <label className="kicker">Importance ({Math.round(newTopicImportance * 100)}%)</label>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={newTopicImportance}
                    onChange={(e) => setNewTopicImportance(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="kicker">Keywords (comma-separated)</label>
                  <input
                    className="input"
                    placeholder="optional aliases"
                    value={newTopicKeywords}
                    onChange={(e) => setNewTopicKeywords(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary">
                  Add
                </button>
              </div>
            </form>

            {state.interests.length >= 2 && (
              <section className="panel">
                <div className="kicker" style={{ marginBottom: 8 }}>
                  MERGE TWO CATEGORIES
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                  <select
                    className="select"
                    value={mergeSourceId}
                    onChange={(e) => setMergeSourceId(e.target.value)}
                  >
                    <option value="">Select source topic to merge...</option>
                    {state.interests.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.type})
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                  >
                    <option value="">Select target topic to keep...</option>
                    {state.interests
                      .filter((i) => i.id !== mergeSourceId)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.type})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn"
                    disabled={!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId}
                    onClick={() => {
                      void commit(
                        (c) => ({
                          ...c,
                          interests: mergeInterests(c.interests, mergeSourceId, mergeTargetId),
                        }),
                        'Merged categories.'
                      );
                      setMergeSourceId('');
                      setMergeTargetId('');
                    }}
                  >
                    Merge
                  </button>
                </div>
              </section>
            )}

            <section className="panel" style={{ padding: 0 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Topic</th>
                    <th>Type</th>
                    <th>Importance</th>
                    <th>Effective</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {state.interests.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ color: 'var(--color-ink-secondary)', padding: 16 }}>
                        No interests configured yet. Add a topic above to personalize scoring.
                      </td>
                    </tr>
                  ) : (
                    state.interests.map((topic) => {
                      const eff = computeEffectiveImportance(
                        topic,
                        now,
                        state.learning.temporaryDecayHalfLifeDays
                      );
                      const suppressed = isTopicSuppressed(topic, now);
                      return (
                        <tr key={topic.id}>
                          <td>
                            {editingId === topic.id ? (
                              <div style={{ display: 'flex', gap: 4 }}>
                                <input
                                  className="input"
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  onClick={() => {
                                    void commit((c) => ({
                                      ...c,
                                      interests: renameInterest(c.interests, topic.id, editingName),
                                    }));
                                    setEditingId(null);
                                  }}
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <div>
                                <strong>{topic.name}</strong>
                                {suppressed && (
                                  <span className="tag tag-accent" style={{ marginLeft: 6 }}>
                                    COOLDOWN
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`tag ${topic.type === 'long-term' ? 'tag-solid' : 'tag-muted'}`}>
                              {topic.type}
                            </span>
                          </td>
                          <td style={{ width: 140 }}>
                            <input
                              type="range"
                              min={0.05}
                              max={1}
                              step={0.05}
                              value={topic.importance}
                              onChange={(e) =>
                                void commit((c) => ({
                                  ...c,
                                  interests: setInterestImportance(
                                    c.interests,
                                    topic.id,
                                    Number(e.target.value)
                                  ),
                                }))
                              }
                            />
                            <div className="mono" style={{ fontSize: 11 }}>
                              {Math.round(topic.importance * 100)}%
                            </div>
                          </td>
                          <td className="mono">{Math.round(eff * 100)}%</td>
                          <td>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  setEditingId(topic.id);
                                  setEditingName(topic.name);
                                }}
                              >
                                Rename
                              </button>
                              {topic.type === 'temporary' ? (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    void commit((c) => ({
                                      ...c,
                                      interests: promoteToLongTerm(c.interests, topic.id),
                                    }))
                                  }
                                >
                                  Promote
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    void commit((c) => ({
                                      ...c,
                                      interests: demoteToTemporary(c.interests, topic.id),
                                    }))
                                  }
                                >
                                  Demote
                                </button>
                              )}
                              {suppressed ? (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    void commit((c) => ({
                                      ...c,
                                      interests: clearTopicSuppression(c.interests, topic.id),
                                    }))
                                  }
                                >
                                  Resume
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    void commit((c) => ({
                                      ...c,
                                      interests: suppressTopicTemporarily(
                                        c.interests,
                                        topic.id,
                                        c.diversity.temporaryTopicCooldownHours
                                      ),
                                    }))
                                  }
                                >
                                  Cooldown ({state.diversity.temporaryTopicCooldownHours}h)
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() =>
                                  void commit((c) => ({
                                    ...c,
                                    interests: removeInterest(c.interests, topic.id),
                                  }))
                                }
                              >
                                Remove
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </section>
          </>
        )}

        {/* DISTRIBUTION TAB */}
        {tab === 'distribution' && (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div>
                <div className="kicker">DASHBOARD / MANUAL DISTRIBUTION</div>
                <h1 className="section-title" style={{ fontSize: 22, marginTop: 2 }}>
                  Recommendation Share Allocation
                </h1>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void commit(
                    (c) => ({ ...c, distribution: { ...DEFAULT_DISTRIBUTION } }),
                    'Distribution reset to default (30/40/20/10).'
                  )
                }
              >
                Reset to Default
              </button>
            </header>

            <section className="panel-strong">
              <div className="kicker" style={{ marginBottom: 10 }}>
                INTENDED DISTRIBUTION PREVIEW
              </div>
              <DistributionBar distribution={draftDist} />
              <div
                className={`banner ${distValidation.valid ? 'banner-valid' : 'banner-error'}`}
                style={{ marginTop: 12 }}
              >
                {distValidation.valid
                  ? `Valid distribution — Total: ${distValidation.sum}% (saved automatically).`
                  : `Invalid distribution — ${distValidation.errors.join(' ')} Changes will not apply until total equals 100%.`}
              </div>
            </section>

            <section className="panel">
              <ToggleRow
                label="Auto-Lock Total at 100%"
                description="Automatically rebalance other categories proportionally as you adjust sliders"
                checked={lockTotal}
                onChange={setLockTotal}
              />
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {DISTRIBUTION_BUCKETS.map((key) => (
                  <div
                    key={key}
                    style={{ display: 'grid', gridTemplateColumns: '170px 1fr 72px', gap: 12, alignItems: 'center' }}
                  >
                    <label style={{ fontWeight: 600 }}>{BUCKET_LABELS[key]}</label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={draftDist[key]}
                      onChange={(e) => handleDistributionChange(key, Number(e.target.value))}
                    />
                    <input
                      type="number"
                      className="input mono"
                      min={0}
                      max={100}
                      value={draftDist[key]}
                      onChange={(e) => handleDistributionChange(key, Number(e.target.value))}
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 8 }}>
                HYBRID MODE SOURCE SPLIT (MODE C)
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span>YouTube Surface: <strong className="mono">{state.hybridSplit.youtubePercent}%</strong></span>
                <span>Custom Discovery: <strong className="mono">{state.hybridSplit.customPercent}%</strong></span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={state.hybridSplit.youtubePercent}
                onChange={(e) =>
                  void commit((c) => ({
                    ...c,
                    hybridSplit: setHybridYoutubePercent(Number(e.target.value)),
                  }))
                }
              />
            </section>
          </>
        )}

        {/* BEHAVIOR & DIVERSITY TAB */}
        {tab === 'behavior' && (
          <>
            <header>
              <div className="kicker">DASHBOARD / LEARNING &amp; DIVERSITY</div>
              <h1 className="section-title" style={{ fontSize: 22, marginTop: 2 }}>
                Behavior Learning &amp; Repetition Controls
              </h1>
            </header>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 4 }}>
                LOCAL BEHAVIOR LEARNING
              </div>
              <ToggleRow
                label="Enable Behavior Learning"
                description="Master switch for local-only interest adaptation"
                checked={state.learning.enabled}
                onChange={(enabled) =>
                  void commit((c) => ({ ...c, learning: { ...c.learning, enabled } }))
                }
              />
              <ToggleRow
                label="Watch Behavior Learning"
                description="Learn only when a video is watched past the duration or completion threshold"
                checked={state.learning.watchLearningEnabled}
                onChange={(watchLearningEnabled) =>
                  void commit((c) => ({
                    ...c,
                    learning: { ...c.learning, watchLearningEnabled },
                  }))
                }
              />
              <ToggleRow
                label="Search Topic Learning (Opt-In)"
                description="Reads search query terms on youtube.com/results as temporary interests"
                checked={state.learning.searchLearningEnabled}
                onChange={(searchLearningEnabled) =>
                  void commit((c) => ({
                    ...c,
                    learning: { ...c.learning, searchLearningEnabled },
                  }))
                }
              />

              <hr className="divider" />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
                <div>
                  <label className="kicker">
                    Temp Decay Half-Life ({state.learning.temporaryDecayHalfLifeDays}d)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    step={1}
                    value={state.learning.temporaryDecayHalfLifeDays}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        learning: {
                          ...c.learning,
                          temporaryDecayHalfLifeDays: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="kicker">
                    Min Watch Threshold ({state.learning.watchDurationThresholdSeconds}s)
                  </label>
                  <input
                    type="range"
                    min={15}
                    max={180}
                    step={5}
                    value={state.learning.watchDurationThresholdSeconds}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        learning: {
                          ...c.learning,
                          watchDurationThresholdSeconds: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="kicker">
                    Topic Cooldown ({state.diversity.temporaryTopicCooldownHours}h)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={168}
                    step={1}
                    value={state.diversity.temporaryTopicCooldownHours}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        diversity: {
                          ...c.diversity,
                          temporaryTopicCooldownHours: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 10 }}>
                DIVERSITY &amp; REPETITION SENSITIVITY
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label className="kicker">
                    Topic Repetition Sensitivity ({Math.round(state.diversity.topicRepetitionSensitivity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={state.diversity.topicRepetitionSensitivity}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        diversity: { ...c.diversity, topicRepetitionSensitivity: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="kicker">
                    Channel Repetition Sensitivity ({Math.round(state.diversity.channelRepetitionSensitivity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={state.diversity.channelRepetitionSensitivity}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        diversity: { ...c.diversity, channelRepetitionSensitivity: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="kicker">
                    Discovery Level ({Math.round(state.diversity.discoveryLevel * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={state.diversity.discoveryLevel}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        diversity: { ...c.diversity, discoveryLevel: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="kicker">
                    Current-Topic Suppression ({Math.round(state.diversity.currentTopicSuppression * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={state.diversity.currentTopicSuppression}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        diversity: { ...c.diversity, currentTopicSuppression: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
              </div>
            </section>

            <section className="panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div className="kicker">ADVANCED SCORING ENGINE WEIGHTS</div>
                  <div style={{ fontSize: 12, color: 'var(--color-ink-secondary)' }}>
                    Fine-tune deterministic scoring formula coefficients.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowAdvancedWeights((v) => !v)}
                >
                  {showAdvancedWeights ? 'Hide Advanced' : 'Show Advanced'}
                </button>
              </div>
              {showAdvancedWeights && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    {(Object.keys(state.weights) as Array<keyof ScoringWeights>).map((wKey) => (
                      <div key={wKey}>
                        <label className="kicker">
                          {wKey} ({state.weights[wKey].toFixed(2)})
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.05}
                          value={state.weights[wKey]}
                          onChange={(e) =>
                            void commit((c) => ({
                              ...c,
                              weights: { ...c.weights, [wKey]: Number(e.target.value) },
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void commit(
                          (c) => ({ ...c, weights: { ...DEFAULT_WEIGHTS } }),
                          'Scoring weights reset to defaults.'
                        )
                      }
                    >
                      Reset Weights
                    </button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {/* DISCOVERY TAB */}
        {tab === 'discovery' && (
          <>
            <header>
              <div className="kicker">DASHBOARD / DISCOVERY PROVIDERS</div>
              <h1 className="section-title" style={{ fontSize: 22, marginTop: 2 }}>
                Custom &amp; Hybrid Discovery Sources
              </h1>
            </header>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 4 }}>
                PROVIDER 1 — OFFICIAL YOUTUBE DATA API v3 (OPTIONAL)
              </div>
              <ToggleRow
                label="Enable YouTube Data API v3 Search"
                description="Uses your own API key (stored locally only). Never hardcoded or transmitted elsewhere."
                checked={state.discovery.youtubeApiEnabled}
                onChange={(youtubeApiEnabled) =>
                  void commit((c) => ({
                    ...c,
                    discovery: { ...c.discovery, youtubeApiEnabled },
                  }))
                }
              />
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 10, marginTop: 10, alignItems: 'end' }}>
                <div>
                  <label className="kicker">YouTube Data API v3 Key</label>
                  <input
                    type="password"
                    className="input mono"
                    placeholder="AIza..."
                    value={state.discovery.youtubeApiKey}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        discovery: { ...c.discovery, youtubeApiKey: e.target.value },
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="kicker">
                    Daily Budget ({state.discovery.dailyQuotaBudgetUnits} units)
                  </label>
                  <input
                    type="range"
                    min={100}
                    max={5000}
                    step={100}
                    value={state.discovery.dailyQuotaBudgetUnits}
                    onChange={(e) =>
                      void commit((c) => ({
                        ...c,
                        discovery: { ...c.discovery, dailyQuotaBudgetUnits: Number(e.target.value) },
                      }))
                    }
                  />
                </div>
                <button type="button" className="btn" onClick={() => void requestGoogleApiPermission()}>
                  Grant API Host Permission
                </button>
              </div>
              <div className="banner" style={{ marginTop: 10 }}>
                <span className="mono">
                  Quota today ({quota.dateKey}): {quota.unitsUsed} / {state.discovery.dailyQuotaBudgetUnits} units ({quota.requestsMade} calls).
                </span>{' '}
                Active topic queries: {generateDiscoveryQueries(state).join(', ') || 'None (add interests first)'}.
              </div>
            </section>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 4 }}>
                PROVIDER 2 — LOCAL SAVED-VIDEO COLLECTION (OFFLINE, NO API KEY)
              </div>
              <ToggleRow
                label="Enable Local Saved Collection"
                description={`${state.savedVideos.length} saved video(s) available for Custom & Hybrid modes`}
                checked={state.discovery.localSavedEnabled}
                onChange={(localSavedEnabled) =>
                  void commit((c) => ({
                    ...c,
                    discovery: { ...c.discovery, localSavedEnabled },
                  }))
                }
              />
              <form
                onSubmit={handleAddSavedVideo}
                style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr 1fr auto', gap: 8, marginTop: 10 }}
              >
                <input
                  className="input"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={saveUrl}
                  onChange={(e) => setSaveUrl(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Video title"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Channel"
                  value={saveChannel}
                  onChange={(e) => setSaveChannel(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Topic tag"
                  value={saveTopic}
                  onChange={(e) => setSaveTopic(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  Save
                </button>
              </form>
              {state.savedVideos.length > 0 && (
                <table className="data-table" style={{ marginTop: 12 }}>
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Channel</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.savedVideos.map((v) => (
                      <tr key={v.videoId}>
                        <td>
                          <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-ink)' }}>
                            {v.title}
                          </a>
                        </td>
                        <td>{v.channelName}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() =>
                              void commit((c) => ({
                                ...c,
                                savedVideos: c.savedVideos.filter((item) => item.videoId !== v.videoId),
                              }))
                            }
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div className="kicker">DIAGNOSTICS</div>
                  <div style={{ fontSize: 12, color: 'var(--color-ink-secondary)' }}>
                    Run configured discovery providers and inspect honest status output.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={discoveryLoading}
                  onClick={() => void handleTestDiscovery()}
                >
                  {discoveryLoading ? 'Running...' : 'Test Discovery Now'}
                </button>
              </div>
              {discoveryResult && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {discoveryResult.statuses.map((s) => (
                    <div key={s.providerId} className={`banner ${s.available ? 'banner-valid' : 'banner-error'}`}>
                      <strong>{s.name}:</strong> {s.available ? `${s.itemCount} candidate(s)` : s.reason}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* PRIVACY TAB */}
        {tab === 'privacy' && (
          <>
            <header>
              <div className="kicker">DASHBOARD / PRIVACY &amp; LOCAL DATA</div>
              <h1 className="section-title" style={{ fontSize: 22, marginTop: 2 }}>
                Local-First Data Ownership
              </h1>
            </header>

            <section className="panel">
              <p style={{ fontSize: 13 }}>
                All interest profiles, watch thresholds, exposure logs, and feedback history are stored
                exclusively in your browser&apos;s local storage (<code className="mono">chrome.storage.local</code>).
                No browsing behavior is ever sent to any external server.
              </p>
              <div className="metric-grid" style={{ marginTop: 12 }}>
                <div className="metric-cell">
                  <div className="kicker">INTERESTS</div>
                  <div className="metric-value">{state.interests.length}</div>
                </div>
                <div className="metric-cell">
                  <div className="kicker">SAVED VIDEOS</div>
                  <div className="metric-value">{state.savedVideos.length}</div>
                </div>
                <div className="metric-cell">
                  <div className="kicker">EXPOSURE LOG</div>
                  <div className="metric-value">{state.exposureHistory.length}</div>
                </div>
                <div className="metric-cell">
                  <div className="kicker">FEEDBACK LOG</div>
                  <div className="metric-value">{state.feedbackHistory.length}</div>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 8 }}>
                EXPORT / IMPORT PROFILE
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button type="button" className="btn btn-primary" onClick={handleExport}>
                  Export Local Profile (JSON)
                </button>
              </div>
              <textarea
                className="textarea mono"
                rows={4}
                placeholder="Paste exported profile JSON here to import..."
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
              />
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={!importText.trim()}
                  onClick={handleImport}
                >
                  Import JSON Profile
                </button>
              </div>
            </section>

            <section className="panel">
              <div className="kicker" style={{ marginBottom: 10 }}>
                CLEAR &amp; RESET CONTROLS
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void commit(
                      (c) => ({ ...c, exposureHistory: [], feedbackHistory: [] }),
                      'Cleared exposure and feedback history.'
                    )
                  }
                >
                  Clear Exposure &amp; Feedback Logs
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() =>
                    void commit(
                      (c) => ({ ...c, interests: [] }),
                      'Cleared all learned and manual interests.'
                    )
                  }
                >
                  Reset All Learned Interests
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void repo.reset().then((fresh) => {
                      setState(fresh);
                      setDraftDist(fresh.distribution);
                      flash('Reset entire profile and settings to factory defaults.');
                    });
                  }}
                >
                  Factory Reset Extension
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    void repo.deleteAll().then(() => repo.load()).then((fresh) => {
                      setState(fresh);
                      setDraftDist(fresh.distribution);
                      flash('Deleted all local storage records.');
                    });
                  }}
                >
                  Delete All Local Data
                </button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
