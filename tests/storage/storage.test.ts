import { describe, expect, it } from 'vitest';
import { createMemoryBackend, StateRepository } from '../../src/storage/storage';
import { createRealisticInterests, FIXED_NOW } from '../fixtures/dataset';

describe('Storage Layer, Mode Switching & Privacy Controls', () => {
  it('persists state and preserves the interest profile when switching between modes A, B, and C', async () => {
    const repo = new StateRepository(createMemoryBackend());
    const interests = createRealisticInterests(FIXED_NOW);

    await repo.update((s) => ({ ...s, interests, mode: 'youtube' }), FIXED_NOW);
    await repo.update((s) => ({ ...s, mode: 'custom' }), FIXED_NOW + 1000);
    await repo.update((s) => ({ ...s, mode: 'hybrid' }), FIXED_NOW + 2000);

    const loaded = await repo.load(FIXED_NOW + 3000);
    expect(loaded.mode).toBe('hybrid');
    expect(loaded.interests).toHaveLength(interests.length);
    expect(loaded.interests.map((i) => i.name)).toEqual(interests.map((i) => i.name));
  });

  it('exports profile JSON without API key by default and imports cleanly', async () => {
    const repo = new StateRepository(createMemoryBackend());
    const saved = await repo.update(
      (s) => ({
        ...s,
        interests: createRealisticInterests(FIXED_NOW),
        discovery: { ...s.discovery, youtubeApiKey: 'SECRET_KEY_DO_NOT_EXPORT' },
      }),
      FIXED_NOW
    );

    const exported = repo.exportJson(saved, false);
    expect(exported).not.toContain('SECRET_KEY_DO_NOT_EXPORT');

    const imported = repo.importJson(exported, FIXED_NOW + 5000);
    expect(imported.interests).toHaveLength(saved.interests.length);
    expect(imported.discovery.youtubeApiKey).toBe('');
  });

  it('supports reset and complete local data deletion', async () => {
    const repo = new StateRepository(createMemoryBackend());
    await repo.update(
      (s) => ({ ...s, interests: createRealisticInterests(FIXED_NOW) }),
      FIXED_NOW
    );
    const reset = await repo.reset(FIXED_NOW + 1000);
    expect(reset.interests).toEqual([]);

    await repo.deleteAll();
    const afterDelete = await repo.load(FIXED_NOW + 2000);
    expect(afterDelete.interests).toEqual([]);
  });
});
