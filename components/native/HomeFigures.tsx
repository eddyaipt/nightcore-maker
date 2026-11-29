import { Fragment } from "react";

/** A 3:00 song, the length the pricing and the tool talk about. */
const SOURCE_SECONDS = 180;

const clock = (total: number) => {
  const minutes = Math.floor(total / 60);
  const seconds = Math.round(total % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

const rateLabel = (rate: number) => rate.toFixed(2).replace(/0$/, "");

const PRESETS = [
  { name: "Mild", rate: 1.15 },
  { name: "Classic", rate: 1.25 },
  { name: "Extreme", rate: 1.4 },
];

/**
 * The tool's own maths, drawn: each starting speed shortens the song by the
 * same division the render uses, and the pitch it raises by.
 */
export function LengthMath() {
  return (
    <figure className="home-figure math">
      <div className="math__rows">
        {PRESETS.map((preset) => {
          const out = SOURCE_SECONDS / preset.rate;
          const semitones = (12 * Math.log2(preset.rate)).toFixed(1);
          return (
            <div className="math__row" key={preset.name}>
              <span className="math__label">
                {preset.name} {rateLabel(preset.rate)}×
              </span>
              <span className="math__track">
                <span className="math__bar" style={{ width: `${(out / SOURCE_SECONDS) * 100}%` }} />
              </span>
              <span className="math__value">
                {clock(out)} · +{semitones} st
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="math__caption">
        A 3:00 song at each starting point. The bar is the nightcore length, the figure beside it the pitch
        it rises by; the tool does this division on your own file.
      </figcaption>
    </figure>
  );
}

const CHAIN = ["Song on this device", "Decoded in this tab", "Nightcore preview", "Download"];

/** Where the song actually goes while the tool works. */
export function DeviceChain() {
  return (
    <figure className="home-figure chain">
      <div className="chain__row">
        {CHAIN.map((step, index) => (
          <Fragment key={step}>
            {index > 0 ? (
              <span className="chain__arrow" aria-hidden="true">
                ›
              </span>
            ) : null}
            <span className="chain__step">{step}</span>
          </Fragment>
        ))}
      </div>
      <figcaption className="chain__caption">
        Nothing is uploaded. The song is read, re-rendered and encoded inside this browser tab, then handed
        back to you as a file.
      </figcaption>
    </figure>
  );
}
