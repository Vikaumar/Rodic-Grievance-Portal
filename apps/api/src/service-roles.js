const serviceRoles = ["monolith", "auth", "grievance", "notifications", "sla"];

function isOwnedPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function serviceOwnsPath(role, requestTarget, method = "GET") {
  if (role === "monolith") return true;
  const pathname = String(requestTarget).split("?")[0];
  const verb = method.toUpperCase();

  if (pathname === "/api/health") return true;

  if (role === "auth") {
    return pathname === "/api/auth/login" && verb === "POST"
      || pathname === "/api/auth/me" && verb === "GET"
      || pathname === "/api/admin/users" && ["GET", "POST"].includes(verb);
  }

  if (role === "notifications") {
    return isOwnedPrefix(pathname, "/api/notifications");
  }

  if (role === "grievance") {
    return isOwnedPrefix(pathname, "/api/grievances")
      || pathname === "/api/dashboard"
      || ["/api/admin/holidays", "/api/admin/routing", "/api/admin/packages", "/api/admin/test-clock"]
        .some((prefix) => isOwnedPrefix(pathname, prefix));
  }

  return false;
}

export {
  serviceOwnsPath,
  serviceRoles
};
