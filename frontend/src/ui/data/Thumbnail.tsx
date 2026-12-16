import { clsx } from "clsx";
import { useEffect, useState } from "react";
import { Icon } from "../icons";

export type ThumbnailAspect = "16/10" | "16/9" | "3/2" | "square";

export interface ThumbnailProps {
  src?: string | null;
  alt: string;
  aspect?: ThumbnailAspect;
  className?: string;
}

const ASPECT_CLASSES: Record<ThumbnailAspect, string> = {
  "16/10": "aspect-[16/10]",
  "16/9": "aspect-video",
  "3/2": "aspect-[3/2]",
  square: "aspect-square",
};

/** Cropped image preview with automatic placeholder fallback when missing or failed to load. */
export function Thumbnail({ src, alt, aspect = "16/10", className }: ThumbnailProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (src && failedSrc && src !== failedSrc) {
      setFailedSrc(null);
    }
  }, [src, failedSrc]);

  const showFallback = !src || failedSrc === src;

  if (showFallback) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={clsx(
          "grid place-items-center w-full rounded-[var(--radius-nav)] bg-sunk border border-line text-fg-3 overflow-hidden",
          ASPECT_CLASSES[aspect],
          className,
        )}
      >
        <Icon name="image" size={18} strokeWidth={1.6} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className={clsx(
        "block w-full rounded-[var(--radius-nav)] object-cover bg-sunk border border-line overflow-hidden",
        ASPECT_CLASSES[aspect],
        className,
      )}
    />
  );
}
