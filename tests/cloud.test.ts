// Cloud save sync against a fake claude.ai db (the real one only exists inside a published page).
import { describe, it, expect, beforeEach, vi } from 'vitest';

function fakeClaude(stored: Record<string, unknown> | null, fromCache = false) {
  const writes: Record<string, unknown>[] = [];
  const ref = {
    get: async () => ({ exists: !!stored, data: () => stored ?? undefined, metadata: { fromCache } }),
    set: async (v: Record<string, unknown>) => { writes.push(v); stored = v; },
  };
  const claude = { use: async (n: string) => (n === 'db' ? { doc: (p: string) => { expect(p).toMatch(/^data\/users\/u1\/save$/); return ref; } } : n === 'user' ? { id: async () => 'u1' } : null) };
  return { claude, writes };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  const g = globalThis as Record<string, unknown>;
  g.window = globalThis;
  g.addEventListener = () => {};
  const mem: Record<string, string> = {};
  g.localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
});

describe('cloud save', () => {
  it('adopts a newer cloud save into the live save object', async () => {
    const cloudSave = { version: 1, settings: {}, career: null, drills: { serve: { best: 99, history: [] } }, quickPlayed: 7, savedAt: Date.now() + 1000 };
    const { claude, writes } = fakeClaude({ json: JSON.stringify(cloudSave), savedAt: cloudSave.savedAt });
    (globalThis as Record<string, unknown>).claude = claude;
    const state = await import('../src/game/state');
    const live = state.save;
    const { initCloudSave } = await import('../src/game/cloud');
    let adopted = 0;
    await initCloudSave(() => adopted++);
    expect(adopted).toBe(1);
    expect(state.save).toBe(live);             // same object: screens keep working
    expect(live.quickPlayed).toBe(7);
    expect(live.settings.assists).toBeDefined(); // missing settings are filled with defaults
    expect(writes.length).toBe(0);
  });

  it('pushes local progress after a save, debounced, as a JSON string', async () => {
    const { claude, writes } = fakeClaude(null, false);
    (globalThis as Record<string, unknown>).claude = claude;
    const state = await import('../src/game/state');
    const { initCloudSave } = await import('../src/game/cloud');
    await initCloudSave(() => { throw new Error('nothing to adopt'); });
    state.save.quickPlayed = 3; state.persist();
    state.save.quickPlayed = 4; state.persist();
    expect(writes.length).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(writes.length).toBe(1);
    expect(JSON.parse(writes[0].json as string).quickPlayed).toBe(4);
  });

  it('does nothing outside claude.ai', async () => {
    delete (globalThis as Record<string, unknown>).claude;
    const { initCloudSave, cloudStatus } = await import('../src/game/cloud');
    await initCloudSave(() => {});
    expect(cloudStatus()).toBe('off');
  });
});
