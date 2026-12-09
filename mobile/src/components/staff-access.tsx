import { Text, View } from "react-native";
import type { Role } from "@/lib/api";
import { T } from "@/lib/theme";
import { Chip, Label, Row } from "./ui";

export type StaffRole = Exclude<Role, "admin">;

/**
 * Role + branches. The first branch picked is the home branch (printed on their
 * jobs); tapping more adds branches they also work at. Managers supervise every
 * branch they are assigned.
 */
export function StaffAccess({ role, branchIds, branches, onRole, onBranches }: {
  role: StaffRole;
  branchIds: string[];
  branches: { id: string; name: string }[];
  onRole: (r: StaffRole) => void;
  onBranches: (ids: string[]) => void;
}) {
  const toggle = (id: string) => onBranches(branchIds.includes(id) ? branchIds.filter((x) => x !== id) : [...branchIds, id]);
  const makeHome = (id: string) => onBranches([id, ...branchIds.filter((x) => x !== id)]);
  return (
    <View style={{ gap: 10 }}>
      <Label>Role</Label>
      <Row wrap gap={8}>
        <Chip label="Specialist" icon="tool" selected={role === "technician"} onPress={() => onRole("technician")} />
        <Chip label="Front desk" icon="monitor" selected={role === "front_desk"} onPress={() => onRole("front_desk")} />
        <Chip label="Manager" icon="briefcase" selected={role === "manager"} onPress={() => onRole("manager")} />
      </Row>
      {role === "manager" && <Text style={T.small}>Managers see team workload, escalations, QA and the action log for their branches, and manage stock.</Text>}
      <Label>Branches</Label>
      <Row wrap gap={8}>
        {branches.map((b) => (
          <Chip key={b.id} label={branchIds[0] === b.id ? `${b.name} · home` : b.name} icon={branchIds.includes(b.id) ? "check" : undefined} selected={branchIds.includes(b.id)} onPress={() => toggle(b.id)} />
        ))}
      </Row>
      {branchIds.length > 1 && (
        <>
          <Text style={T.small}>Home branch:</Text>
          <Row wrap gap={8}>
            {branchIds.map((id) => (
              <Chip key={id} label={branches.find((b) => b.id === id)?.name ?? "—"} selected={branchIds[0] === id} onPress={() => makeHome(id)} />
            ))}
          </Row>
        </>
      )}
    </View>
  );
}
