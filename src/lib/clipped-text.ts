import { z } from "zod";

/**
 * A model's text answer, cut to `max` characters. Never `.max(max).catch("")`: that throws away the whole text when
 * it is one character too long, so a reference video's look, camera and action reached the video writer empty.
 */
export const clippedText = (max: number) =>
  z
    .string()
    .catch("")
    .transform((s) => {
      const t = s.trim();
      return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
    });
