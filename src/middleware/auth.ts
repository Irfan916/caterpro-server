import { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify, errors } from 'jose';
import { User, ROLES, Role } from '../models/User';

export interface AuthUser {
  id?: string;
  email: string;
  name?: string;
  image?: string | null;
  role: Role;
  isActive: boolean;
  phone?: string;
  address?: string;
  businessName?: string;
  businessDescription?: string;
  businessImage?: string;
  contactNumber?: string;
  businessAddress?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

const getJwks = () => {
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL((process.env.JWKS_URL as string).trim()));
  }
  return jwks;
};

/**
 * Verify the BetterAuth JWT against the client's JWKS endpoint, then load the
 * user from MongoDB by email. Role and isActive always come from the database,
 * never from token claims, so admin role changes / deactivation apply
 * immediately. Returns the AuthUser, or throws an { status, message }.
 */
const authenticate = async (req: AuthRequest): Promise<AuthUser> => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) {
    throw { status: 401, message: 'Unauthorized: No token provided' };
  }

  let payload: Record<string, unknown>;
  try {
    const issuer = (process.env.AUTH_ISSUER as string).trim().replace(/\/$/, '');
    // BetterAuth signs with the issuer/audience set to its base URL
    const verified = await jwtVerify(token, getJwks(), { issuer, audience: issuer });
    payload = verified.payload as Record<string, unknown>;
  } catch (error) {
    if (error instanceof errors.JWTExpired) {
      throw { status: 401, message: 'Unauthorized: Token expired' };
    }
    console.error('JWT verification failed:', error);
    throw { status: 401, message: 'Unauthorized: Invalid token' };
  }

  if (typeof payload.email !== 'string' || !payload.email) {
    throw { status: 401, message: 'Unauthorized: Invalid token payload' };
  }

  const dbUser: any = await User.findOne({ email: payload.email }).lean();
  if (!dbUser) {
    throw { status: 401, message: 'Unauthorized: User not found' };
  }

  return {
    id: dbUser._id
      ? String(dbUser._id)
      : typeof payload.id === 'string'
        ? payload.id
        : (payload.sub as string | undefined),
    email: dbUser.email ?? payload.email,
    name: dbUser.name ?? (typeof payload.name === 'string' ? payload.name : undefined),
    image: dbUser.image ?? (typeof payload.image === 'string' ? payload.image : null),
    role: ROLES.includes(dbUser.role) ? dbUser.role : 'customer',
    isActive: dbUser.isActive !== false,
    phone: dbUser.phone ?? '',
    address: dbUser.address ?? '',
    businessName: dbUser.businessName ?? '',
    businessDescription: dbUser.businessDescription ?? '',
    businessImage: dbUser.businessImage ?? '',
    contactNumber: dbUser.contactNumber ?? '',
    businessAddress: dbUser.businessAddress ?? '',
  };
};

export const verifyToken = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    req.user = await authenticate(req);
    next();
  } catch (error: any) {
    return res.status(error?.status ?? 401).json({ message: error?.message ?? 'Unauthorized' });
  }
};

/** Like verifyToken, but anonymous/invalid tokens simply continue without a user. */
export const optionalToken = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    req.user = await authenticate(req);
  } catch {
    req.user = undefined;
  }
  next();
};

const requireRole = (role: Role, label: string) =>
  (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized: No token provided' });
    }
    if (req.user.role !== role) {
      return res.status(403).json({ message: `Forbidden: ${label} access only` });
    }
    next();
  };

export const verifyCustomer = requireRole('customer', 'Customer');
export const verifyAdmin = requireRole('admin', 'Admin');

/** Managers only, and a deactivated manager is blocked even with a valid token. */
export const verifyManager = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Unauthorized: No token provided' });
  }
  if (req.user.role !== 'manager') {
    return res.status(403).json({ message: 'Forbidden: Manager access only' });
  }
  if (req.user.isActive === false) {
    return res
      .status(403)
      .json({ message: 'Forbidden: Your manager account has been deactivated by the admin' });
  }
  next();
};
