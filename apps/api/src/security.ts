import type { Request } from 'express';
import mongoose from 'mongoose';
import { type Role, type UserDocument } from './models.js';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  companyId?: string;
  packageIds: string[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export function isOfficer(role: Role): boolean {
  return role === 'officer_l1' || role === 'officer_l2' || role === 'officer_l3' || role === 'admin';
}

export function canAccessGrievance(
  user: AuthenticatedUser,
  companyId: string,
  currentOfficerId: string
): boolean {
  if (user.role === 'admin') return true;
  if (isOfficer(user.role)) return user.id === currentOfficerId;
  return user.companyId === companyId;
}

export function toClientGrievance(grievance: Record<string, unknown>, user: AuthenticatedUser) {
  const copy = { ...grievance };
  if (!isOfficer(user.role)) {
    delete copy.internalNotes;
    delete copy.internalAttachments;
    delete copy.currentOfficerId;
    delete copy.routingSnapshot;
    delete copy.companyId;
  }
  return copy;
}

export function visibleAuditFilter(user: AuthenticatedUser): Record<string, unknown> {
  return isOfficer(user.role)
    ? {}
    : {
        action: { $ne: 'internal_note_added' },
        field: { $nin: ['internalNotes', 'currentOfficerId', 'routingSnapshot', 'companyId'] }
      };
}

export function serializeUser(user: UserDocument): AuthenticatedUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    companyId: user.companyId ?? undefined,
    packageIds: user.packageIds
  };
}

export function isObjectId(value: string): boolean {
  return mongoose.Types.ObjectId.isValid(value);
}
