"use client";

import { useMemo, useState } from "react";
import { Activity, Loader2, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/kit/Alert";
import { Card } from "@/components/kit/Card";
import { EmptyState } from "@/components/kit/EmptyState";
import { PageHeader } from "@/components/kit/PageHeader";
import { Select } from "@/components/kit/Select";
import { Skeleton } from "@/components/kit/Skeleton";
import { button, pageWidth } from "@/components/kit/styles";
import { cn } from "@/lib/utils";
import { AGENT_NAMES } from "@/modules/week/lib/status";
import { useActivityFeed, type ActivityItem } from "../hooks/useInsights";
import { ActivityRowItem, AGENT_ICON } from "../components/activity/ActivityRowItem";

const AGENTS = Object.keys(AGENT_ICON);

function dayTitle(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(d);
}

/** Everything every agent did, newest first: research, planning, making, checking, publishing, learning. */
export function ActivityPage() {
  const [agent, setAgent] = useState<string | null>(null);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const feed = useActivityFeed({ agent, problemsOnly });
  const rows = useMemo(() => feed.data?.pages.flat() ?? [], [feed.data]);

  const days = useMemo(() => {
    const groups: { title: string; rows: ActivityItem[] }[] = [];
    for (const row of rows) {
      const title = dayTitle(row.created_at);
      let g = groups[groups.length - 1];
      if (!g || g.title !== title) groups.push((g = { title, rows: [] }));
      g.rows.push(row);
    }
    return groups;
  }, [rows]);

  return (
    <div className={`${pageWidth} flex flex-col gap-6`}>
      <PageHeader title="Activity" description="Every step the agents take: what they did, what it cost, and what went wrong. Updates live." />

      {/* One agent filter instead of a row of chips; "all" means every agent */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Select
          aria-label="Filter by agent"
          className="w-56"
          value={agent ?? "all"}
          onValueChange={(v) => setAgent(v === "all" ? null : v)}
          options={[{ value: "all", label: "All agents" }, ...AGENTS.map((a) => ({ value: a, label: AGENT_NAMES[a] }))]}
        />
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-[13px] font-semibold text-ob-ink-soft">
          <input type="checkbox" className="size-4 accent-[var(--color-ob-primary)]" checked={problemsOnly} onChange={(e) => setProblemsOnly(e.target.checked)} />
          <TriangleAlert size={14} className="text-ob-danger" /> Only problems
        </label>
      </div>

      {feed.error && <Alert tone="error">{feed.error.message}</Alert>}

      {feed.isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : !rows.length ? (
        <EmptyState
          icon={Activity}
          title={problemsOnly ? "No problems" : "Nothing yet"}
          description={problemsOnly ? "No agent step has failed with these filters." : "Agent steps appear here as soon as research, planning or production starts."}
        />
      ) : (
        <div className="flex flex-col gap-5">
          {days.map((d) => (
            <Card key={d.title} bodyClassName="p-2 sm:p-3">
              <div className="flex items-baseline justify-between px-2 pb-1 pt-1 sm:px-3">
                <h2 className="m-0 text-[15px] font-bold">{d.title}</h2>
                <span className="text-[12px] text-ob-muted">
                  {d.rows.length} steps
                </span>
              </div>
              <ol className="m-0 flex list-none flex-col p-0">
                {d.rows.map((row) => (
                  <ActivityRowItem key={row.id} row={row} />
                ))}
              </ol>
            </Card>
          ))}
          {feed.hasNextPage && (
            <button type="button" className={cn(button({ variant: "secondary" }), "self-center")} disabled={feed.isFetchingNextPage} onClick={() => feed.fetchNextPage()}>
              {feed.isFetchingNextPage && <Loader2 size={15} className="animate-spin" />} Load more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
