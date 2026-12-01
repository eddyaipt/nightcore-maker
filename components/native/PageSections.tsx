import type { ReactNode } from "react";

import { RichText } from "./RichText";

export type SectionItem = { title?: string; body?: string; text?: string };
export type SectionStep = { title?: string; body?: string; text?: string };
export type SectionTable = {
  caption?: string;
  columns?: string[];
  rows?: string[][];
};
export type SectionImage = { src: string; alt: string; caption?: string };

export type Section = {
  id: string;
  title: string;
  body?: string;
  items?: SectionItem[];
  steps?: SectionStep[];
  table?: SectionTable;
  image?: SectionImage;
  lastCheckedAt?: string;
};

function itemText(item: SectionItem | SectionStep): string {
  return item.body ?? item.text ?? "";
}

/**
 * Sections render in the order the approved copy stores them, so the owner can
 * reorder the page from the Studio without a code change.
 */
export function PageSections({
  sections,
  extras,
}: {
  sections: Section[];
  extras?: Record<string, ReactNode>;
}) {
  return (
    <>
      {sections.map((section) => (
        <section className="section" id={section.id} key={section.id}>
          <h2 className="section__title">{section.title}</h2>
          {section.body ? (
            <p className="prose">
              <RichText text={section.body} />
            </p>
          ) : null}

          {extras && extras[section.id] ? (
            <div className="section__extra">{extras[section.id]}</div>
          ) : null}

          {section.steps && section.steps.length > 0 ? (
            <ol className="steps">
              {section.steps.map((step, index) => (
                <li key={index}>
                  <div className="step__text">
                    <strong>{step.title}</strong>
                    <span>
                      <RichText text={itemText(step)} />
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}

          {section.items && section.items.length > 0 ? (
            <div className="cards">
              {section.items.map((item, index) => (
                <div className="card" key={index}>
                  {item.title ? <h3>{item.title}</h3> : null}
                  <p>
                    <RichText text={itemText(item)} />
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {section.table && section.table.rows ? (
            <div className="compare-wrap">
              <table className="compare">
                {section.table.caption ? (
                  <caption>{section.table.caption}</caption>
                ) : null}
                {section.table.columns ? (
                  <thead>
                    <tr>
                      {section.table.columns.map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                ) : null}
                <tbody>
                  {section.table.rows.map((row, index) => (
                    <tr key={index}>
                      {((Array.isArray(row) ? row : (row as { cells?: string[] }).cells ?? []) as string[]).map((cell, cellIndex) =>
                        cellIndex === 0 ? (
                          <th key={cellIndex} scope="row">
                            {cell}
                          </th>
                        ) : (
                          <td key={cellIndex}>{cell}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {section.image ? (
            <figure className="figure">
              <img src={section.image.src} alt={section.image.alt} loading="lazy" />
              {section.image.caption ? (
                <figcaption>{section.image.caption}</figcaption>
              ) : null}
            </figure>
          ) : null}

          {section.lastCheckedAt ? (
            <p className="doc-meta">
              Checked{" "}
              <time dateTime={section.lastCheckedAt}>{section.lastCheckedAt}</time>
            </p>
          ) : null}
        </section>
      ))}
    </>
  );
}
