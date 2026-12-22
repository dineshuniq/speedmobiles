import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

/**
 * Role-based access control shared by server and client.
 * Better Auth's admin plugin validates role values against this map.
 * Branch scoping (which branches a user may touch) is enforced in src/server/access.ts.
 */
const statement = {
  ...defaultStatements, // user: [create, list, set-role, ban, ...], session: [...]
  branch: ["create", "read", "update", "delete"],
  customer: ["create", "read", "update", "delete"],
  ticket: ["create", "read", "update", "delete", "assign", "update-status", "remark", "tag", "qa"],
  inventory: ["read", "manage"],
  team: ["supervise"],
} as const;

export const ac = createAccessControl(statement);

export const roles = {
  admin: ac.newRole({
    ...adminAc.statements,
    branch: ["create", "read", "update", "delete"],
    customer: ["create", "read", "update", "delete"],
    ticket: ["create", "read", "update", "delete", "assign", "update-status", "remark", "tag", "qa"],
    inventory: ["read", "manage"],
    team: ["supervise"],
  }),
  /** Branch manager: everything Front Desk can do, plus supervision of Front Desk + Technicians in their branch(es). */
  manager: ac.newRole({
    branch: ["read"],
    customer: ["create", "read", "update", "delete"],
    ticket: ["create", "read", "update", "assign", "update-status", "remark", "qa"],
    inventory: ["read", "manage"],
    team: ["supervise"],
  }),
  front_desk: ac.newRole({
    branch: ["read"],
    customer: ["create", "read", "update", "delete"],
    ticket: ["create", "read", "update", "assign", "update-status", "remark", "qa"],
    inventory: ["read", "manage"],
  }),
  technician: ac.newRole({
    branch: ["read"],
    customer: ["read"],
    ticket: ["read", "update-status", "remark", "tag"],
    inventory: ["read"],
  }),
};

export type Role = keyof typeof roles;

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrator",
  manager: "Branch Manager",
  front_desk: "Front Desk",
  technician: "Technician",
};

/** Where each role lands after sign-in. */
export const ROLE_HOME: Record<Role, string> = {
  admin: "/admin",
  manager: "/manage",
  front_desk: "/desk",
  technician: "/tech",
};

/** Roles that work the counter (intake, billing, QA, delivery). */
export const DESK_ROLES: Role[] = ["front_desk", "manager", "admin"];
/** Roles that work with stock: see it, add items, receive, import and move units between branches. */
export const STOCK_ROLES: Role[] = ["front_desk", "manager", "admin"];
/** Editing an item's details (every change is kept in its audit log, field by field). */
export const STOCK_EDIT_ROLES: Role[] = ["manager", "admin"];
/** Removing stock (write off, hide, delete) stays with the administrator. */
export const STOCK_ADMIN_ROLES: Role[] = ["admin"];
