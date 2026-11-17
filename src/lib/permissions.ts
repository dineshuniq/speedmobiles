import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

/**
 * Role-based access control shared by server and client.
 * Better Auth's admin plugin validates role values against this map.
 */
const statement = {
  ...defaultStatements, // user: [create, list, set-role, ban, ...], session: [...]
  branch: ["create", "read", "update", "delete"],
  customer: ["create", "read", "update", "delete"],
  ticket: ["create", "read", "update", "delete", "assign", "update-status", "remark", "tag"],
} as const;

export const ac = createAccessControl(statement);

export const roles = {
  admin: ac.newRole({
    ...adminAc.statements,
    branch: ["create", "read", "update", "delete"],
    customer: ["create", "read", "update", "delete"],
    ticket: ["create", "read", "update", "delete", "assign", "update-status", "remark", "tag"],
  }),
  front_desk: ac.newRole({
    branch: ["read"],
    customer: ["create", "read", "update", "delete"],
    ticket: ["create", "read", "update", "assign", "update-status", "remark"],
  }),
  technician: ac.newRole({
    branch: ["read"],
    customer: ["read"],
    ticket: ["read", "update-status", "remark", "tag"],
  }),
};

export type Role = keyof typeof roles;

/** Where each role lands after sign-in. */
export const ROLE_HOME: Record<Role, string> = {
  admin: "/admin",
  front_desk: "/desk",
  technician: "/tech",
};
