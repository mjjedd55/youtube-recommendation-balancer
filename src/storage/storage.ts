import { createDefaultState, SCHEMA_VERSION } from '../core/defaults';
import type { ExtensionState, QuotaUsageState } from '../core/types';

export const STORAGE_KEY_STATE = 'yt_rec_balancer_state';
export const STORAGE_KEY_QUOTA = 'yt_rec_balancer_quota';
export const STORAGE_KEY_CACHE = 'yt_rec_balancer_discovery_cache';

export interface StorageBackend {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * Wraps chrome.storage.local when running in an extension context,
 * or falls back to localStorage for standalone Vite UI preview/dev.
 */
export function createChromeLocalBackend(): StorageBackend {
  const hasChromeStorage =
    typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

  if (hasChromeStorage) {
    return {
      async get<T>(key: string): Promise<T | undefined> {
        const result = await chrome.storage.local.get(key);
        return result[key] as T | undefined;
      },
      async set<T>(key: string, value: T): Promise<void> {
        await chrome.storage.local.set({ [key]: value });
      },
      async remove(key: string): Promise<void> {
        await chrome.storage.local.remove(key);
      },
    };
  }

  // Fallback for local dev preview outside Chrome extension runtime
  return {
    async get<T>(key: string): Promise<T | undefined> {
      if (typeof globalThis.localStorage === 'undefined') return undefined;
      const raw = globalThis.localStorage.getItem(key);
      if (!raw) return undefined;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return undefined;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      if (typeof globalThis.localStorage === 'undefined') return;
      globalThis.localStorage.setItem(key, JSON.stringify(value));
    },
    async remove(key: string): Promise<void> {
      if (typeof globalThis.localStorage === 'undefined') return;
      globalThis.localStorage.removeItem(key);
    },
  };
}

export function createChromeSessionBackend(): StorageBackend {
  const hasSession =
    typeof chrome !== 'undefined' && Boolean(chrome.storage?.session);

  if (hasSession) {
    return {
      async get<T>(key: string): Promise<T | undefined> {
        const result = await chrome.storage.session.get(key);
        return result[key] as T | undefined;
      },
      async set<T>(key: string, value: T): Promise<void> {
        await chrome.storage.session.set({ [key]: value });
      },
      async remove(key: string): Promise<void> {
        await chrome.storage.session.remove(key);
      },
    };
  }

  const mem = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return mem.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      mem.set(key, value);
    },
    async remove(key: string): Promise<void> {
      mem.delete(key);
    },
  };
}

export function createMemoryBackend(): StorageBackend {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      const value = map.get(key);
      return value === undefined ? undefined : (structuredClone(value) as T);
    },
    async set<T>(key: string, value: T): Promise<void> {
      map.set(key, structuredClone(value));
    },
    async remove(key: string): Promise<void> {
      map.delete(key);
    },
  };
}

export function migrateState(raw: Partial<ExtensionState> | undefined, now = Date.now()): ExtensionState {
  const defaults = createDefaultState(now);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  return {
    ...defaults,
    ...raw,
    schemaVersion: SCHEMA_VERSION,
    distribution: { ...defaults.distribution, ...(raw.distribution ?? {}) },
    hybridSplit: { ...defaults.hybridSplit, ...(raw.hybridSplit ?? {}) },
    weights: { ...defaults.weights, ...(raw.weights ?? {}) },
    diversity: { ...defaults.diversity, ...(raw.diversity ?? {}) },
    learning: { ...defaults.learning, ...(raw.learning ?? {}) },
    discovery: { ...defaults.discovery, ...(raw.discovery ?? {}) },
    interests: Array.isArray(raw.interests) ? raw.interests : [],
    savedVideos: Array.isArray(raw.savedVideos) ? raw.savedVideos : [],
    exposureHistory: Array.isArray(raw.exposureHistory) ? raw.exposureHistory : [],
    feedbackHistory: Array.isArray(raw.feedbackHistory) ? raw.feedbackHistory : [],
    lastUpdatedAt: typeof raw.lastUpdatedAt === 'number' ? raw.lastUpdatedAt : now,
  };
}

export class StateRepository {
  constructor(private readonly backend: StorageBackend = createChromeLocalBackend()) {}

  async load(now = Date.now()): Promise<ExtensionState> {
    const stored = await this.backend.get<Partial<ExtensionState>>(STORAGE_KEY_STATE);
    return migrateState(stored, now);
  }

  async save(state: ExtensionState, now = Date.now()): Promise<ExtensionState> {
    const next: ExtensionState = {
      ...state,
      schemaVersion: SCHEMA_VERSION,
      lastUpdatedAt: now,
    };
    await this.backend.set(STORAGE_KEY_STATE, next);
    return next;
  }

  async update(
    updater: (current: ExtensionState) => ExtensionState,
    now = Date.now()
  ): Promise<ExtensionState> {
    const current = await this.load(now);
    const updated = updater(current);
    return this.save(updated, now);
  }

  async reset(now = Date.now()): Promise<ExtensionState> {
    const fresh = createDefaultState(now);
    await this.backend.set(STORAGE_KEY_STATE, fresh);
    return fresh;
  }

  async deleteAll(): Promise<void> {
    await this.backend.remove(STORAGE_KEY_STATE);
    await this.backend.remove(STORAGE_KEY_QUOTA);
  }

  exportJson(state: ExtensionState, includeApiKey = false): string {
    const sanitized: ExtensionState = {
      ...state,
      discovery: {
        ...state.discovery,
        youtubeApiKey: includeApiKey ? state.discovery.youtubeApiKey : '',
      },
    };
    return JSON.stringify(sanitized, null, 2);
  }

  importJson(jsonText: string, now = Date.now()): ExtensionState {
    const parsed = JSON.parse(jsonText) as Partial<ExtensionState>;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid profile JSON payload.');
    }
    return migrateState(parsed, now);
  }

  async loadQuota(todayKey: string): Promise<QuotaUsageState> {
    const stored = await this.backend.get<QuotaUsageState>(STORAGE_KEY_QUOTA);
    if (!stored || stored.dateKey !== todayKey) {
      return { dateKey: todayKey, unitsUsed: 0, requestsMade: 0 };
    }
    return stored;
  }

  async saveQuota(quota: QuotaUsageState): Promise<void> {
    await this.backend.set(STORAGE_KEY_QUOTA, quota);
  }
}

export function getUtcDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}
