/**
 * A forma de uma linha da barra lateral: a mesma para links e para accoes.
 * Num ficheiro so seu porque a Sidebar importa os dois toggles e os dois
 * toggles precisam disto -- dentro da Sidebar era um import circular.
 *
 * text-left: um <button> centra o texto por omissao, e uma etiqueta que parta
 * em duas linhas ficava centrada no meio de uma coluna alinhada a esquerda.
 */
export const SIDEBAR_ROW =
  "flex h-11 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";
