function isOwnedPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function serviceForPath(pathname) {
  if (isOwnedPrefix(pathname, "/api/auth") || pathname === "/api/admin/users") return "identity";
  if (isOwnedPrefix(pathname, "/api/notifications")) return "notifications";
  if (isOwnedPrefix(pathname, "/api/grievances")
    || pathname === "/api/dashboard"
    || isOwnedPrefix(pathname, "/api/admin")) return "grievance";
  return null;
}

export {
  serviceForPath
};
