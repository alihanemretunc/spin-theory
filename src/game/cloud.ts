// Cloud save: when the game runs as a claude.ai page, the save is mirrored to the player's private storage there,
// so a career survives cleared browser data and follows the player to other computers. Everywhere else
// (desktop window, dev server) `window.claude` is absent and this does nothing.
import { save, adoptSave, onSaveWritten, SaveData } from './state';

type Snap = { exists: boolean; data(): Record<string, unknown> | undefined; metadata?: { fromCache?: boolean } };
type DocRef = { get(): Promise<Snap>; set(v: Record<string, unknown>): Promise<void> };

export type CloudStatus = 'off' | 'connecting' | 'synced' | 'error';
let status: CloudStatus = 'off';
export const cloudStatus = () => status;

/** Starts syncing. `onAdopted` runs when a newer save from the cloud replaced the local one. */
export async function initCloudSave(onAdopted: () => void): Promise<void> {
  const cl = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
  if (!cl?.use) return;
  status = 'connecting';
  try {
    const [db, user] = await Promise.all([cl.use('db'), cl.use('user')]) as [{ doc(p: string): DocRef } | null, { id(): Promise<string> } | null];
    if (!db || !user) { status = 'off'; return; }
    const id = await user.id();
    const ref = db.doc(`data/users/${id}/save`);

    // one write at a time; the newest save wins
    let busy = false, pending: SaveData | null = null;
    const push = async (d: SaveData) => {
      if (busy) { pending = d; return; }
      busy = true;
      try { await ref.set({ json: JSON.stringify(d), savedAt: d.savedAt ?? Date.now(), v: 1 }); status = 'synced'; }
      catch { status = 'error'; }
      busy = false;
      if (pending) { const p = pending; pending = null; void push(p); }
    };
    let timer = 0;
    const schedule = (d: SaveData) => { clearTimeout(timer); timer = window.setTimeout(() => void push(d), 1500); };

    const snap = await ref.get();
    const remote = snap.exists ? snap.data() : undefined;
    const remoteAt = Number(remote?.savedAt ?? 0);
    const localAt = save.savedAt ?? 0;
    if (remote && typeof remote.json === 'string' && remoteAt > localAt) {
      adoptSave(JSON.parse(remote.json) as SaveData);
      onAdopted();
    } else if (localAt > remoteAt && (snap.exists || snap.metadata?.fromCache === false)) {
      // only push when we know what is stored: a cached "nothing" may hide a save made on another computer
      void push(save);
    }
    status = 'synced';
    onSaveWritten(schedule);
    addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); void push(save); } });
  } catch {
    status = 'error';
  }
}
