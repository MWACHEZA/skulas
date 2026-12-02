import crypto from 'crypto';
import { Router, Request } from 'express';
import prisma from '../lib/prisma';

const router = Router();

// Webhook verification for Meta WhatsApp Cloud API
router.get('/whatsapp', (req, res) => {
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (!verifyToken) {
    return res.status(503).send('WhatsApp webhook verify token not configured');
  }

  const mode = req.query['hub.mode'];
  const token = String(req.query['hub.verify_token'] || '');
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token) {
    const a = Buffer.from(token, 'utf8');
    const b = Buffer.from(verifyToken, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return res.status(200).send(challenge);
    }
    return res.sendStatus(403);
  }
  return res.sendStatus(400);
});

// Webhook event receiver (X-Hub-Signature-256 verified against raw body)
router.post('/whatsapp', async (req: Request & { rawBody?: Buffer }, res) => {
  try {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    const sigHeader = String(req.headers['x-hub-signature-256'] || '').trim();
    if (!appSecret || !sigHeader.startsWith('sha256=') || !req.rawBody) {
      return res.sendStatus(403);
    }

    const expectedSig = 'sha256=' + crypto.createHmac('sha256', appSecret).update(req.rawBody).digest('hex');
    const a = Buffer.from(expectedSig, 'utf8');
    const b = Buffer.from(sigHeader, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.sendStatus(403);
    }

    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
      for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
          if (change.field === 'messages') {
            const value = change.value;

            // Handle statuses (delivery, read, failed)
            if (value.statuses && value.statuses.length > 0) {
              for (const status of value.statuses) {
                const wamid = status.id; // WhatsApp Message ID
                const messageStatus = status.status; // sent, delivered, read, failed
                let errorDetails = null;

                if (status.errors && status.errors.length > 0) {
                  errorDetails = status.errors.map((e: any) => e.title || e.message || e.code).join(', ');
                }

                // Update CommunicationLog by providerMsgId
                // We use updateMany because providerMsgId might not be unique (though in practice it is), 
                // and we might not have the schoolId context in a webhook request.
                await prisma.communicationLog.updateMany({
                  where: { providerMsgId: wamid },
                  data: { 
                    status: messageStatus === 'failed' ? 'Failed' : 
                            messageStatus === 'read' ? 'Read' : 
                            messageStatus === 'delivered' ? 'Delivered' : 'Sent',
                    errorDetails: errorDetails || undefined
                  }
                });
              }
            }
          }
        }
      }
      res.status(200).send('EVENT_RECEIVED');
    } else {
      res.sendStatus(404);
    }
  } catch (error) {
    console.error('Webhook processing error:', error);
    res.sendStatus(500);
  }
});

export default router;
