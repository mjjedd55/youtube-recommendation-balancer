// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  applyCardOrdering,
  clearCardOrdering,
  detectSurface,
  extractHomeCandidates,
  extractWatchSidebarCandidates,
} from '../../src/youtube/surfaceAdapters';

describe('YouTube Surface Adapters & Policy Compliance', () => {
  it('detects only Home and Watch surfaces and strictly ignores Search, Subscriptions, and Channels', () => {
    expect(detectSurface(new URL('https://www.youtube.com/'))).toBe('home');
    expect(detectSurface(new URL('https://www.youtube.com/watch?v=abc123456'))).toBe('watch');
    expect(detectSurface(new URL('https://www.youtube.com/results?search_query=rust'))).toBe('ignored');
    expect(detectSurface(new URL('https://www.youtube.com/feed/subscriptions'))).toBe('ignored');
    expect(detectSurface(new URL('https://www.youtube.com/@somechannel'))).toBe('ignored');
  });

  it('extracts organic Home recommendations while strictly skipping ad slots', () => {
    document.body.innerHTML = `
      <ytd-browse page-subtype="home">
        <ytd-rich-grid-renderer>
          <div id="contents">
            <ytd-rich-item-renderer id="card-ad">
              <ytd-ad-slot-renderer>
                <a id="video-title-link" href="/watch?v=advideo1234">
                  <span id="video-title">Sponsored Product Ad</span>
                </a>
              </ytd-ad-slot-renderer>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="card-1">
              <a id="video-title-link" href="/watch?v=organic1111">
                <span id="video-title">Compiler Architecture Overview</span>
              </a>
              <ytd-channel-name><span id="text">Systems Craft</span></ytd-channel-name>
              <ytd-thumbnail-overlay-time-status-renderer><span id="text">14:20</span></ytd-thumbnail-overlay-time-status-renderer>
            </ytd-rich-item-renderer>
            <ytd-rich-item-renderer id="card-2">
              <a id="video-title-link" href="/watch?v=organic2222">
                <span id="video-title">Orbital Mechanics Explained</span>
              </a>
              <ytd-channel-name><span id="text">Space Frame</span></ytd-channel-name>
            </ytd-rich-item-renderer>
          </div>
        </ytd-rich-grid-renderer>
      </ytd-browse>
    `;

    const res = extractHomeCandidates(document);
    expect(res.supported).toBe(true);
    expect(res.skippedAdsCount).toBe(1);
    expect(res.entries).toHaveLength(2);
    expect(res.entries.map((e) => e.candidate.videoId)).toEqual(['organic1111', 'organic2222']);
    expect(res.entries[0].candidate.durationSeconds).toBe(860);

    // Apply non-destructive CSS order (reversing organic cards) and verify ad element is untouched
    applyCardOrdering(res.entries, ['organic2222', 'organic1111']);
    const adEl = document.getElementById('card-ad')!;
    const card1 = document.getElementById('card-1')!;
    const card2 = document.getElementById('card-2')!;
    expect(adEl.style.order).toBe('');
    expect(card2.style.order).toBe('1');
    expect(card1.style.order).toBe('2');

    // Clean teardown restores DOM state
    clearCardOrdering(document);
    expect(card1.style.order).toBe('');
    expect(card2.style.order).toBe('');
  });

  it('extracts Watch Sidebar recommendations and skips promoted cards', () => {
    document.body.innerHTML = `
      <div id="secondary">
        <ytd-watch-next-secondary-results-renderer>
          <div id="items">
            <ytd-compact-video-renderer data-is-ad="true">
              <a href="/watch?v=promo99999"><span id="video-title">Promoted Video</span></a>
            </ytd-compact-video-renderer>
            <ytd-compact-video-renderer>
              <a href="/watch?v=related1234"><span id="video-title">Related Physics Talk</span></a>
              <ytd-channel-name><span id="text">Physics Desk</span></ytd-channel-name>
            </ytd-compact-video-renderer>
          </div>
        </ytd-watch-next-secondary-results-renderer>
      </div>
    `;

    const res = extractWatchSidebarCandidates(document);
    expect(res.supported).toBe(true);
    expect(res.skippedAdsCount).toBe(1);
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].candidate.videoId).toBe('related1234');
  });
});
