"use client";

import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarIcon, ChevronDownIcon, PencilIcon, PlusIcon, TagIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isDeductionRow, readEntryAmount, signedEntryAmount } from "@/lib/entry-amount";
import { entryDateFor, isoToLocalDate, monthOfIso } from "@/lib/excel-date";
import { formatEur, monthYearLabel } from "@/lib/format";
import { groupCategories } from "@/lib/category-groups";
import {
  addLabel,
  defaultSection,
  entryTitle,
  sectionsPresent,
  SECTION_LABELS,
  type Section,
} from "@/lib/entry-sections";
import { localIsoDate } from "@/lib/new-year";
import { suggestNotes } from "@/lib/note-suggestions";
import { useHiddenValues } from "@/context/HiddenValuesContext";
import { addExpense } from "@/services/expense.service";
import { fetchNotes } from "@/services/notes.service";
import type { GridRow } from "@/types/budget";

const FIELD_LABEL = "text-sm font-medium text-muted-foreground";

/**
 * Registar um lancamento sem abrir o Excel.
 *
 * As categorias saem da grelha que ja esta carregada -- nenhum pedido novo. As
 * tres seccoes da folha servem-se aqui: a fila de botoes escolhe qual, e tudo
 * o que esta a jusante -- a rota, o localizador da celula, a fila de pendentes
 * -- ja era agnostico a seccao desde o inicio.
 *
 * Os dois campos de escolha sao o <Select> da casa e nao <select> nativos. O
 * nativo deixa a lista ao sistema operativo, que a desenha com as cores dele --
 * no tema escuro abria um painel branco no meio de uma pagina escura. O da casa
 * usa os tokens --popover e acompanha o tema.
 */
