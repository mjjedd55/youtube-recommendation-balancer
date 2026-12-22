import type { ExtensionMessage, ExtensionResponse } from '../core/messages';
import { runDiscovery } from '../discovery/discoveryProviders';
import { applyLearningEvent } from '../learning/behaviorLearner';
import { clearTemporaryInterests } from '../profiler/interestProfiler';
import {
  createChromeLocalBackend,
  createChromeSessionBackend,
  getUtcDateKey,
  StateRepository,
} from '../storage/storage';

const repo = new StateRepository(createChromeLocalBackend());
const sessionBackend = createChromeSessionBackend();

async function handleMessage(message: ExtensionMessage): Promise<ExtensionResponse> {
  try {
    switch (message.type) {
      case 'GET_STATE': {
        const state = await repo.load();
        return { ok: true, state };
      }
      case 'UPDATE_STATE': {
        const state = await repo.update((current) => ({
          ...current,
          ...message.patch,
        }));
        return { ok: true, state };
      }
      case 'RECORD_LEARNING_EVENT': {
        const state = await repo.update((current) =>
          applyLearningEvent(current, message.event)
        );
        return { ok: true, state };
      }
      case 'FETCH_DISCOVERY': {
        const state = await repo.load();
        const discovery = await runDiscovery(
          state,
          {
            sessionBackend,
            loadQuota: (dateKey) => repo.loadQuota(dateKey),
            saveQuota: (quota) => repo.saveQuota(quota),
          },
          {
            forceRefresh: message.forceRefresh,
            maxResultsPerQuery: message.maxResults,
          }
        );
        return { ok: true, discovery };
      }
      case 'GET_QUOTA_STATUS': {
        const quota = await repo.loadQuota(getUtcDateKey());
        return { ok: true, quota };
      }
      case 'SAVE_VIDEO': {
        const state = await repo.update((current) => {
          const exists = current.savedVideos.some(
            (v) => v.videoId === message.video.videoId
          );
          if (exists) return current;
          return {
            ...current,
            savedVideos: [
              { ...message.video, source: 'local_saved', savedAt: Date.now() },
              ...current.savedVideos,
            ],
          };
        });
        return { ok: true, state };
      }
      case 'REMOVE_SAVED_VIDEO': {
        const state = await repo.update((current) => ({
          ...current,
          savedVideos: current.savedVideos.filter(
            (v) => v.videoId !== message.videoId
          ),
        }));
        return { ok: true, state };
      }
      case 'CLEAR_TEMPORARY_INTERESTS': {
        const state = await repo.update((current) => ({
          ...current,
          interests: clearTemporaryInterests(current.interests),
        }));
        return { ok: true, state };
      }
      case 'RESET_PROFILE': {
        const state = await repo.reset();
        return { ok: true, state };
      }
      case 'PING_CONTENT': {
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Unsupported message type.' };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void repo.load().then((state) => repo.save(state));
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  void handleMessage(message).then(sendResponse);
  return true;
});
