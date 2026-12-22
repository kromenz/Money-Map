"use client";

import { Panel } from "@/components/t212/Panel";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { formatEur } from "@/lib/format";
import type { Idea, IdeaFact, IdeaKind } from "@/types/ideas";

const KIND: Record<IdeaKind, string> = {
  add: "Add to a position",
  "new-etf": "New ETF",
  "new-sector": "New sector",
  "new-stock": "New stock",
};

// O URL vem de um modelo que leu paginas da web: so http e https viram link, e
// verifica-se aqui outra vez, na hora de desenhar.
function Source({ url, title }: { url: string; title: string }) {
  if (!/^https?:\/\//.test(url)) return <span>{title || url}</span>;

  let label = title;
  if (!label) {
    try {
      label = new URL(url).host;
    } catch {
      label = url;
    }
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-4 hover:text-foreground">
      {label}
    </a>
  );
}

function Fact({ fact }: { fact: IdeaFact }) {
  return (
    <>
      {fact.text}{" "}
      <span className="text-xs text-muted-foreground">
        <Source url={fact.sourceUrl} title={fact.sourceTitle} />
      </span>
    </>
  );
}

/** Uma ideia do relatorio. Todo o texto do modelo entra como texto, nunca como HTML. */
export function IdeaCard({ idea, position }: { idea: Idea; position: number }) {
  const hidden = useHiddenValues();
  const { instrument } = idea;
  const identity = instrument
    ? [instrument.name, instrument.ticker, instrument.isin].filter(Boolean).join(" · ")
    : "";

  return (
    <Panel
      title={`${position}. ${idea.title}`}
      className="break-words"
      actions={
        <p className="text-sm text-muted-foreground">
          {KIND[idea.kind]} · suggested{" "}
          <span className="font-medium text-foreground tabular-nums">
            {formatEur(idea.suggestedAmount, hidden)}
          </span>
        </p>
      }>
      <div className="flex flex-col gap-3 text-sm">
        {identity && <p className="text-xs text-muted-foreground">{identity}</p>}
        {idea.why && <p>{idea.why}</p>}

        <div className="flex flex-col gap-1">
          <h3 className="font-medium">Facts</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {idea.facts.map((fact, i) => (
              <li key={i}>
                <Fact fact={fact} />
              </li>
            ))}
          </ul>
        </div>

        {idea.analysts && (
          <div className="flex flex-col gap-1">
            <h3 className="font-medium">Analysts</h3>
            <p>
              <Fact fact={idea.analysts} />
            </p>
          </div>
        )}

        {idea.risks.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="font-medium">Risks</h3>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {idea.risks.map((risk, i) => (
                <li key={i}>{risk}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}
