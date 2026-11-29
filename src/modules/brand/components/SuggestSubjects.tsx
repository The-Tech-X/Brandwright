"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { ConfirmDialog } from "@/components/kit/ConfirmDialog";
import { button } from "@/components/kit/styles";
import { apiFetch } from "@/lib/api-client";
import { useCreditPrices } from "@/modules/insights/hooks/useInsights";

/** The job usually takes under a minute; the list is reloaded at these points so its suggestions show without a refresh */
const RELOAD_AFTER_MS = [30_000, 60_000, 120_000];

/** Brand subjects → Suggest: one AI pass over the brand's own words, photos and videos (jobs/suggest-subjects.ts). */
export function SuggestSubjectsButton() {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const { data: prices } = useCreditPrices();
  const credits = prices?.find((p) => p.action === "brand_subjects")?.credits;
  const suggest = useMutation({
    mutationFn: () => apiFetch<{ started: boolean }>("/api/brand/subjects/suggest", { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["credits"] });
      setStartedAt(Date.now());
    },
  });

  useEffect(() => {
    if (!startedAt) return;
    const reload = () => {
      void queryClient.invalidateQueries({ queryKey: ["brand", "resource", "subjects"] });
      void queryClient.invalidateQueries({ queryKey: ["brand", "resource", "assets"] });
    };
    const timers = RELOAD_AFTER_MS.map((ms) => setTimeout(reload, ms));
    const done = setTimeout(() => setStartedAt(null), RELOAD_AFTER_MS.at(-1)!);
    return () => [...timers, done].forEach(clearTimeout);
  }, [startedAt, queryClient]);

  return (
    <>
      <button type="button" className={button({ variant: "secondary", size: "sm" })} disabled={!!startedAt} onClick={() => setConfirming(true)}>
        <Sparkles size={15} />
        {startedAt ? "Suggesting…" : "Suggest"}
      </button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Suggest brand subjects?"
        description={
          <p className="m-0">
            Brandwright reads your website, photos and videos for your space, collections, experiences and story, and links your photos and video moments to them.
            Suggestions wait here for you to confirm; nothing you added changes. It takes about a minute and uses {credits ?? "some"} credit{credits === 1 ? "" : "s"}.
          </p>
        }
        confirmLabel="Suggest"
        busy={suggest.isPending}
        error={suggest.error?.message}
        onConfirm={async () => {
          await suggest.mutateAsync();
          setConfirming(false);
        }}
      />
    </>
  );
}
