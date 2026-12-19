import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { CopySectionBlock, FaqList, RichText, type CopyFaq } from "@/components/site/Sections";
import NightcoreConsole, { type ToolPresetConfig } from "./NightcoreConsole";
import { uiStringsFor } from "@/lib/ui-strings";
import { normalizeRoutePath } from "@/lib/site-config";
import type { PageProps } from "./types";

const PRESETS_BY_ROUTE: Record<string, ToolPresetConfig> = {
  "/daycore": {
    mode: "daycore",
    presetLabel: "Daycore speed",
    defaultRate: 0.85,
    defaultPitchMode: "follow",
    defaultReverb: 0,
    showReverb: true,
    goLabel: "Make my daycore",
    fileSuffix: "daycore",
    presets: [
      { id: "gentle", label: "Gentle 0.90×", rate: 0.9, reverb: 0 },
      { id: "classic", label: "Classic 0.85×", rate: 0.85, reverb: 0 },
      { id: "deep", label: "Deep 0.75×", rate: 0.75, reverb: 15 },
    ],
  },
  "/slowed-and-reverb": {
    mode: "slowed-reverb",
    presetLabel: "Slowed + reverb preset",
    defaultRate: 0.82,
    defaultPitchMode: "follow",
    defaultReverb: 40,
    showReverb: true,
    goLabel: "Make slowed + reverb",
    fileSuffix: "slowed-reverb",
    presets: [
      { id: "subtle", label: "Subtle 0.90× · Light reverb", rate: 0.9, reverb: 25 },
      { id: "classic", label: "Classic 0.82× · Room reverb", rate: 0.82, reverb: 40 },
      { id: "dreamy", label: "Dreamy 0.72× · Deep reverb", rate: 0.72, reverb: 55 },
    ],
  },
  "/pitch-shifter": {
    mode: "pitch-shifter",
    presetLabel: "Pitch shift preset",
    defaultRate: 1.0,
    defaultPitchMode: "steady",
    defaultApart: true,
    defaultPitch: 2,
    showPitchInline: true,
    goLabel: "Shift pitch",
    fileSuffix: "pitch-shifted",
    presets: [
      { id: "up-2", label: "+2 semitones (Brighter)", rate: 1.0, pitch: 2 },
      { id: "up-4", label: "+4 semitones (Higher key)", rate: 1.0, pitch: 4 },
      { id: "down-2", label: "-2 semitones (Lower key)", rate: 1.0, pitch: -2 },
      { id: "down-4", label: "-4 semitones (Deeper)", rate: 1.0, pitch: -4 },
    ],
  },
};

/** Shared tool landing page for preset audio tools (/daycore, /slowed-and-reverb, /pitch-shifter). */
export default function ToolPresetPage({ route, content, config }: PageProps) {
  const path = normalizeRoutePath(route.path);
  const presetConfig = PRESETS_BY_ROUTE[path];
  const language = config.language ?? "en";
  const sections = content.sections ?? [];

  return (
    <div className="wrap">
      <SiteHeader config={config} />
      <main id="main">
        <section className="stage">
          <div className="intro">
            <h1>{content.h1}</h1>
            <div className="lede">
              <RichText text={content.heroText ?? ""} />
            </div>
          </div>
          <NightcoreConsole ui={uiStringsFor(language)} presetConfig={presetConfig} />
        </section>

        {content.directAnswer ? (
          <section className="sec" id="direct-answer">
            <div className="reading">
              <div className="prose">
                <RichText text={content.directAnswer} />
              </div>
            </div>
          </section>
        ) : null}

        {sections.map((section) => (
          <CopySectionBlock key={section.id} section={section} />
        ))}

        {content.faq?.length ? (
          <section className="sec" id="faq">
            <div className="reading">
              <h2>Frequently asked questions</h2>
            </div>
            <FaqList faq={content.faq as CopyFaq[]} />
          </section>
        ) : null}

        <section className="closing">
          <div className="lede">
            <RichText text="Want classic high-energy speed and pitch? Try the main [nightcore maker](/#nightcore-tool) or read how [speeding up a song](/speed-up-song/) works." />
          </div>
          <a className="btn-primary cta" href="#nightcore-tool">
            {presetConfig?.goLabel ?? "Open the tool"}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
