export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/**
 * Standard status-to-tone mapper so status badges look identical across every portal.
 */
export function getStatusBadgeTone(status?: string | null): BadgeTone {
  const s = (status || '').trim().toLowerCase();
  if (['paid', 'approved', 'active', 'present', 'completed', 'verified', 'passed', 'commit'].includes(s)) return 'success';
  if (['pending', 'partial', 'late', 'grace', 'on_plan', 'trial', 'in_progress'].includes(s)) return 'warning';
  if (['overdue', 'unpaid', 'rejected', 'suspended', 'deleted', 'failed', 'absent', 'cancelled', 'breached'].includes(s)) return 'danger';
  if (['info', 'open', 'new', 'upcoming'].includes(s)) return 'info';
  return 'neutral';
}

