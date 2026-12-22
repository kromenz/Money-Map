"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_SETTINGS, parseSettings, type ProjectionSettings } from "@/lib/projection";

const STORAGE_KEY = "moneymap.projection";

/**
 * Os ajustes da projecao, guardados neste browser.
 *
 * Arranca com os valores de inicio e so le o localStorage num efeito, pelo
 * mesmo motivo do HiddenValuesContext: le-lo no initializer dava um estado
 * diferente do que o servidor renderizou.
 */
export function useProjectionSettings(): [ProjectionSettings, (next: ProjectionSettings) => void] {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  useEffect(() => {
    try {
      setSettings(parseSettings(window.localStorage.getItem(STORAGE_KEY)));
    } catch {
      // Modo privado ou armazenamento bloqueado: ficam os valores de inicio, e
      // os ajustes valem ate a pagina fechar.
    }
  }, []);

  const save = useCallback((next: ProjectionSettings) => {
    setSettings(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ver acima.
    }
  }, []);

  return [settings, save];
}
