import Link from "next/link";
import { cn } from "@/lib/utils/cn";

interface TwiggyLogoProps {
  href?: string;
  compact?: boolean;
  className?: string;
}

export function TwiggyLogo({ href = "/", compact = false, className }: TwiggyLogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-primary text-white shadow-sm">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 3C7.2 3 4 7 4 11.5C4 16.5 8 20 12 21C16 20 20 16.5 20 11.5C20 7 16.8 3 12 3Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M12 7.5V16.5M12 11.5L15.5 9M12 13.5L8.5 11"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
        <span
          className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-brand-bg bg-brand-accent"
          aria-hidden="true"
        />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-base font-extrabold tracking-tight text-brand-text">
            Twiggy <span className="text-brand-primary">Genie</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-brand-muted">
            AI Food Commerce
          </span>
        </span>
      )}
    </span>
  );

  if (!href) return content;
  return (
    <Link href={href} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary rounded-xl">
      {content}
    </Link>
  );
}
