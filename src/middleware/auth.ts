import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  requestedBusinessId?: string;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || '',
      typeof decodedToken.name === 'string' ? decodedToken.name : ''
    );

    const bizHeader = req.headers['x-business-id'];
    if (typeof bizHeader === 'string' && bizHeader.trim().length > 0) {
      req.requestedBusinessId = bizHeader.trim().slice(0, 64);
    }

    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};
