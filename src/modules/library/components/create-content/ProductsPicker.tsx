"use client";

import { useMemo } from "react";
import { ArrowDown, ArrowUp, ImageOff, X } from "lucide-react";
import { Field } from "@/components/kit/Field";
import { isVideoKey } from "@/components/kit/MediaUploader";
import { MultiSelect } from "@/components/kit/MultiSelect";
import { numberBadge } from "@/components/kit/styles";
import { DIRECT_VIDEO } from "@/config/video-direct";
import { cn } from "@/lib/utils";
import { useResource } from "@/modules/brand/hooks/useResource";
import { useOfferings } from "@/modules/settings/hooks/useOfferings";
import { publicUrl } from "@/providers/storage/paths";

const iconButton = "grid size-8 place-items-center rounded-ob text-ob-muted transition-colors hover:bg-ob-sunken hover:text-ob-ink disabled:pointer-events-none disabled:opacity-30";

/**
 * Copy a video: the products in it, in the order they appear (#1 is the first item the video shows). Each pick shows
 * its first photo, since the video model makes every product look like its photos; one with none is said so.
 */
export function ProductsPicker({ value, onChange, optional = false }: { value: string[]; onChange: (ids: string[]) => void; optional?: boolean }) {
  const { data: offerings } = useOfferings();
  const { data: assets } = useResource("assets");
  const max = DIRECT_VIDEO.maxProducts;

  // Each product's photos (not its videos), for the thumbnail and the count
  const photos = useMemo(() => {
    const byProduct = new Map<string, string[]>();
    for (const a of assets ?? []) {
      const id = a.offering_id ? String(a.offering_id) : null;
      const key = String(a.storage_key ?? "");
      if (!id || !key || isVideoKey(key)) continue;
      byProduct.set(id, [...(byProduct.get(id) ?? []), key]);
    }
    return byProduct;
  }, [assets]);

  const byId = new Map((offerings ?? []).map((o) => [o.id, o]));
  const picked = value.filter((id) => byId.has(id));
  const move = (from: number, to: number) => {
    const next = [...picked];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };

  return (
    <Field
      label="Products in the video"
      htmlFor="copy-products"
      optional={optional}
      hint={`Up to ${max}, in the order they appear in the video you're copying: #1 takes its first item, #2 the next. One product works too.`}
    >
      <MultiSelect
        id="copy-products"
        value={picked}
        onChange={onChange}
        max={max}
        showPicks={false}
        placeholder="Pick your products"
        searchPlaceholder="Search your products…"
        options={(offerings ?? []).map((o) => ({ value: o.id, label: o.name, hint: o.kind === "service" ? "Service" : "Product" }))}
      />
      {picked.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Products, in the order they appear">
          {picked.map((id, i) => {
            const o = byId.get(id)!;
            const own = photos.get(id) ?? [];
            return (
              <li key={id} className="flex items-center gap-3 rounded-ob-md border border-ob-line bg-ob-surface py-2 pl-2 pr-1.5">
                <span className={cn(numberBadge, "size-6 shrink-0 bg-ob-sunken")}>{i + 1}</span>
                {own[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={publicUrl(own[0])} alt="" className="size-10 shrink-0 rounded-ob object-cover" />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-ob bg-ob-sunken text-ob-faint">
                    <ImageOff size={16} />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-sm font-semibold text-ob-ink">{o.name}</span>
                  <span className="truncate text-xs text-ob-muted">
                    {own.length ? `${own.length} photo${own.length === 1 ? "" : "s"}` : "No photo yet: shown from its description. Add one in Brand → Offerings for a true look."}
                  </span>
                </span>
                <button type="button" className={iconButton} aria-label={`Move ${o.name} earlier`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUp size={15} />
                </button>
                <button type="button" className={iconButton} aria-label={`Move ${o.name} later`} disabled={i === picked.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDown size={15} />
                </button>
                <button type="button" className={iconButton} aria-label={`Remove ${o.name}`} onClick={() => onChange(picked.filter((p) => p !== id))}>
                  <X size={15} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Field>
  );
}
