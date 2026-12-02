import prisma from '../lib/prisma';

export interface CommunicationLadderConfig {
  enabled?: boolean;
  alwaysEmailAndPortal?: boolean;
  whatsappPrimary?: boolean;
  smsFallbackOnly?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string; // e.g. '19:00'
  quietHoursEnd?: string;   // e.g. '08:00'
  batchDailyAt?: string;    // e.g. '08:00'
  smsMonthlyCap?: number;   // default 500
  whatsappMonthlyCap?: number; // default 2000
  whatsappPhoneNumberId?: string;
  whatsappBusinessAccountId?: string;
}

function resolveNextAllowedSendTime(now: Date, quietStart = '19:00', quietEnd = '08:00'): Date {
  const [startH, startM] = quietStart.split(':').map(n => Number(n) || 0);
  const [endH, endM] = quietEnd.split(':').map(n => Number(n) || 0);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  // Quiet hours typically span overnight (e.g. 19:00 -> 08:00)
  const isQuiet =
    startMinutes > endMinutes
      ? currentMinutes >= startMinutes || currentMinutes < endMinutes
      : currentMinutes >= startMinutes && currentMinutes < endMinutes;

  if (!isQuiet) return now;

  const next = new Date(now);
  if (currentMinutes >= startMinutes && startMinutes > endMinutes) {
    next.setDate(next.getDate() + 1);
  }
  next.setHours(endH, endM, 0, 0);
  return next;
}

export class NotificationService {
  /**
   * Enqueue a notification to be sent by the worker, respecting school Monthly Caps & Quiet Hours.
   */
  static async enqueue(data: {
    type: 'WhatsApp' | 'Email' | 'SMS';
    schoolId: string;
    senderId: string;
    studentId?: string;
    recipientPhone?: string;
    recipientEmail?: string;
    template?: string;
    payload: any;
    isEmergency?: boolean;
  }) {
    let nextAttempt = new Date();

    if (data.schoolId && data.schoolId !== 'system' && !data.isEmergency) {
      try {
        const school = await prisma.school.findUnique({
          where: { id: data.schoolId },
          select: { settings: true }
        });
        const settingsJson = (school?.settings as Record<string, any>) || {};
        const ladder: CommunicationLadderConfig = settingsJson.communicationLadder || {};

        // 1. Enforce Monthly Budget Caps (SMS / WhatsApp)
        if (data.type === 'SMS' || data.type === 'WhatsApp') {
          const cap =
            data.type === 'SMS'
              ? Number(ladder.smsMonthlyCap ?? 500)
              : Number(ladder.whatsappMonthlyCap ?? 2000);
          if (cap > 0) {
            const startOfMonth = new Date(nextAttempt.getFullYear(), nextAttempt.getMonth(), 1);
            const sentThisMonth = await prisma.notificationQueue.count({
              where: { schoolId: data.schoolId, type: data.type, createdAt: { gte: startOfMonth } }
            });
            if (sentThisMonth >= cap) {
              await this.logCommunication({
                schoolId: data.schoolId,
                senderId: data.senderId,
                studentId: data.studentId,
                type: data.type,
                description: `Monthly ${data.type} cap reached (${sentThisMonth}/${cap}). Blocked to prevent surprise billing.`,
                status: 'CAP_EXCEEDED'
              });
              return prisma.notificationQueue.create({
                data: {
                  type: data.type,
                  schoolId: data.schoolId,
                  senderId: data.senderId,
                  studentId: data.studentId,
                  recipientPhone: data.recipientPhone,
                  recipientEmail: data.recipientEmail,
                  template: data.template,
                  payload: JSON.stringify(data.payload),
                  status: 'CAP_EXCEEDED',
                  retries: 0,
                  nextAttempt
                }
              });
            }
          }
        }

        // 2. Enforce Quiet Hours (e.g. 19:00 -> 08:00 next morning)
        if (ladder.quietHoursEnabled !== false && (data.type === 'WhatsApp' || data.type === 'SMS')) {
          nextAttempt = resolveNextAllowedSendTime(
            nextAttempt,
            ladder.quietHoursStart || '19:00',
            ladder.quietHoursEnd || '08:00'
          );
        }
      } catch {
        // Proceed with immediate enqueue if settings check fails
      }
    }

    return prisma.notificationQueue.create({
      data: {
        type: data.type,
        schoolId: data.schoolId,
        senderId: data.senderId,
        studentId: data.studentId,
        recipientPhone: data.recipientPhone,
        recipientEmail: data.recipientEmail,
        template: data.template,
        payload: JSON.stringify(data.payload),
        status: 'PENDING',
        retries: 0,
        nextAttempt
      }
    });
  }

