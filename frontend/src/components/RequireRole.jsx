import { useAuth } from "../context/AuthContext";

export default function RequireRoles({
  roles = [],
  children,
  fallback = null,
}) {
  const { user } = useAuth;
  if (!user) return null;
  if (roles.length === 0 || roles.includes(user.roles)) return children;
  return fallback;
}
