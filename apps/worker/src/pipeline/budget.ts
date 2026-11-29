import { PipelineError } from "@opennotetaker/core";
import { budgetExceeded } from "@opennotetaker/db";
import type { PipelineContext } from "./context";

/** Throws a quota error when this month's spend already reached the admin's cap. */
export async function assertWithinBudget(ctx: PipelineContext) {
  if (!(await ctx.providers.config())) return; // fixtures: no spend
  const over = await budgetExceeded(ctx.db);
  if (over) {
    throw new PipelineError(
      "quota",
      `Monthly AI budget reached (${over.spent.toFixed(2)} € of ${over.cap.toFixed(2)} €)`,
    );
  }
}
