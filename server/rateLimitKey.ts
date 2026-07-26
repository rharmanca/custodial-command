import { ipKeyGenerator } from 'express-rate-limit';

import type { Request } from 'express';

export function rateLimitKey(req: Request): string {
  const clientAddress = req.ip || req.socket?.remoteAddress;
  return clientAddress ? ipKeyGenerator(clientAddress) : 'anonymous';
}