export function AddEntryBar({
  year,
  rows,
  onWritten,
  onPending,
}: {
  year: number;
  rows: GridRow[];
  onWritten: () => void;
  onPending: (count: number) => void;
}) {
  // null e nao "": e assim que o <Select.Value> sabe que ainda nao ha escolha e
  // mostra o placeholder em vez de uma linha vazia.
  const [categoryId, setCategoryId] = useState<string | null>(null);
  // A seccao ESCOLHIDA, que nao e a mesma coisa que a seccao em vigor la em
  // baixo. Comeca nula porque as linhas so chegam depois da primeira pintura.
  const [chosenSection, setChosenSection] = useState<Section | null>(null);
  const [amount, setAmount] = useState("");
  // O que foi comprado -- ou de onde veio o dinheiro. Vai para dentro da
  // formula da celula como N("..."), e e o que a lista do mes mostra depois --
  // sem ele a parcela fica anonima.
  const [note, setNote] = useState("");
  // O dia ESCOLHIDO (YYYY-MM-DD), que nao e a mesma coisa que o dia em vigor la
  // em baixo. Nulo ate se mexer no calendario.
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const calendarRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A lista so abre depois de se mexer no campo: aberta ao carregar a pagina
  // tapava o botao de submeter sem ninguem a ter pedido.
  const [notesOpen, setNotesOpen] = useState(false);
  // -1 e "nenhuma realcada": o Enter submete o formulario como sempre fez, e so
  // escolhe uma etiqueta depois de a seta ter descido ate ela.
  const [highlight, setHighlight] = useState(-1);
  const listId = useId();
  const amountId = useId();
  const noteId = useId();
  const categoryLabelId = useId();
  const dateLabelId = useId();
  const dateValueId = useId();

  const queryClient = useQueryClient();
  const hidden = useHiddenValues();
  // A lista inteira de uma vez e nao um pedido por letra: sao no maximo
  // duzentas etiquetas curtas, e filtrar em memoria e instantaneo.
  const { data: knownNotes } = useQuery({
    queryKey: ["budget-notes"],
    queryFn: fetchNotes,
  });

  const present = sectionsPresent(rows);
  // A escolha so vale enquanto a folha em vista tiver essa seccao. Trocar para
  // um ano cuja folha nao tem Savings deixava a barra presa numa lista vazia,
  // sem nada a dizer porque. Cair no defaultSection resolve-o sem por um efeito
  // a correr atras das linhas.
  const section =
    chosenSection !== null && present.includes(chosenSection)
      ? chosenSection
      : defaultSection(rows);

  const categories = section === null ? [] : rows.filter((r) => r.section === section);

  if (section === null || categories.length === 0) return null;

  // O `items` do Select serve so para o botao saber que texto mostrar depois de
  // escolhido -- sem isto o gatilho imprimia o categoryId cru.
  const categoryItems = categories.map((c) => ({
    value: c.categoryId,
    label: c.group === "" ? c.name : `${c.group} · ${c.name}`,
  }));

  // Agrupadas para a lista, pela ordem da primeira aparicao de cada grupo. Uma
  // lista plana de trinta e tal linhas com o grupo repetido em cada uma
  // ("Transportation · Fuel", "Transportation · Auto Insurance", ...) e comprida
  // de mais para ler e desperdica a largura toda a repetir a mesma palavra. Com
  // o grupo em cabecalho, cada linha fica so com o nome.
  const grouped = groupCategories(categories);

  // As categorias sao as da folha do ano em vista, por isso a data tambem tem
  // de ser desse ano: trocar de ano larga a data escolhida no outro. O mes sai
  // sempre da data, e assim os dois nunca discordam.
  const date = entryDateFor(chosenDate, year, localIsoDate());
  const month = monthOfIso(date);
  const day = isoToLocalDate(date);

  const suggestions = suggestNotes(knownNotes ?? [], note);
  const showSuggestions = notesOpen && suggestions.length > 0;

  // Negativo vale -- a Social Security e o IRS sao linhas de Income que
  // descontam. As regras todas moram no readEntryAmount.
  const { value: typed, valid: validAmount, tooManyDecimals } = readEntryAmount(amount);
  const ready = categoryId !== null && validAmount && !busy;

  // Numa linha que desconta o sinal poe-o a app: escreve-se "154" e grava-se
  // -154. O aviso por baixo do campo diz que isso vai acontecer -- um sinal
  // trocado em silencio so se descobria depois, na folha.
  const chosen = categories.find((c) => c.categoryId === categoryId);
  const deduction = chosen !== undefined && isDeductionRow(chosen);
  const value = signedEntryAmount(typed, deduction);

  // Mudar de seccao larga a categoria escolhida. Sem isto ficava um id da
  // seccao anterior em vigor: o `categories.find` la em baixo devolvia
  // undefined e o submit saia em silencio -- um clique que nao faz nada nem
  // diz porque.
  // Escolher uma sugestao escreve-a no campo tal e qual -- a lista poupa
  // teclas, nao corrige o que ja la esta.
  function pickNote(picked: string) {
    setNote(picked);
    setNotesOpen(false);
    setHighlight(-1);
  }

  function noteKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setNotesOpen(false);
      setHighlight(-1);
      return;
    }
    if (!showSuggestions) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // Da a volta nas duas pontas, e o -1 do fundo devolve o foco ao que foi
      // escrito -- descer ate ao fim nao pode prender ninguem na lista.
      const next = highlight + step;
      setHighlight(next < -1 ? suggestions.length - 1 : next % suggestions.length);
      return;
    }
    if (event.key === "Enter" && highlight >= 0) {
      // So aqui e que o Enter e roubado ao formulario: com uma etiqueta
      // realcada ele escolhe-a; sem nenhuma, submete como sempre.
      event.preventDefault();
      pickNote(suggestions[highlight].note);
    }
  }

  function pickSection(next: Section) {
    if (next === section) return;
    setChosenSection(next);
    setCategoryId(null);
    setError(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const category = categories.find((c) => c.categoryId === categoryId);
    if (!category || !validAmount) return;

    setBusy(true);
    setError(null);
    try {
      const result = await addExpense({
        year,
        month,
        // Da linha e nao do estado: e a seccao da categoria que de facto foi
        // escolhida, portanto nao ha maneira de as duas discordarem.
        section: category.section,
        group: category.group,
        name: category.name,
        amount: value,
        note: note.trim() === "" ? undefined : note.trim(),
        date,
      });

      const title = entryTitle(category.section, category.name);
      const details = [
        // Na receita o nome ja esta no titulo.
        ...(category.section === "income" ? [] : [category.name]),
        formatEur(value, hidden),
        `${day.getDate()} ${monthYearLabel(month - 1, year)}`,
      ].join(" · ");

      if (result.status === "written") {
        toast.success(`${title} added`, { description: details });
        setAmount("");
        setNote("");
        // A etiqueta acabada de escrever passa a poder ser sugerida na proxima.
        queryClient.invalidateQueries({ queryKey: ["budget-notes"] });
        onWritten();
      } else if (result.status === "pending") {
        // Ainda nao esta na folha: dizer "added" aqui era mentira.
        toast.info(`${title} waiting to be added`, {
          description: `${details}. The ${year} sheet can't be written right now.`,
        });
        setAmount("");
        setNote("");
        onPending(result.count);
      } else {
        setError(result.reason);
      }
    } catch {
      setError("the entry could not be saved");
    } finally {
      setBusy(false);
    }
  }

  return (
    // Em coluna e com etiquetas por cima de cada campo. Era uma fila de seis
    // controlos sem etiqueta, que se lia como uma barra de filtros; e a accao
    // mais frequente da app, e agora tem um painel so seu.
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h2 className="text-base font-semibold">Add an entry</h2>

      {/* Uma folha so com despesas nao ganha nada com um filtro de um botao so
          -- nesse caso o painel fica sem ele. */}
      {present.length > 1 && (
        <div
          role="group"
          aria-label="Section"
          className="relative flex items-center rounded-lg bg-muted p-1">
          {/* O realce e uma peca so que desliza, e nao o fundo de cada botao:
              e o que deixa ver de onde se veio e para onde se foi. Os botoes
              tem todos a mesma largura, por isso basta andar uma casa de 100%
              por seccao -- sem medir nada.

              Sem motion-reduce de proposito: o Windows do utilizador tem as
              animacoes desligadas e ele pediu esta mesmo assim. */}
          <span
            aria-hidden="true"
            className="absolute inset-y-1 left-1 rounded-lg bg-primary transition-transform duration-300 ease-out"
            style={{
              width: `calc((100% - 0.5rem) / ${present.length})`,
              transform: `translateX(${present.indexOf(section) * 100}%)`,
            }}
          />
          {present.map((s) => (
            <Button
              key={s}
              // Sem isto o botao herda o type="submit" do <form> e escolher a
              // seccao submetia o formulario.
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={s === section}
              onClick={() => pickSection(s)}
              className={`relative h-10 flex-1 basis-0 duration-300 ${
                s === section
                  ? "text-primary-foreground hover:bg-transparent hover:text-primary-foreground dark:hover:bg-transparent"
                  : ""
              }`}>
              {SECTION_LABELS[s]}
            </Button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={amountId} className={FIELD_LABEL}>
          Amount
        </label>
        <div className="relative">
          {/* O simbolo dentro do campo e nao ao lado: o valor e o unico numero
              do painel e sem ele lia-se como uma quantidade qualquer. */}
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-2xl font-semibold text-muted-foreground">
            €
          </span>
          <Input
            id={amountId}
            inputMode="decimal"
            placeholder="12,50"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={tooManyDecimals}
            aria-describedby={tooManyDecimals ? `${amountId}-error` : undefined}
            // O campo maior do painel: e o que se escreve sempre, e o unico
            // que nao tem valor por omissao.
            className="h-16 w-full pl-11 text-3xl font-bold tracking-tight tabular-nums md:text-3xl"
          />
        </div>
        {tooManyDecimals && (
          <p id={`${amountId}-error`} className="text-xs text-destructive">
            Use at most two decimal places
          </p>
        )}
        {deduction && (
          <p className="text-xs text-muted-foreground">
            {chosen.name} is a deduction
            {validAmount
              ? `: this will be written as ${formatEur(value, hidden)}`
              : ", so the amount will be subtracted"}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        {/* A etiqueta nao pode usar htmlFor: o gatilho do Select e um botao do
            base-ui, e e o aria-labelledby que o liga ao texto. */}
        <span id={categoryLabelId} className={FIELD_LABEL}>
          Category
        </span>
      <Select
        items={categoryItems}
        value={categoryId}
        onValueChange={(v) => setCategoryId(v)}>
        {/* data-[size=default]:h-11 e nao h-11: a altura do gatilho vem de uma
            regra com data-attribute, que ganha a uma classe simples. Um h-11 a
            seco era ignorado e o campo ficava mais baixo do que os outros. */}
        <SelectTrigger
          aria-labelledby={categoryLabelId}
          className="w-full px-3 data-[size=default]:h-11">
          <TagIcon className="text-muted-foreground" />
          <SelectValue placeholder="Choose a category…" />
        </SelectTrigger>
        {/*
          alignItemWithTrigger a false: por omissao o painel sobrepoe-se ao
          gatilho a alinhar a opcao escolhida por cima dele, o que com trinta e
          tal categorias o punha a tapar metade da pagina. Assim cai por baixo,
          como um menu normal.

          A largura deixa de ser a do gatilho (w-(--anchor-width) no
          ui/select.tsx) e passa a acompanhar o conteudo ate um tecto, porque os
          nomes desta folha sao longos ("Utilities (electric, gas, water,
          etc.)") e estavam a ser cortados a direito, sem sequer reticencias.
        */}
        <SelectContent
          alignItemWithTrigger={false}
          align="start"
          className="max-h-[22rem] w-auto min-w-(--anchor-width) max-w-[min(30rem,92vw)]">
          {grouped.map((g, i) => (
            <SelectGroup key={g.group || "__sem-grupo"}>
              {i > 0 && <SelectSeparator />}
              {g.group !== "" && <SelectLabel>{g.group}</SelectLabel>}
              {g.items.map((c) => (
                <SelectItem key={c.value} value={c.value} className="py-1.5">
                  <span className="truncate">{c.label}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={noteId} className={FIELD_LABEL}>
          What was it? <span className="font-normal">(optional)</span>
        </label>
      {/* A lista sai por baixo do campo e nao empurra o painel: um campo que
          muda de altura ao escrever fazia o botao de submeter fugir debaixo do
          rato. */}
      <div className="relative">
        <PencilIcon className="pointer-events-none absolute inset-y-0 left-3 my-auto size-3.5 text-muted-foreground" />
        <Input
          id={noteId}
          placeholder="Weekly shop"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setNotesOpen(true);
            setHighlight(-1);
          }}
          onFocus={() => setNotesOpen(true)}
          // Fecha um instante depois: sem isto o blur matava a lista antes de o
          // clique nela chegar a acontecer.
          onBlur={() => window.setTimeout(() => setNotesOpen(false), 120)}
          onKeyDown={noteKeyDown}
          role="combobox"
          aria-expanded={showSuggestions}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            highlight >= 0 ? `${listId}-${highlight}` : undefined
          }
          // 60 e o mesmo limite que a rota impoe. Cortar aqui tambem evita
          // que o utilizador escreva 200 caracteres e so depois descubra que
          // a folha guardou 60.
          maxLength={60}
          className="h-11 w-full pl-9"
        />

        {showSuggestions && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Labels you have used"
            className="absolute inset-x-0 top-12 z-20 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
            {suggestions.map((s, i) => (
              <li key={s.note}>
                <button
                  type="button"
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === highlight}
                  // O rato so escolhe ao levantar, mas o campo perde o foco ao
                  // carregar. Travar o mousedown mantem o foco onde estava e
                  // deixa o clique chegar ao fim.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => pickNote(s.note)}
                  className={`flex w-full items-baseline justify-between gap-2 rounded-sm px-2 py-2.5 text-left text-sm ${
                    i === highlight ? "bg-accent text-accent-foreground" : ""
                  }`}>
                  <span className="truncate">{s.note}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    ×{s.uses}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span id={dateLabelId} className={FIELD_LABEL}>
          Date
        </span>
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          {/* As classes do SelectTrigger, para os campos do painel ficarem
              iguais. Os dois ids: a etiqueta sozinha escondia o dia escolhido
              de quem usa um leitor de ecra. */}
          <PopoverTrigger
            type="button"
            aria-labelledby={`${dateLabelId} ${dateValueId}`}
            className="flex h-11 w-full items-center gap-1.5 rounded-lg border border-input bg-transparent px-3 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50">
            <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
            <span id={dateValueId} className="flex-1 text-left">
              {day.getDate()} {monthYearLabel(month - 1, year)}
            </span>
            <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
          </PopoverTrigger>
          {/* O foco vai para o dia escolhido e nao para a seta do mes
              anterior. Nao se usa o autoFocus do calendario: esse foca antes de
              o painel estar no sitio, e a pagina saltava para o topo. */}
          <PopoverContent
            ref={calendarRef}
            initialFocus={() =>
              calendarRef.current?.querySelector<HTMLElement>("[data-selected=true] button") ?? true
            }
            aria-labelledby={dateLabelId}>
            <Calendar
              mode="single"
              // required: carregar no dia ja escolhido fecha, nao o apaga.
              required
              selected={day}
              defaultMonth={day}
              startMonth={new Date(year, 0, 1)}
              endMonth={new Date(year, 11, 1)}
              onSelect={(picked) => {
                setChosenDate(localIsoDate(picked));
                setDateOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* O botao diz o mes e o ano de destino. O mes da data e o ano em foco
          podem nao ser os do titulo da pagina -- a data comeca em hoje -- e um
          lancamento no mes errado so se descobria depois, na folha. */}
      <Button type="submit" size="lg" disabled={!ready} className="h-12 w-full px-4 text-[0.95rem]">
        <PlusIcon />
        {busy
          ? "Adding…"
          : `${addLabel(section)} to ${monthYearLabel(month - 1, year)}`}
      </Button>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
