import type { Metadata } from "next";
import { GlassLab } from "@/components/lab/GlassLab";
import { SiteChrome } from "@/components/SiteChrome";
import { embedOptions } from "@/embed/policy";
import { parseLabConfig } from "@/glass/labConfig";

export const metadata: Metadata = {
  title: "Liquid Glass material study",
  description: "A real time web recreation of the Liquid Glass material, with a renderer ladder and honest fallbacks. Demo data.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function GlassLabPage({ searchParams }: { readonly searchParams: SearchParams }) {
  const params = await searchParams;
  const options = embedOptions({ get: (name) => (typeof params[name] === "string" ? params[name] : null) });

  return (
    <SiteChrome embed={options.embed}>
      {options.embed ? (
        <h1 className="sr-only">Liquid Glass material study</h1>
      ) : (
        <div className="mb-32 flex max-w-[640px] flex-col gap-12">
          <p className="type-title-section text-text-accent">Material study · Demo data</p>
          <h1 className="type-display-price text-text-primary">Liquid Glass, in real time</h1>
          <p className="type-body-large text-text-secondary">
            On iPhone the app uses Apple&apos;s own material. This page rebuilds it for the web, measures what it
            costs, and steps down to a simpler material where a browser cannot draw it.
          </p>
        </div>
      )}
      <GlassLab initial={parseLabConfig(params)} showControls={options.controls} />
    </SiteChrome>
  );
}
