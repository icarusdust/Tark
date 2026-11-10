declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string; name: string };
      companyId?: string;
      role?: import('@smartbills/shared').Role;
    }
  }
}

export {};
