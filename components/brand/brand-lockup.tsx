import Image from "next/image";
import { brand } from "@/lib/brand";
import { IdentityImage } from "./identity-image";

export function BrandLockup({
  className = "",
  handball = false,
}: {
  className?: string;
  handball?: boolean;
}) {
  return (
    <span className={`sesen-lockup ${className}`} data-handball={handball || undefined} dir="ltr">
      <Image
        src={brand.lockup}
        width={768}
        height={163}
        alt={handball ? "SESEN — Handball Intelligence" : "SESEN — Sports Intelligence"}
        unoptimized
        priority
      />
      {handball && (
        <svg className="handball-lockup-caption" viewBox="0 0 768 163" aria-hidden="true">
          <text x="193" y="157" textLength="570" lengthAdjust="spacing"
            fill="#e6b96d" fontFamily="sans-serif" fontSize="24" fontWeight="600">
            HANDBALL INTELLIGENCE
          </text>
        </svg>
      )}
    </span>
  );
}

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <Image
      src={brand.mark}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      unoptimized
    />
  );
}

export function PlayerAvatar({
  number,
  photoUrl,
}: {
  number: string;
  photoUrl?: string | null;
}) {
  return (
    <span className="sesen-player-avatar" aria-hidden="true">
      <IdentityImage
        src={photoUrl}
        alt=""
        width={40}
        height={40}
        fallback={
          <Image
            src={brand.playerPlaceholder}
            width={40}
            height={40}
            alt=""
            unoptimized
          />
        }
      />
      <b>{number || "?"}</b>
    </span>
  );
}
