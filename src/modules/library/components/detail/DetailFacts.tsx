import type { ReactNode } from "react";
import { Bot, CircleAlert } from "lucide-react";
import { Badge } from "@/components/kit/Badge";
import { styleName } from "@/core/content/styles";
import { STATUS_META, TYPE_META, fullDate } from "../../lib/display";
import type { MediaListItem } from "../../types";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="text-[13px] text-ob-muted">{label}</dt>
      <dd className="m-0 text-right text-[13.5px] font-semibold text-ob-ink">{children}</dd>
    </div>
  );
}

/** What was asked for and how it was made. */
export function DetailFacts({ media }: { media: MediaListItem }) {
  const isVideo = media.type === "video";
  // The content style it was made in (kept in the brief the post was made from); older and manual media have none
  const style = styleName((media.creative_spec as { style?: string | null } | null)?.style);
  // A voice is only worth showing when one was actually picked: "Default" says nothing, and videos Brandwright makes follow their style's sound
  const voice = media.voice_name || (media.audio_style === "No Voice" ? "No voice" : null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="dark" size="sm">
          {TYPE_META[media.type].label}
        </Badge>
        <Badge tone={STATUS_META[media.status].tone} size="sm">
          {STATUS_META[media.status].label}
        </Badge>
        {media.plan_item_id && (
          <Badge tone="primary" size="sm">
            <Bot size={12} /> Made by Brandwright
          </Badge>
        )}
        {media.source === "uploaded" && <Badge size="sm">Uploaded</Badge>}
      </div>

      {media.idea && media.type !== "text" && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ob-faint">Idea</span>
          <p className="m-0 text-[14.5px] leading-relaxed text-ob-ink-soft">{media.idea}</p>
        </div>
      )}

      <dl className="m-0 divide-y divide-ob-line rounded-ob-md border border-ob-line bg-ob-surface px-4">
        {media.product_name && <Fact label="Product">{media.product_name}</Fact>}
        {style && <Fact label="Style">{style}</Fact>}
        {media.aspect_ratio && <Fact label="Size">{media.aspect_ratio}</Fact>}
        {isVideo && media.duration_sec && <Fact label="Length">{media.duration_sec} sec</Fact>}
        {isVideo && voice && <Fact label="Voice">{voice}</Fact>}
        {isVideo && media.language && <Fact label="Language">{media.language}</Fact>}
        {media.type === "image" && media.use_logo != null && <Fact label="Logo">{media.use_logo ? "Added" : "Not added"}</Fact>}
        {media.reference_image_key && <Fact label="Reference photo">Used</Fact>}
        <Fact label="Created">{fullDate(media.created_at)}</Fact>
      </dl>

      {media.status === "failed" && media.error && <p className="m-0 flex gap-2 rounded-ob-md bg-ob-danger-soft px-4 py-3 text-sm text-ob-danger"><CircleAlert size={14} className="mt-0.5 shrink-0" />{media.error}</p>}
    </div>
  );
}
