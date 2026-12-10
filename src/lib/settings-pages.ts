import { Building2, Printer, Smartphone, Users } from "lucide-react";

/** Settings sections. Plain module (not "use client") so server pages and the side menu can both read it. */
export const SETTINGS_PAGES = [
  { href: "/settings/branches", label: "Branches", hint: "Addresses, Job ID codes, invoice prefixes, printed terms", icon: Building2, admin: true },
  { href: "/settings/staff", label: "Staff & access", hint: "Logins, roles and which branches each person works at", icon: Users, admin: true },
  { href: "/settings/devices", label: "Device models", hint: "The one device list used by intake, inventory and job sheets", icon: Smartphone, admin: false },
  { href: "/settings/labels", label: "Label printing", hint: "Label sizes, sheet layout and what each label shows", icon: Printer, admin: false },
] as const;
