import nodemailer from 'nodemailer';
import prisma from '../lib/prisma';
import { NotificationService } from '../services/notifications';
import { generateLetterOfDemandPdf } from '../utils/letterOfDemandPdf';

export class NotificationWorker {
  private isRunning = false;
  private isProcessing = false;
  private intervalId?: NodeJS.Timeout;

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    
    // Run every 60 seconds to process the queue
    this.intervalId = setInterval(() => {
      if (this.isProcessing) return;
      this.processQueue().catch(err => {
        if (err?.code === 'P1001') {
          console.warn('[NotificationWorker] Database busy/unreachable, will retry next minute.');
        } else {
          console.error('Error in NotificationWorker processQueue:', err);
        }
      });
    }, 60000);
    
    console.log('Notification Worker started.');
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
    this.isRunning = false;
    console.log('Notification Worker stopped.');
  }

  private async processQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    try {
      await this.processQueueBatch();
    } finally {
      this.isProcessing = false;
    }
  }

  private async processQueueBatch() {
    // Fetch pending notifications that are due
    const limit = 25;
    const batch = await prisma.notificationQueue.findMany({
      where: {
        status: 'PENDING',
        nextAttempt: { lte: new Date() }
      },
      take: limit,
      orderBy: { createdAt: 'asc' }
    });

    if (batch.length === 0) return;

    // Process each notification sequentially
    for (const job of batch) {
      // Mark as PROCESSING
      await prisma.notificationQueue.update({
        where: { id: job.id },
        data: { status: 'PROCESSING' }
      });

      try {
        let providerMsgId: string | null = null;
        let finalStatus = 'COMPLETED';
        let errorDetails: string | null = null;

        if (job.type === 'WhatsApp') {
          // Fetch school settings for Official Meta WhatsApp Cloud API
          const settings = await prisma.schoolSetting.findFirst({ where: { schoolId: job.schoolId } });

          if (!job.recipientPhone) {
            throw new Error('Recipient phone number is missing.');
          }

          const payload = JSON.parse(job.payload || '{}');
          const to = job.recipientPhone.replace(/[^0-9]/g, '');

          if (process.env.MOCK_WHATSAPP === 'true') {
            await new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 300));
            console.log(`[MOCK WHATSAPP] Sent ${job.template || 'text'} to ${to}`);
            providerMsgId = `mock_wamid_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
          } else {
            if (!settings?.whatsappApiUrl || !settings?.whatsappAccessToken) {
              throw new Error('WhatsApp API settings not configured for this school.');
            }

            let preferredLanguage = "en";
            try {
              const parent = await prisma.parent.findFirst({ where: { phone: job.recipientPhone } });
              if (parent?.preferredLanguage) {
                preferredLanguage = parent.preferredLanguage;
              } else {
                const student = await prisma.student.findFirst({ where: { phone: job.recipientPhone } });
                if (student?.preferredLanguage) {
                  preferredLanguage = student.preferredLanguage;
                } else {
                  const user = await prisma.user.findFirst({ where: { phone: job.recipientPhone } });
                  if (user?.preferredLanguage) {
                    preferredLanguage = user.preferredLanguage;
                  }
                }
              }
            } catch (e) {
              console.error(`Failed to resolve language for ${job.recipientPhone}:`, e);
            }

            const metaPayload = {
              messaging_product: "whatsapp",
              to: to,
              type: "template",
              template: {
                name: job.template,
                language: { code: preferredLanguage },
                components: payload.components || []
              }
            };

            const response = await fetch(settings.whatsappApiUrl, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${settings.whatsappAccessToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify(metaPayload)
            });

            const data = await response.json() as any;
            if (!response.ok) {
              throw new Error(`Meta API Error: ${data.error?.message || JSON.stringify(data)}`);
            }
            providerMsgId = data.messages?.[0]?.id || null;
          }
        } else if (job.type === 'Email') {
          if (!job.recipientEmail) {
            throw new Error('Recipient email address is missing.');
          }

          const [schoolSetting, schoolRec, platformSetting] = await Promise.all([
            prisma.schoolSetting.findFirst({ where: { schoolId: job.schoolId } }),
            prisma.school.findUnique({ where: { id: job.schoolId }, select: { name: true } }),
            prisma.platformSetting.findUnique({ where: { id: 'default' } }).catch(() => null)
          ]);

          const smtpHost =
            schoolSetting?.smtpHost ||
            platformSetting?.smtpHost ||
            process.env.SMTP_HOST ||
            '';
          const smtpPort = Number(
            schoolSetting?.smtpPort ||
            platformSetting?.smtpPort ||
            process.env.SMTP_PORT ||
            587
          );
          const smtpUser =
            schoolSetting?.smtpEmail ||
            platformSetting?.smtpEmail ||
            process.env.SMTP_USER ||
            process.env.SMTP_EMAIL ||
            '';
          const smtpPass = String(
            schoolSetting?.smtpPassword ||
            platformSetting?.smtpPassword ||
            process.env.SMTP_PASS ||
            process.env.SMTP_PASSWORD ||
            ''
          ).replace(/\s+/g, '');
          // In nodemailer: port 465 uses implicit SSL (secure: true); port 587 uses STARTTLS (secure: false)
          const smtpSecure = smtpPort === 465;

          if (!smtpHost || !smtpUser || !smtpPass) {
            throw new Error('SMTP Email settings not configured for this school (set them in System Config → Gateways or backend/.env).');
          }

          const payload = JSON.parse(job.payload || '{}');
          const senderName = schoolRec?.name || schoolSetting?.systemName || 'ACADEX';
          const subject = String(payload.subject || `${senderName} Notification`);
          const textBody = String(payload.body || payload.message || '');

          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpSecure,
            auth: { user: smtpUser, pass: smtpPass }
          });

          // Generate & attach formal Letter of Demand PDF when requested on fee reminder emails
          const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
          if (payload.attachLetterOfDemand && job.studentId) {
            try {
              const pdf = await generateLetterOfDemandPdf({
                schoolId: job.schoolId,
                studentId: job.studentId,
                recipientName: payload.recipientName,
                fallbackBalance: payload.fallbackBalance
              });
              attachments.push({
                filename: pdf.filename,
                content: pdf.buffer,
                contentType: 'application/pdf'
              });
            } catch (pdfErr: any) {
              console.warn(`[NotificationWorker] Could not generate Letter of Demand PDF for student ${job.studentId}:`, pdfErr?.message || pdfErr);
            }
          }

          const info = await transporter.sendMail({
            from: `"${senderName}" <${smtpUser}>`,
            to: job.recipientEmail,
            subject,
            text: textBody,
            ...(attachments.length > 0 ? { attachments } : {})
          });

          providerMsgId = info.messageId || null;
          finalStatus = 'COMPLETED';
        } else {
          // SMS fallback (requires local SMS gateway integration; marked completed for now)
          finalStatus = 'COMPLETED';
        }

        // Success - update job and log
        await prisma.notificationQueue.update({
          where: { id: job.id },
          data: { status: finalStatus, updatedAt: new Date() }
        });

        // Add to communication log
        await NotificationService.logCommunication({
          schoolId: job.schoolId,
          senderId: job.senderId,
          studentId: job.studentId || undefined,
          type: job.type,
          description: `Template: ${job.template || 'Message'}`,
          status: 'Sent', // This will be updated by webhook later if applicable
          providerMsgId: providerMsgId || undefined
        });

      } catch (error: any) {
        const msg = String(error?.message || 'Unknown error');
        const isPermanentConfigError =
          msg.includes('not configured') ||
          msg.includes('is missing') ||
          /403|banned|rejected/i.test(msg);

        if (!isPermanentConfigError) {
          console.error(`Job ${job.id} failed:`, msg);
        }

        // Handle retries (skip retries for permanent configuration/missing-field errors)
        const maxRetries = isPermanentConfigError ? 0 : 3;
        if (job.retries < maxRetries) {
          // Exponential backoff (e.g. 1m, 5m, 15m)
          const backoffMinutes = Math.pow(5, job.retries);
          const nextAttempt = new Date();
          nextAttempt.setMinutes(nextAttempt.getMinutes() + backoffMinutes);

          await prisma.notificationQueue.update({
            where: { id: job.id },
            data: {
              status: 'PENDING',
              retries: job.retries + 1,
              nextAttempt,
              errorDetails: error.message
            }
          });
        } else {
          // Max retries exceeded
          await prisma.notificationQueue.update({
            where: { id: job.id },
            data: {
              status: 'FAILED',
              errorDetails: error.message
            }
          });

          // Log failure
          await NotificationService.logCommunication({
            schoolId: job.schoolId,
            senderId: job.senderId,
            studentId: job.studentId || undefined,
            type: job.type,
            description: `Template: ${job.template || 'Message'}`,
            status: 'Failed',
            errorDetails: error.message
          });
        }
      }
    }
  }
}

export const notificationWorker = new NotificationWorker();
