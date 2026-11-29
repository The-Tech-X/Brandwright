"use client";

import { useState } from "react";
import { Clapperboard } from "lucide-react";
import { Alert } from "@/components/kit/Alert";
import { Card } from "@/components/kit/Card";
import { Pills } from "@/components/kit/choices";
import { EmptyState } from "@/components/kit/EmptyState";
import { PageHeader } from "@/components/kit/PageHeader";
import { Skeleton } from "@/components/kit/Skeleton";
import { useAdminVideoQuality } from "../hooks/useAdmin";

const PERIODS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
] as const;

/** How brand-subject videos drifted from their treatments, across every business: counts only, for deciding prompt changes. */
export function VideoQualityPage() {
  const [days, setDays] = useState<"30" | "90">("30");
  const { data, isLoading, error } = useAdminVideoQuality(Number(days));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Video quality"
        description="Each brand-subject video is checked against its treatment after it is made. Patterns that repeat across businesses are worth a prompt change. Counts only: no client content."
        actions={<Pills label="Period" options={[...PERIODS]} value={days} onChange={setDays} />}
      />

      {error && <Alert tone="error">{error.message}</Alert>}

      {isLoading || !data ? (
        <Skeleton className="h-72" />
      ) : !data.checked && !data.failed ? (
        <EmptyState icon={Clapperboard} title="No checked videos yet" description="Brand-subject videos show here once they are made and checked." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Videos checked" value={String(data.checked)} />
            <Stat label="Average score" value={data.averageScore === null ? "—" : `${data.averageScore}/10`} />
            <Stat label="Checks that couldn't run" value={String(data.failed)} />
          </div>
          <Card title="Drift by kind" description="In how many videos each kind of drift was found, and across how many businesses." bodyClassName="px-0 pb-0">
            {data.kinds.length ? (
              <table className="w-full border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[11.5px] font-bold uppercase tracking-[0.06em] text-ob-faint">
                    <th className="px-6 py-3 font-bold">Kind</th>
                    <th className="px-3 py-3 text-right font-bold">Videos</th>
                    <th className="px-6 py-3 text-right font-bold">Businesses</th>
                  </tr>
                </thead>
                <tbody>
                  {data.kinds.map((k) => (
                    <tr key={k.kind} className="border-t border-ob-line">
                      <td className="px-6 py-3 font-semibold">{k.label}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {k.videos} <span className="text-ob-muted">({Math.round((k.videos / Math.max(1, data.checked)) * 100)}%)</span>
                      </td>
                      <td className="px-6 py-3 text-right tabular-nums">{k.businesses}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="m-0 px-6 pb-5 text-sm text-ob-muted">No drift found in this period.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <section className="flex flex-col gap-1 rounded-ob-lg border border-ob-line bg-ob-surface p-5 shadow-ob-xs">
      <span className="text-[13px] font-semibold text-ob-muted">{label}</span>
      <strong className="text-2xl font-extrabold tabular-nums">{value}</strong>
    </section>
  );
}
