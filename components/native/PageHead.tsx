import Link from "next/link";

import { RichText } from "./RichText";

export type Cta = { label: string; href: string };

/** The head every inner page shares: its h1, its lede, and the page's own doors. */
export function PageHead({
  title,
  lede,
  ctas,
}: {
  title: string;
  lede?: string;
  ctas?: Cta[];
}) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {lede ? (
        <p className="page-head__lede">
          <RichText text={lede} />
        </p>
      ) : null}
      {ctas && ctas.length > 0 ? (
        <p className="page-head__actions">
          {ctas.map((cta, index) => (
            <Link prefetch={false}
              key={`${cta.href}-${cta.label}`}
              href={cta.href}
              className={index === 0 ? "btn btn--primary" : "btn btn--secondary"}
            >
              {cta.label}
            </Link>
          ))}
        </p>
      ) : null}
    </header>
  );
}
