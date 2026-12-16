"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/**
 * A lista inteira num pop-up. Abrir a lista no proprio cartao esticava a pagina
 * e, com ela, o grafico do lado, que acompanha a altura da linha.
 */
export function ShowAllDialog({
  title,
  detail,
  count,
  className,
  children,
}: {
  title: string;
  detail?: string;
  count: number;
  /** A largura do pop-up. */
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger
        render={<Button type="button" variant="outline" className="mt-auto h-10 w-full" />}>
        Show all {count}
      </DialogTrigger>
      <DialogContent className={className}>
        <div className="flex min-h-16 flex-wrap items-center gap-x-3 border-b py-3 pr-16 pl-5">
          <DialogTitle>{title}</DialogTitle>
          {detail && <span className="text-sm text-muted-foreground tabular-nums">{detail}</span>}
        </div>
        {/* tabIndex: uma lista sem nada clicavel tambem se percorre com as setas. */}
        <div
          tabIndex={0}
          className="@container min-h-0 overflow-y-auto overscroll-contain rounded-b-xl px-5 pb-5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
