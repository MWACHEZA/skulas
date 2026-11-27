import prisma from '../lib/prisma';
import { NotificationService } from './notifications';

/**
 * Clean interface for future hardware GPS trackers (e.g. Teltonika).
 * Do NOT implement hardware integration now — Level 1 (manual check-in)
 * and Level 2 (driver phone GPS while trip is active) satisfy Phase 4.
 */
export interface TrackerTelemetryPoint {
  vehicleId: string;
  latitude: number;
  longitude: number;
  speedKmh?: number;
  heading?: number;
  recordedAt: Date;
  source: 'DRIVER_PHONE' | 'HARDWARE_TRACKER';
}

export interface ITransportTrackerProvider {
  readonly providerName: string;
  getLatestPosition(vehicleId: string): Promise<TrackerTelemetryPoint | null>;
  isOnline(vehicleId: string): Promise<boolean>;
}

/**
 * Sends a transport SMS via the existing NotificationService while enforcing
 * a per-student per-term SMS cap (default 10) and tracking usage per school for billing.
 */
export async function sendTransportSmsWithCap(params: {
  schoolId: string;
  studentId: string;
  senderId: string;
  recipientPhone?: string | null;
  message: string;
  urgent: boolean;
  termId?: string;
  year?: number;
  capPerTerm?: number;
}): Promise<{ sent: boolean; reason?: string; smsCount: number }> {
  const {
    schoolId,
    studentId,
    senderId,
    recipientPhone,
    message,
    urgent,
    termId = 'term_1',
    year = new Date().getFullYear(),
    capPerTerm = 10
  } = params;

  if (!recipientPhone) {
    return { sent: false, reason: 'NO_PHONE', smsCount: 0 };
  }

  const usage = await prisma.transportSmsUsage.upsert({
    where: { schoolId_studentId_termId_year: { schoolId, studentId, termId, year } },
    update: {},
    create: { schoolId, studentId, termId, year, smsCount: 0 }
  });

  // Always allow urgent safety SMS (DELAY, NO_COLLECTOR, DID_NOT_BOARD) even over cap,
  // while capping non-urgent routine SMS at capPerTerm (default 10)
  if (!urgent && usage.smsCount >= capPerTerm) {
    return { sent: false, reason: 'CAP_REACHED', smsCount: usage.smsCount };
  }

  await NotificationService.sendSms(recipientPhone, message, schoolId, senderId);
  const updated = await prisma.transportSmsUsage.update({
    where: { id: usage.id },
    data: { smsCount: { increment: 1 } }
  });

  return { sent: true, smsCount: updated.smsCount };
}

