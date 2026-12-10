import { AuditLog } from '../models/index.js';

/**
 * Write one audit trail row. Never throws: a failed log line must not undo the work it describes.
 * action: Add | Draft | Update | Close | Cancel | Approve | Reject | Sign in | User change | Role change …
 * ref: what the screen links to, e.g. { kind: 'doc', type: 'salesOrder', id: 18900453 }
 */
export async function audit(req, action, document, what, ref, branch) {
  try {
    await AuditLog.create({
      at: new Date(),
      who: req?.user?.username || 'system',
      action, document, what, ref,
      branch: branch || undefined,
    });
  } catch (err) {
    console.error('[audit] could not write audit row:', err.message);
  }
}
