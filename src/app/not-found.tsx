import Link from "next/link";
import { SiteChrome } from "@/components/SiteChrome";

export default function NotFound() {
  return (
    <SiteChrome embed={false}>
      <div className="flex max-w-[640px] flex-col gap-16">
        <h1 className="type-title-sheet text-text-primary">This page does not exist.</h1>
        <Link href="/" className="type-body-default self-start rounded-[var(--radius-sm)] text-text-accent underline underline-offset-4">
          Back to the start
        </Link>
      </div>
    </SiteChrome>
  );
}