  /**
   * Cost-Saving Zimbabwe Communication Ladder:
   * 1. Email (almost free, best for receipts/statements/attachments)
   * 2. WhatsApp Business Cloud API (primary mobile channel when opted-in)
   * 3. SMS (fallback ONLY when no WhatsApp, opted-out, or Emergency — kept under 160 chars)
   */
  static async dispatchWithCostLadder(params: {
    schoolId: string;
    senderId: string;
    studentId?: string;
    recipientEmail?: string | null;
    recipientPhone?: string | null;
    whatsappOptIn?: boolean;
    isEmergency?: boolean;
    emailSubject?: string;
    emailBody?: string;
    emailMeta?: Record<string, any>;
    whatsappTemplate?: string;
    whatsappVariables?: string[];
    smsFallbackText?: string;
  }) {
    const results: Record<string, boolean> = { email: false, whatsapp: false, sms: false };

    // Step 1: Always Email if available (free / low cost)
    if (params.recipientEmail && params.emailSubject && params.emailBody) {
      const queued = await this.enqueue({
        type: 'Email',
        schoolId: params.schoolId,
        senderId: params.senderId,
        studentId: params.studentId,
        recipientEmail: params.recipientEmail,
        payload: {
          subject: params.emailSubject,
          body: params.emailBody,
          ...(params.emailMeta || {})
        },
        isEmergency: params.isEmergency
      });
      results.email = Boolean(queued);
    }

    // Step 2: WhatsApp primary if opted-in, phone exists, AND official Meta Cloud API is configured (or MOCK_WHATSAPP=true)
    const schoolSetting = await prisma.schoolSetting.findFirst({
      where: { schoolId: params.schoolId },
      select: { whatsappApiUrl: true, whatsappAccessToken: true }
    });
    const isMetaConfigured = Boolean(schoolSetting?.whatsappApiUrl && schoolSetting?.whatsappAccessToken);
    const isWhatsAppConfigured = process.env.MOCK_WHATSAPP === 'true' || isMetaConfigured;

    const canWhatsApp = Boolean(isWhatsAppConfigured && params.recipientPhone && params.whatsappOptIn !== false);
    if (canWhatsApp && params.whatsappTemplate) {
      const queued = await this.enqueue({
        type: 'WhatsApp',
        schoolId: params.schoolId,
        senderId: params.senderId,
        studentId: params.studentId,
        recipientPhone: params.recipientPhone!,
        template: params.whatsappTemplate,
        payload: { template: params.whatsappTemplate, variables: params.whatsappVariables || [] },
        isEmergency: params.isEmergency
      });
      results.whatsapp = Boolean(queued && queued.status === 'PENDING');
    }

    // Step 3: SMS Fallback ONLY if no WhatsApp, WhatsApp blocked/unavailable, or Emergency
    if (params.recipientPhone && params.smsFallbackText && (!results.whatsapp || params.isEmergency)) {
      const shortSms = params.smsFallbackText.slice(0, 158); // Keep under 160 chars = 1 SMS charge
      const queued = await this.enqueue({
        type: 'SMS',
        schoolId: params.schoolId,
        senderId: params.senderId,
        studentId: params.studentId,
        recipientPhone: params.recipientPhone,
        payload: { message: shortSms },
        isEmergency: params.isEmergency
      });
      results.sms = Boolean(queued);
    }

    return results;
  }

  /**
   * Helper to send SMS directly or enqueue.
   */
  static async sendSms(recipientPhone: string, message: string, schoolId = 'system', senderId = 'system') {
    return this.enqueue({
      type: 'SMS',
      schoolId,
      senderId,
      recipientPhone,
      payload: { message: message.slice(0, 158) }
    }).catch(() => null);
  }

  /**
   * Directly insert into CommunicationLog
   */
  static async logCommunication(data: {
    schoolId: string;
    senderId: string;
    studentId?: string;
    type: string;
    description: string;
    status: string;
    providerMsgId?: string;
    errorDetails?: string;
  }) {
    try {
      let resolvedSenderId = data.senderId;
      const userExists =
        resolvedSenderId && resolvedSenderId !== 'system'
          ? await prisma.user.findUnique({ where: { id: resolvedSenderId }, select: { id: true } })
          : null;

      if (!userExists) {
        const fallbackUser = await prisma.user.findFirst({
          where: { ...(data.schoolId && data.schoolId !== 'system' ? { schoolId: data.schoolId } : {}) },
          select: { id: true }
        });
        if (fallbackUser) {
          resolvedSenderId = fallbackUser.id;
        } else {
          console.warn(`[NotificationService] Skipped CommunicationLog: no valid User found for senderId "${data.senderId}".`);
          return null;
        }
      }

      return await prisma.communicationLog.create({
        data: {
          ...data,
          senderId: resolvedSenderId
        }
      });
    } catch (err: any) {
      console.warn('[NotificationService] Failed to create CommunicationLog entry:', err.message);
      return null;
    }
  }
}
