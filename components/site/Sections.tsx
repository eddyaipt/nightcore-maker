import { Fragment, type ReactNode } from "react";

/** Shapes the approved copy uses for sections, FAQ items and CTA links. */
export type CopyLink = { label: string; href: string };
export type CopySection = {
  id: string;
  title: string;
  body?: string;
  items?: { title?: string; body?: string }[];
  steps?: { title: string; body: string }[];
  table?: { caption?: string; columns: string[]; rows: { cells: string[] }[]; lastCheckedAt?: string };
};
export type CopyFaq = { question: string; answer: string };

/** Body text with [label](href) links turned into anchors, one <p> per blank-line paragraph. */
export function RichText({ text }: { text: string }): ReactNode {
  const paragraphs = (text ?? "").split(/\n\n+/).filter(Boolean);
  return (
    <>
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{inlineLinks(paragraph)}</p>
      ))}
    </>
  );
}

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;

/** One line of copy with links, without wrapping it in a paragraph (list items, readouts). */
export function RichInline({ text }: { text: string }): ReactNode {
  return <>{inlineLinks(text ?? "")}</>;
}

function inlineLinks(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  LINK.lastIndex = 0;
  while ((match = LINK.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(
      <a key={key++} href={match[2]}>
        {match[1]}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** A copy section: its heading, body, then cards or numbered steps when the draft gives them. */
export function CopySectionBlock({ section }: { section: CopySection }): ReactNode {
  return (
    <section className="sec" id={section.id}>
      <h2>{section.title}</h2>
      {section.body ? (
        <div className="prose">
          <RichText text={section.body} />
        </div>
      ) : null}
      {section.items?.length ? (
        <div className="cards">
          {section.items.map((item, index) => (
            <div className="card" key={item.title ?? index}>
              {item.title ? <h3>{item.title}</h3> : null}
              {item.body ? <RichText text={item.body} /> : null}
            </div>
          ))}
        </div>
      ) : null}
      {section.steps?.length ? (
        <ol className="steps">
          {section.steps.map((step) => (
            <li key={step.title}>
              <div>
                <h3>{step.title}</h3>
                <RichText text={step.body} />
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {section.table ? (
        <div className="table-box">
          <table>
            {section.table.caption ? <caption>{section.table.caption}</caption> : null}
            <thead>
              <tr>
                {section.table.columns.map((column) => (
                  <th key={column} scope="col">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row, rowIndex) => (
                <tr key={row.cells[0] ?? rowIndex}>
                  {row.cells.map((cell, colIndex) =>
                    colIndex === 0 ? (
                      <th key={colIndex} scope="row">{cell}</th>
                    ) : (
                      <td key={colIndex}>{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** The page's questions and answers, set as a definition list. */
export function FaqList({ faq }: { faq: CopyFaq[] }): ReactNode {
  return (
    <dl className="faq">
      {faq.map((item) => (
        <Fragment key={item.question}>
          <dt>{item.question}</dt>
          <dd>
            <RichText text={item.answer} />
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}
