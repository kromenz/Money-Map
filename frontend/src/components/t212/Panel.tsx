import { cn } from "@/lib/utils";

/** O cartao desta pagina: titulo a esquerda, controlos a direita. */
export function Panel({
  title,
  actions,
  className,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // @container: as tabelas escolhem as colunas pela largura do cartao e nao
    // pela da janela, que nao sabe da barra lateral nem da segunda coluna.
    <section
      className={cn(
        "@container flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-5",
        className
      )}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
