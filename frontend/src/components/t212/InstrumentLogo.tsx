"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * O logo do titulo, ou a inicial do nome quando nao ha. Decorativo: o nome esta
 * sempre escrito ao lado, e por isso nao se anuncia.
 *
 * A inicial esta la desde o principio e a imagem aparece por cima: enquanto
 * carrega ha qualquer coisa no sitio, e se falhar nada muda de lugar.
 */
export function InstrumentLogo({
  ticker,
  name,
  className,
}: {
  ticker: string;
  name: string;
  className?: string;
}) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-muted text-sm font-semibold text-muted-foreground",
        className
      )}>
      {name.slice(0, 1).toUpperCase()}
      {state !== "failed" && (
        <img
          src={`/api/logo?ticker=${encodeURIComponent(ticker)}`}
          alt=""
          loading="lazy"
          onLoad={() => setState("ready")}
          onError={() => setState("failed")}
          className={cn(
            // Fundo branco: ha logos escuros com fundo transparente, que no
            // tema escuro desapareciam.
            "absolute inset-0 size-full bg-white object-cover transition-opacity",
            state === "loading" && "opacity-0"
          )}
        />
      )}
    </span>
  );
}
