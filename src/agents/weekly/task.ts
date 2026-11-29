import type { SupabaseClient } from "@supabase/supabase-js";
import { agentStep, type AgentName, type StepLike } from "@/agents/run";
import type { Usage } from "@/providers/usage";

// One logged step of the weekly loop (see agentStep), with the plan and slot filled in.

export type Track = (usage: Usage | Usage[]) => void;
export type Task = <T>(id: string, fn: (track: Track) => Promise<T>, summary?: (result: T) => string) => Promise<T>;

export interface TaskScope {
  businessId: string;
  planId: string;
  itemId?: string;
  mediaId?: string;
  /** The Inngest run, so its failure handler can see what this run delivered */
  inngestRunId?: string;
  /** The run's pause, safety limit and credits were checked before it started: its steps don't stop on them */
  checked?: boolean;
}

/** Steps for one agent, logged against the plan (runId = plan id) and slot. */
export function taskFor(step: StepLike, agent: AgentName, scope: TaskScope): Task {
  return (id, fn, summary) =>
    agentStep(
      step,
      id,
      {
        agent,
        businessId: scope.businessId,
        runId: scope.planId,
        planId: scope.planId,
        planItemId: scope.itemId,
        mediaId: scope.mediaId,
        inngestRunId: scope.inngestRunId,
        guard: !scope.checked,
        summary,
      },
      fn
    );
}

/** Where a logged row belongs; media made outside a plan (the Media screen's jobs) has no plan */
type UsageScope = Omit<TaskScope, "planId" | "checked"> & { planId?: string | null; agent: AgentName };

/**
 * Logs money spent outside a task (e.g. a vendor job made again while polling) as its own agent_runs row.
 * `delivered`: the paid result (the picture or video) came back, so the run's credits are kept even if a later step fails.
 */
export async function logUsage(scope: UsageScope, usage: Usage, summary: string, delivered = false): Promise<void> {
  const { businessDb } = await import("@/lib/supabase/business");
  const { error } = await businessDb(scope.businessId)
    .from("agent_runs")
    .insert({
      agent: scope.agent,
      run_id: scope.planId ?? null,
      plan_id: scope.planId ?? null,
      plan_item_id: scope.itemId ?? null,
      media_id: scope.mediaId ?? null,
      inngest_run_id: scope.inngestRunId ?? null,
      status: "done",
      summary,
      model: usage.model ?? null,
      cost_usd: Number(usage.costUsd.toFixed(4)),
      output: delivered ? { delivered: true } : null,
    });
  // The delivery mark decides whether credits come back, so it must be saved (the step retries)
  if (error && delivered) throw error;
}

/** Marks that the run's paid result came back (no cost of its own: the vendor call already logged it). */
export const markDelivered = (scope: UsageScope, summary: string) => logUsage(scope, { provider: "brandwright", costUsd: 0 }, summary, true);

/** Whether this Inngest run got its paid result: then its credits are used, whatever failed after. */
export async function wasDelivered(db: SupabaseClient, inngestRunId: string): Promise<boolean> {
  const { count, error } = await db.from("agent_runs").select("id", { count: "exact", head: true }).eq("inngest_run_id", inngestRunId).eq("output->>delivered", "true");
  if (error) throw error;
  return !!count;
}
