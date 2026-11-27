// Live feed of the public summaries (P2), shared by embed.html and
// screen.html. Reads only the public collection, which is all the
// security rules allow a visitor to read.

import { db, collection, onSnapshot } from './firebase.js';
import { buildRows } from './core/public-view.js';

/**
 * Calls render with fresh rows whenever a summary changes, and every 30
 * seconds so "updated ... ago" and the stale flag keep moving.
 *
 * @param {(state: { rows: ReturnType<typeof buildRows>, live: boolean, error: string | null }) => void} render
 */
export function watchPublic(render) {
  let summaries = {};
  let live = false;
  let error = null;

  const draw = () => render({ rows: buildRows(summaries, Date.now()), live: live && navigator.onLine, error });

  onSnapshot(
    collection(db, 'public'),
    { includeMetadataChanges: true },
    (snap) => {
      summaries = {};
      for (const d of snap.docs) {
        const data = d.data();
        summaries[d.id] = {
          waiting: data.waiting,
          estWaitMins: data.estWaitMins,
          status: data.status,
          updatedAtMs: data.updatedAt?.toMillis?.(),
        };
      }
      live = !snap.metadata.fromCache;
      error = null;
      draw();
    },
    (err) => {
      live = false;
      error = err.code === 'permission-denied'
        ? 'The figures could not be loaded.'
        : 'The figures could not be loaded. Check your connection.';
      draw();
    },
  );

  window.addEventListener('online', draw);
  window.addEventListener('offline', draw);
  setInterval(draw, 30000);
  draw();
}
