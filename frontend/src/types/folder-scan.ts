export type FolderScanImport = { file: string; year: number };

export type FolderScanFailure = {
  file: string;
  /** O ano que o ficheiro reclamava, quando se chegou a saber. */
  year: number | null;
  reason: string;
};

export type FolderScanResult = {
  imported: FolderScanImport[];
  failed: FolderScanFailure[];
  /**
   * Os anos com livro na pasta (`<ano>.xlsx`), ou null se a pasta nao se leu.
   * E daqui que o botao do ano novo sabe o que falta: a lista dos anos com
   * movimentos nao serve, porque um gasto registado em janeiro poe la o ano
   * novo sem o livro existir.
   */
  workbooks: number[] | null;
};

export type FolderScanResponse =
  | { status: "not-configured" }
  | { status: "unauthenticated" }
  | ({ status: "done"; fromCache: boolean } & FolderScanResult);
