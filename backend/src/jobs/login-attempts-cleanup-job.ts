import { cleanupOldLoginAttempts, RETENTION_DAYS } from '../services/login-security.service';

const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // Once per day

/**
 * In-process daily cleanup worker matching ACADEX's existing job worker pattern.
 * Purges login_attempts older than 90 days.
 */
export class LoginAttemptsCleanupWorker {
  private timer?: NodeJS.Timeout;
  private isRunning = false;

  async runCleanup(): Promise<number> {
    try {
      const deleted = await cleanupOldLoginAttempts(RETENTION_DAYS);
      if (deleted > 0) {
        console.log(`[LoginAttemptsCleanup] Deleted ${deleted} records older than ${RETENTION_DAYS} days.`);
      }
      return deleted;
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (err?.code === 'P1001' || err?.errorCode === 'P1001' || msg.includes("Can't reach database server")) {
        console.warn('[LoginAttemptsCleanup] Database busy/unreachable, will retry on next cycle.');
      } else {
        console.error('[LoginAttemptsCleanup] Error pruning old login_attempts:', msg || err);
      }
      return 0;
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;

    // Run once 10s after startup (once Prisma pool is warm), then once every 24 hours.
    const initialTimer = setTimeout(() => {
      void this.runCleanup();
    }, 10000);
    if (typeof initialTimer.unref === 'function') {
      initialTimer.unref();
    }
    this.timer = setInterval(() => {
      void this.runCleanup();
    }, CLEANUP_INTERVAL_MS);

    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }

    console.log(`[LoginAttemptsCleanup] Worker started (retention: ${RETENTION_DAYS} days).`);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    this.isRunning = false;
  }
}

export const loginAttemptsCleanupWorker = new LoginAttemptsCleanupWorker();

