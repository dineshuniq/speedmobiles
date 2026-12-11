import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Platform } from "react-native";
import { useToast } from "@/components/toast";
import { api, ApiError, type TicketRow } from "./api";
import { STAGE_LABEL, type Stage } from "./domain";
import { error as hapticError, success } from "./haptics";

export function useHome<T>() {
  return useQuery({ queryKey: ["home"], queryFn: () => api<T>("home"), refetchInterval: 60_000 });
}

/** Native confirm sheet; window.confirm on the web preview. */
export function confirm(title: string, message: string, ok = "OK", destructive = false): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? true);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: ok, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ]),
  );
}

/**
 * Move a ticket to a stage with optimistic UI + Undo toast.
 * Undo issues the reverse move (the timeline keeps both, which is the honest record).
 */
export function useMoveStage() {
  const qc = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: (v: { id: string; to: Stage; note?: string; showCustomer?: boolean; workLog?: { action: string; proof: string } }) =>
      api(`tickets/${v.id}/stage`, { body: { stage: v.to, note: v.note, showCustomer: v.showCustomer, workLog: v.workLog } }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["ticket"] });
      qc.invalidateQueries({ queryKey: ["tickets"] });
    },
  });

  return (t: Pick<TicketRow, "id" | "stage">, to: Stage, opts: { note?: string; showCustomer?: boolean; undo?: boolean; proofRequired?: boolean } = {}) => {
    const from = t.stage;
    const workLog = opts.proofRequired
      ? { action: `Moved to ${STAGE_LABEL[to]}`, proof: opts.note?.trim() || `Moved to ${STAGE_LABEL[to]}` }
      : undefined;
    const allowUndo = opts.undo ?? !opts.proofRequired;
    mutation.mutate(
      { id: t.id, to, note: opts.note, showCustomer: opts.showCustomer, workLog },
      {
        onSuccess: () => {
          success();
          toast({
            text: `Moved to ${STAGE_LABEL[to]}`,
            tone: "ok",
            action: allowUndo ? { label: "Undo", run: () => mutation.mutate({ id: t.id, to: from }) } : undefined,
          });
        },
        onError: (e) => {
          hapticError();
          toast({ text: e instanceof ApiError ? e.message : "Couldn’t update. Try again.", tone: "bad" });
        },
      },
    );
  };
}
