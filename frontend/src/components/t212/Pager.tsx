import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pager({
  offset,
  size,
  total,
  empty,
  onChange,
}: {
  offset: number;
  size: number;
  /** undefined enquanto a primeira pagina nao chega. */
  total: number | undefined;
  empty: string;
  onChange: (offset: number) => void;
}) {
  if (total === undefined) return null;
  if (total === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;

  return (
    <div className="mt-auto flex items-center justify-between text-sm text-muted-foreground">
      <span className="tabular-nums">
        {offset + 1}–{Math.min(offset + size, total)} of {total}
      </span>
      <div className="flex gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10"
          aria-label="Previous page"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - size))}>
          <ChevronLeftIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-10"
          aria-label="Next page"
          disabled={offset + size >= total}
          onClick={() => onChange(offset + size)}>
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  );
}
