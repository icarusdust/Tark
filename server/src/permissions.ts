import type { NextFunction, Request, Response } from 'express';
import { can, type Permission } from '@smartbills/shared';
import { HttpError } from './http.ts';
import './types.ts';

const DENIED: Record<Permission, string> = {
  'invoices.write': 'You have view-only access to this company.',
  'company.edit': 'Only the owner or an admin can change company details.',
  'team.manage': 'Only the owner or an admin can manage the team.',
  'company.delete': 'Only the owner can delete the company.',
};

export const allow = (p: Permission) => (req: Request, _res: Response, next: NextFunction) => {
  if (!can(req.role, p)) throw new HttpError(403, DENIED[p]);
  next();
};

// reads are open to all members
export const writesNeed = (p: Permission) => (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  return allow(p)(req, res, next);
};
