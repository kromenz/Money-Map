"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIDEBAR_ROW } from "@/components/shell/sidebar-row";

const ORDER = ["system", "light", "dark"] as const;
type Mode = (typeof ORDER)[number];

const ICON: Record<Mode, typeof Sun> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

const LABEL: Record<Mode, string> = {
  system: "System theme",
  light: "Light theme",
  dark: "Dark theme",
};

export function ThemeToggle({ withLabel = false }: { withLabel?: boolean }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // O tema so e conhecido no browser. Ate montar, servidor e cliente
  // renderizam o mesmo icone neutro, senao ha mismatch na hidratacao.
  useEffect(() => setMounted(true), []);

  const mode: Mode =
    mounted && ORDER.includes(theme as Mode) ? (theme as Mode) : "system";
  const Icon = ICON[mode];
  const cycle = () => setTheme(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]);

  // Na barra lateral o texto diz o tema em vigor, como o icone: sao tres
  // estados em roda, e dizer "o proximo" obrigava a decorar a ordem.
  if (withLabel) {
    return (
      <button
        type="button"
        aria-label={`${LABEL[mode]}, click to change`}
        onClick={cycle}
        className={SIDEBAR_ROW}>
        <Icon className="size-[18px] shrink-0" />
        {LABEL[mode]}
      </button>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      title={LABEL[mode]}
      aria-label={`${LABEL[mode]}, click to change`}
      onClick={cycle}>
      <Icon className="size-4" />
    </Button>
  );
}
