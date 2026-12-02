import { Router } from 'express';
import { getSantaResponse } from '../services/ai';
import { tenantContext, TenantRequest } from '../middleware/tenant';
import { aiLimiter } from '../middleware/rate-limit';
import prisma from '../lib/prisma';

const router = Router();

const MAX_MESSAGE_LEN = 1000;
const MAX_HISTORY_ITEMS = 10;

/**
 * @route   POST /api/chat/santa
 * @desc    Chat with Santa (Public or Authenticated, rate-limited & length-bounded)
 */
router.post('/santa', aiLimiter, tenantContext, async (req: TenantRequest, res) => {
  const { message, history, schoolCode } = req.body || {};
  const targetCode = typeof schoolCode === 'string' && schoolCode.trim()
    ? schoolCode.trim()
    : req.tenantCode;

  if (!targetCode) {
    return res.status(400).json({ error: 'School code is required' });
  }

  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Message is required' });
  }

  const sanitizedMessage = message.trim().slice(0, MAX_MESSAGE_LEN);
  const safeHistory = Array.isArray(history)
    ? history
        .slice(-MAX_HISTORY_ITEMS)
        .filter((h: any) => h && typeof h === 'object' && typeof h.content === 'string')
        .map((h: any) => ({
          role: (h.role === 'assistant' || h.role === 'model' ? 'assistant' : 'user') as 'user' | 'assistant',
          content: String(h.content).slice(0, MAX_MESSAGE_LEN),
        }))
    : [];

  try {
    const school = await prisma.school.findUnique({
      where: { code: targetCode },
      select: { id: true },
    });

    if (!school) return res.status(404).json({ error: 'School not found' });

    const result = await getSantaResponse(school.id, sanitizedMessage, safeHistory);
    res.json(result);
  } catch (error: any) {
    console.error('Santa Error:', error);
    res.status(500).json({ error: 'Santa is currently offline. Please try again later.' });
  }
});

export default router;
