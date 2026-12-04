import mongoose from "mongoose";
function isOfficer(role) {
  return role === "officer_l1" || role === "officer_l2" || role === "officer_l3" || role === "admin";
}
function canAccessGrievance(user, companyId, currentOfficerId) {
  if (user.role === "admin") return true;
  if (isOfficer(user.role)) return user.id === currentOfficerId;
  return user.companyId === companyId;
}
function toClientGrievance(grievance, user) {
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
function visibleAuditFilter(user) {
  return isOfficer(user.role) ? {} : {
    action: { $ne: "internal_note_added" },
    field: { $nin: ["internalNotes", "currentOfficerId", "routingSnapshot", "companyId"] }
  };
}
function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    companyId: user.companyId ?? void 0,
    packageIds: user.packageIds
  };
}
function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(value);
}
export {
  canAccessGrievance,
  isObjectId,
  isOfficer,
  serializeUser,
  toClientGrievance,
  visibleAuditFilter
};
