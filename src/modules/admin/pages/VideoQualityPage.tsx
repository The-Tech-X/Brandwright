"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, Clapperboard, ExternalLink } from "lucide-react";
import { Alert } from "@/components/kit/Alert";
import { Badge } from "@/components/kit/Badge";
import { Card } from "@/components/kit/Card";
import { Pills } from "@/components/kit/choices";
import { EmptyState } from "@/components/kit/EmptyState";
import { PageHeader } from "@/components/kit/PageHeader";
import { Skeleton } from "@/components/kit/Skeleton";
import { publicUrl } from "@/providers/storage/paths";
import type { VideoQualityView } from "@/core/admin/video-quality";
import { useAdminVideoQuality } from "../hooks/useAdmin";

const PERIODS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
] as const;

/** Every video's quality check: overall, per brand and one by one with the checker's notes, for deciding prompt changes. */
export function VideoQualityPage() {
  const [days, setDays] = useState<"30" | "90">("30");
  const { data, isLoading, error } = useAdminVideoQuality(Number(days));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Video quality"
        description="Every video is checked after it is made: a brand-subject video against its treatment, the rest against the prompt they were made from. Nothing is remade; patterns that repeat are worth a prompt change."
        actions={<Pills label="Period" options={[...PERIODS]} value={days} onChange={setDays} />}
      />

      {error && <Alert tone="error">{error.message}</Alert>}

      {isLoading || !data ? (
        <Skeleton className="h-72" />
      ) : !data.checked && !data.failed ? (
        <EmptyState icon={Clapperboard} title="No checked videos yet" description="Videos show here once they are made and checked." />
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
          <BrandsCard brands={data.brands} />
          <RecentCard recent={data.recent} />
        </>
      )}
    </div>
  );
}

const scoreTone = (score: number) => (score >= 7 ? "success" : score >= 5 ? "warn" : "danger");

function BrandsCard({ brands }: { brands: VideoQualityView["brands"] }) {
  return (
    <Card title="By brand" description="Each brand's checked videos, average score and its most frequent drift." bodyClassName="px-0 pb-0">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13.5px]">
          <thead>
            <tr className="text-left text-[11.5px] font-bold uppercase tracking-[0.06em] text-ob-faint">
              <th className="px-6 py-3 font-bold">Brand</th>
              <th className="px-3 py-3 text-right font-bold">Checked</th>
              <th className="px-3 py-3 text-right font-bold">Average</th>
              <th className="px-6 py-3 font-bold">Most frequent drift</th>
            </tr>
          </thead>
          <tbody>
            {brands.map((b) => (
              <tr key={b.businessId} className="border-t border-ob-line">
                <td className="px-6 py-3 font-semibold">
                  <Link href={`/admin/businesses/${b.businessId}`} className="hover:text-ob-brand-ink">
                    {b.name}
                  </Link>
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {b.checked}
                  {b.failed > 0 && <span className="text-ob-muted"> (+{b.failed} not run)</span>}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{b.averageScore === null ? "—" : `${b.averageScore}/10`}</td>
                <td className="px-6 py-3 text-ob-ink-soft">{b.topKinds.join(", ") || "None"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function RecentCard({ recent }: { recent: VideoQualityView["recent"] }) {
  return (
    <Card title="Latest checks" description="The checker's own notes, newest first: what to read when changing a prompt." bodyClassName="px-0 pb-0">
      <ol className="m-0 flex list-none flex-col p-0">
        {recent.map((r) => (
          <li key={r.mediaId} className="flex flex-col gap-2 border-t border-ob-line px-6 py-4">
            <div className="flex flex-wrap items-center gap-2">
              {r.score === null ? <Badge tone="danger" size="sm">Not run</Badge> : <Badge tone={scoreTone(r.score)} size="sm">{r.score}/10</Badge>}
              <span className="text-[13.5px] font-semibold">{r.name}</span>
              <Badge size="sm">{r.against === "treatment" ? "vs treatment" : "vs prompt"}</Badge>
              <span className="text-[12.5px] text-ob-muted">{new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(r.createdAt))}</span>
              {r.storageKey && (
                <a href={publicUrl(r.storageKey)} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-ob-ink underline decoration-ob-line-strong underline-offset-2 hover:decoration-ob-ink">
                  Watch <ExternalLink size={12} />
                </a>
              )}
            </div>
            {r.error ? (
              <p className="m-0 flex gap-1.5 text-[13px] text-ob-danger"><CircleAlert size={14} className="mt-0.5 shrink-0" />{r.error}</p>
            ) : (
              <>
                {r.summary && <p className="m-0 text-[13.5px] text-ob-ink-soft">{r.summary}</p>}
                {r.drift.length > 0 && (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
                    {r.drift.map((d, i) => (
                      <li key={i}>
                        <span className="font-semibold">{d.label}:</span> <span className="text-ob-muted">{d.note}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
    </Card>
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
