import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { useToast } from "@/components/toast";
import { Button, Card, Chip, KeyboardAvoid, Label, Row } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { success } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";

const COLUMNS = "category,brand,device,model,name,grade,sku,location,cost_price,sell_price,reorder_level,quantity,batch_no,product_codes,supplier,purchase_date,warranty_months,branch";
type Result = { ok: boolean; message: string; created: number; updated: number; units: number; errors: { row: number; message: string }[] };

/** RFC 4180-ish CSV: quoted fields, doubled quotes, comma or semicolon separators. */
function parseCsv(text: string): string[][] {
  const sep = (text.split("\n")[0].match(/;/g)?.length ?? 0) > (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

/**
 * Bulk import on the phone: paste CSV (e.g. copied from a spreadsheet saved as CSV).
 * Excel files are imported on the web, which reads .xlsx directly.
 */
export default function ImportScreen() {
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState("");
  const [branchId, setBranchId] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const branches = useQuery({ queryKey: ["branches-active"], queryFn: () => api<{ id: string; name: string }[]>("branches") });

  const rows = useMemo(() => {
    const grid = parseCsv(text.trim());
    if (grid.length < 2) return [];
    const head = grid[0].map((h) => h.trim());
    return grid.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
  }, [text]);

  const run = useMutation({
    mutationFn: () => api<Result>("inventory/import", { body: { rows, branchId } }),
    onSuccess: (r) => {
      success();
      setResult(r);
      toast({ text: r.message, tone: "ok" });
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: ["home"] });
    },
    onError: (e) => {
      const errs = e instanceof ApiError && Array.isArray(e.errors) ? (e.errors as unknown as Result["errors"]) : [];
      setResult({ ok: false, message: e instanceof Error ? e.message : "Import failed.", created: 0, updated: 0, units: 0, errors: errs });
    },
  });

  return (
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 760, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text style={T.body}>Paste CSV with a header row. Columns (any order, only name and category required):</Text>
      <Text selectable style={[T.mono, { fontSize: 12, padding: 10, borderRadius: R.sm, backgroundColor: "#ECECE9" }]}>
        {COLUMNS}
      </Text>
      <Text style={T.small}>Product codes: separate several with “|”. Rows with a quantity need a batch_no. Excel files: use Import on the web.</Text>
      <TextInput
        value={text}
        onChangeText={(v) => {
          setText(v);
          setResult(null);
        }}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={"category,device,name,quantity,batch_no\nDisplay,iPhone 13,iPhone 13 OLED,5,B2026-12"}
        placeholderTextColor={C.subtle}
        style={{ minHeight: 180, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.md, padding: 12, fontSize: 13.5, color: C.ink, backgroundColor: C.surface, textAlignVertical: "top" }}
      />
      {(branches.data?.length ?? 0) > 1 && (
        <>
          <Label>Branch for rows without a “branch” column</Label>
          <Row wrap gap={8}>
            {branches.data?.map((b) => (
              <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => setBranchId(b.id)} />
            ))}
          </Row>
        </>
      )}
      {rows.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Text style={T.bodyStrong}>{rows.length} {rows.length === 1 ? "row" : "rows"} ready</Text>
          {rows.slice(0, 5).map((r, i) => (
            <Text key={i} style={T.small} numberOfLines={1}>
              {[r.category, r.device || r.model, r.name, r.quantity && `× ${r.quantity}`].filter(Boolean).join(" · ")}
            </Text>
          ))}
          {rows.length > 5 && <Text style={T.small}>…and {rows.length - 5} more</Text>}
        </Card>
      )}
      <Button
        title={rows.length ? `Import ${rows.length} ${rows.length === 1 ? "row" : "rows"}` : "Import"}
        icon="upload"
        size="lg"
        missing={!rows.length ? "Paste the rows to import first." : (branches.data?.length ?? 0) > 1 && !branchId && !rows.every((r) => r.branch) && "Choose a branch."}
        loading={run.isPending}
        onPress={() => run.mutate()}
      />
      {result && (
        <View style={{ padding: 14, borderRadius: R.md, backgroundColor: result.ok ? C.okSoft : C.badSoft, gap: 4 }}>
          <Text style={[T.bodyStrong, { color: result.ok ? C.ok : C.bad }]}>{result.message}</Text>
          {result.errors.map((e) => (
            <Text key={`${e.row}-${e.message}`} style={T.small}>
              Row {e.row}: {e.message}
            </Text>
          ))}
        </View>
      )}
      </ScrollView>
    </KeyboardAvoid>
  );
}
