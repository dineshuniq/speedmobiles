"use server";

const LABEL_ROLES = ["manager", "admin"] as const;
import { getActor } from "../access";
import { deleteLabelTemplateCore, saveLabelTemplateCore } from "../services/labels";
import type { ActionState } from "./tickets";

export async function saveLabelTemplate(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { id: _id, ...r } = await saveLabelTemplateCore(await getActor(...LABEL_ROLES), id, form);
  void _id;
  return r;
}

export async function deleteLabelTemplate(id: string): Promise<ActionState> {
  return deleteLabelTemplateCore(await getActor(...LABEL_ROLES), id);
}
