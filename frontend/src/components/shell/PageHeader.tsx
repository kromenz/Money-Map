/**
 * O unico sitio que desenha titulos de pagina. Cada pagina tinha o seu, com
 * tamanhos diferentes, e a app lia-se como tres apps.
 */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  /** Ao lado do titulo, mais apagado -- o ano, na pagina do mes. */
  subtitle?: string;
  /** Os controlos da pagina, alinhados a direita. */
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <h1 className="text-3xl font-bold tracking-tight">
        {title}
        {subtitle && (
          <span className="ml-2 font-medium text-muted-foreground">{subtitle}</span>
        )}
      </h1>
      {children && (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      )}
    </header>
  );
}
