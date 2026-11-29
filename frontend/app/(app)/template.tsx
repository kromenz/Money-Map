"use client";

import { MotionConfig, motion } from "framer-motion";

/**
 * O esbatimento de pagina, so para o conteudo. O template da raiz fica acima
 * da moldura e nao volta a montar ao navegar ca dentro, portanto sem este as
 * paginas trocavam a seco; com ele, a barra lateral fica quieta e so o
 * conteudo entra.
 *
 * reducedMotion="user" pela mesma razao do login: desliga a animacao no
 * provider em vez de ramificar no render, que partia a hidratacao.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18, ease: "easeOut" }}>
        {children}
      </motion.div>
    </MotionConfig>
  );
}
