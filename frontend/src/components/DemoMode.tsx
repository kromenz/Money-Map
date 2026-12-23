"use client";

import { useEffect } from "react";
import { Presentation } from "lucide-react";
import { SIDEBAR_ROW } from "@/components/shell/sidebar-row";
import { DEMO_STORAGE_KEY, isDemoMode, switchDemoMode } from "@/demo/mode";

/**
 * Liga e desliga os dados de demonstracao, para mostrar a app a outras pessoas
 * sem expor o orcamento e a carteira verdadeiros.
 *
 * Le o modo directamente, sem estado: a moldura so desenha isto depois de a
 * sessao estar retomada, ja do lado do browser, e mudar de modo recarrega a
 * pagina.
 */
export function DemoToggle() {
  const demo = isDemoMode();
  return (
    <button
      type="button"
      aria-pressed={demo}
      onClick={() => switchDemoMode(!demo)}
      className={SIDEBAR_ROW}>
      <Presentation className="size-[18px] shrink-0" />
      {demo ? "Exit demo mode" : "Demo mode"}
    </button>
  );
}

/**
 * A faixa que diz, em todas as paginas, que os numeros nao sao verdadeiros.
 * Sem ela, quem deixasse o modo ligado podia tomar os dados inventados pelos
 * seus.
 */
export function DemoBanner() {
  // O modo e por browser: ligado ou desligado noutro separador, este ficava a
  // mostrar dados de um modo com o aviso do outro. Recarrega para acompanhar.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === DEMO_STORAGE_KEY) window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  if (!isDemoMode()) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-40 -mx-6 -mt-6 mb-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-primary px-6 py-2 text-sm font-medium text-primary-foreground lg:-mx-8 lg:-mt-8">
      <span>Demo data — nothing here is real</span>
      <button
        type="button"
        onClick={() => switchDemoMode(false)}
        className="rounded-md px-2 py-0.5 underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-primary-foreground">
        Exit demo mode
      </button>
    </div>
  );
}
