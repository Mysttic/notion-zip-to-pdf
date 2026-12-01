# Notion ZIP to PDF

[English](README.md) · **Polski**

**Zamienia stronę z Notion razem ze wszystkimi podstronami w jeden plik PDF.** Wrzucasz eksport
HTML, dostajesz jeden dokument, w którym każda podstrona jest ponumerowaną sekcją, ze spisem
treści, numerami stron i zakładkami.

**Wypróbuj:** [notion-zip-to-pdf.vercel.app](https://notion-zip-to-pdf.vercel.app)

![Strona wysyłki z wybranym eksportem i ustawieniami dokumentu](docs/img/app.png)

Eksport do PDF w Notion sprawdza się dla pojedynczej strony. Gdy strona ma podstrony, Notion
pozwala wyeksportować ją tylko jako HTML: folder osobnych plików, który trudno wydrukować jako
jeden dokument. To narzędzie bierze ten ZIP i składa z niego dokument, którego Notion nie robi.

- **Podstrony stają się sekcjami.** Struktura folderów eksportu zamienia się w sekcje
  numerowane 1, 1.1, 1.1.1, w kolejności, w jakiej każda strona linkuje do swoich podstron.
  Wiersze bazy danych osadzonej na stronie trafiają za tę stronę.
- **Spis treści z numerami stron.** Każda pozycja pokazuje stronę, na której zaczyna się
  sekcja, i jest do niej odnośnikiem.
- **Zakładki i działające odnośniki.** Zakładki PDF odwzorowują drzewo sekcji i nagłówki
  wewnątrz stron. Link z jednej strony Notion do innej przenosi do jej sekcji w PDF.
- **Wygląda jak Notion.** Dokument używa arkusza stylów z eksportu Notion: callouty, tabele,
  kod, listy zadań, kolumny, obrazy, ikony stron i równania zachowują swój wygląd. Bloki
  zwijane są drukowane rozwinięte.
- **Gotowy do druku.** A4 lub Letter, numery stron w stopce, opcjonalna strona tytułowa oraz
  nowa strona przed każdym rozdziałem, przed każdą podstroną albo tylko tam, gdzie kończy się
  treść.
- **Nic nie zostaje na serwerze.** Archiwum jest przetwarzane w pamięci, a PDF wraca prosto do
  Ciebie, zobacz [Co dzieje się z Twoimi notatkami](#co-dzieje-się-z-twoimi-notatkami).

![Trzy strony skonwertowanego eksportu: spis treści, strona główna i rozdział z podrozdziałem](docs/img/pdf.png)

## Jak używać

1. W Notion otwórz stronę nadrzędną tego, co chcesz skonwertować, potem **•••** w prawym
   górnym rogu, **Export**.
2. Ustaw **Export format** na **HTML**, włącz **Include subpages** oraz **Create folders for
   subpages** i wyeksportuj.
3. Pobrany plik ZIP, bez rozpakowywania, przeciągnij na stronę, dostosuj ustawienia i kliknij
   „Konwertuj do PDF”. PDF pobierze się sam.

Eksport bez folderów dla podstron też zadziała: hierarchia jest wtedy odczytywana z odnośników
do podstron. Duże eksporty, które Notion dzieli na pliki `Export-...-Part-N.zip` wewnątrz
jednego archiwum, również są rozpakowywane.

| Ustawienie | Domyślnie |
|---|---|
| Tytuł dokumentu | tytuł strony nadrzędnej |
| Format strony | A4 |
| Nowa strona | przed każdym rozdziałem |
| Strona tytułowa | włączona |
| Numeracja sekcji | włączona |
| Spis treści z numerami stron | włączony |
| Poziomy w spisie treści | 3 |
| Nagłówek spisu treści | „Spis treści” |
| Usuń z treści odnośniki do podstron | włączone |

Ostatnie ustawienie usuwa bloki „link do strony”, bo każda z tych podstron i tak pojawia się
dalej jako osobna sekcja. Odnośniki wpisane w tekst zostają i prowadzą do miejsc w PDF.

Limity: ZIP może mieć do 100 MB, a po rozpakowaniu do 400 MB. Konwersja trwa zwykle kilka
sekund; eksport z dużą liczbą dużych obrazów może potrwać minutę lub dwie.

## Co dzieje się z Twoimi notatkami

Po konwersji aplikacja nic u siebie nie przechowuje. Szczegółowo:

- **Archiwum do 4 MB** jest wysyłane w samym żądaniu konwersji i pozostaje w pamięci funkcji
  serwera. Strony są scalane i drukowane w pamięci, PDF wraca w odpowiedzi, a nic nie jest
  zapisywane na dysku ani w żadnym magazynie danych. Przeglądarka bez okna, która drukuje PDF,
  ma wyłączoną pamięć podręczną i dostaje każdy plik z pamięci; jej tymczasowy profil jest
  usuwany, gdy zamyka się po każdej konwersji.
- **Archiwum powyżej 4 MB** nie zmieści się w żądaniu, bo funkcje Vercel przyjmują najwyżej
  4,5 MB. Przeglądarka najpierw wysyła je do prywatnego magazynu
  [Vercel Blob](https://vercel.com/docs/vercel-blob) pod losową nazwą. Prywatny oznacza brak
  publicznego adresu: odczytać go może tylko serwer aplikacji. Konwersja odczytuje archiwum i
  usuwa je zaraz potem, niezależnie od tego, czy się udała. Jeśli konwersja w ogóle się nie
  odbędzie, na przykład gdy karta zostanie zamknięta w trakcie wysyłki, plik usunie się sam:
  każde wysłane archiwum ma ustawiony czas życia jednego dnia, który Vercel egzekwuje o
  północy UTC, więc znika najpóźniej po 2 dniach.
- **PDF** trafia do Twojej przeglądarki i jest trzymany tylko tam, w pamięci, dopóki go nie
  pobierzesz albo nie zamkniesz strony.
- **Bez kont, ciasteczek i analityki.** Aplikacja nie zapisuje w logach niczego o udanej
  konwersji. Nieoczekiwany błąd serwera zostawia w logach techniczny komunikat błędu, bez
  nazwy pliku i jego treści.
- **Co widzi hosting.** Vercel prowadzi standardowe logi żądań, takie jak czas, adres i status
  odpowiedzi, przez okres zależny od planu. Funkcje i magazyn Blob działają w regionie `iad1`
  (Waszyngton, USA).
- **Obrazy, do których eksport tylko linkuje.** Obrazy zawarte w ZIP są czytane z niego. Obraz,
  do którego eksport odwołuje się adresem internetowym (osadzony w Notion z adresu URL),
  serwer pobiera w trakcie drukowania PDF, więc jego serwer widzi żądanie z Vercel, a nie od
  Ciebie. To samo dotyczy arkusza stylów KaTeX, gdy eksport zawiera równania. Nic więcej nie
  wychodzi na zewnątrz: archiwum jest traktowane jako niezaufane, więc jego skrypty nigdy się
  nie uruchamiają, a każde inne żądanie jest blokowane.

Jeśli chcesz mieć pełną kontrolę, uruchom aplikację na swoim komputerze albo wdroż własną
kopię, opis poniżej.

## Jak to działa

1. **Rozpakowanie.** ZIP jest rozpakowywany w pamięci biblioteką
   [fflate](https://github.com/101arrowz/fflate). Zostają tylko strony i obrazy; załączniki i
   kopie baz danych w CSV są pomijane. Zagnieżdżone części eksportu są otwierane, ścieżki
   wychodzące poza archiwum odrzucane, a rozmiar i liczba plików sprawdzane z limitami.
2. **Odtworzenie drzewa.** Notion trzyma podstrony pliku `Strona abc123.html` w folderze
   `Strona abc123/`, więc rodzicem każdej strony jest najbliższy folder, który ma plik HTML o
   tej samej nazwie. Eksporty bez folderów korzystają z odnośników do podstron. Podstrony są
   ułożone tak, jak linkuje do nich rodzic; strony, do których nikt nie linkuje, trafiają na
   koniec.
3. **Scalenie.** Wszystkie strony trafiają do jednego dokumentu HTML, każda jako sekcja z
   numerem i identyfikatorem. Nagłówki wewnątrz strony schodzą poziom niżej niż jej tytuł,
   odnośniki między stronami prowadzą do tych identyfikatorów, a skrypty, ramki, formularze i
   obsługa zdarzeń są usuwane.
4. **Druk.** Dokument drukuje Chromium bez okna:
   [@sparticuz/chromium](https://github.com/Sparticuz/chromium) na Vercel, a lokalnie
   zainstalowany Chrome. JavaScript jest wyłączony, a każde żądanie obsługiwane z pamięci.
   Fonty są dołączone (Inter, JetBrains Mono i Twemoji dla ikon stron), więc PDF wygląda
   wszędzie tak samo.
5. **Numery stron.** Pierwszy wydruk służy tylko do pomiaru: nazwane miejsca docelowe w PDF
   mówią, na której stronie zaczyna się każda sekcja. Te numery trafiają do spisu treści,
   dokument jest drukowany ponownie, a [pdf-lib](https://pdf-lib.js.org) dodaje zakładki
   zbudowane z drzewa sekcji.

| Ścieżka | Co robi |
|---|---|
| `app/page.tsx` | strona wysyłki i ustawienia |
| `app/api/upload/route.ts` | krótkotrwałe tokeny do wysyłki do Vercel Blob |
| `app/api/convert/route.ts` | konwersja: odczyt archiwum, zwrot PDF, usunięcie wysłanego pliku |
| `lib/unzip.ts` | rozpakowanie z limitami |
| `lib/notion.ts` | drzewo stron i scalony dokument |
| `lib/print-css.ts` | style druku: format strony, okładka, spis treści, sekcje |
| `lib/pdf.ts` | druk w Chromium, numery stron w spisie treści, zakładki |
| `lib/fonts.ts` | dołączone fonty podawane przeglądarce z pamięci |
| `scripts/make-fixture.mjs` | tworzy przykładowy eksport do testów |

## Uruchomienie lokalne

Wymaga Node.js 22 i Google Chrome.

```powershell
npm install
npm run dev
```

Otwórz [http://localhost:3000](http://localhost:3000). Jeśli Chrome nie zostanie znaleziony,
wskaż w `.env.local` zmienną `CHROME_PATH` do Chrome lub Edge. Lokalnie nie ma limitu 4 MB i
magazyn Blob nie jest potrzebny. `npm run fixture` zapisuje przykładowy eksport do
`fixtures/notion-export.zip`.

## Własna kopia na Vercel

1. Zaimportuj repozytorium w Vercel. Next.js zostanie wykryty, ustawienia nie są potrzebne.
2. Archiwa do 4 MB działają od razu. Dla większych utwórz prywatny magazyn Blob i podłącz go do
   projektu, co ustawi `BLOB_READ_WRITE_TOKEN`:

   ```powershell
   vercel blob create-store notion-zip-uploads --access private --yes
   ```

3. Opcjonalnie zmień limity zmiennymi `MAX_ZIP_MB` i `MAX_UNZIPPED_MB`, zobacz
   [.env.example](.env.example).

Funkcja konwersji może działać do 300 sekund (`maxDuration` w `app/api/convert/route.ts`).

## Znane ograniczenia

- Bloki kodu tracą kolorowanie składni: eksport Notion koloruje je skryptem, a skrypty tu się
  nie uruchamiają.
- Na Vercel nie ma fontów dla chińskiego, japońskiego i koreańskiego, więc taki tekst może się
  nie wydrukować.

## Podziękowania

[Inter](https://rsms.me/inter/) i [JetBrains Mono](https://www.jetbrains.com/lp/mono/) na
licencji SIL Open Font License 1.1, grafiki [Twemoji](https://github.com/jdecked/twemoji) na
licencji CC BY 4.0 (w wersji
[twemoji-colr-font](https://github.com/mrdrogdrog/twemoji-color-font)),
[@sparticuz/chromium](https://github.com/Sparticuz/chromium) na licencji MIT.

Projekt nie jest powiązany z Notion Labs, Inc. ani przez nią wspierany. Notion jest znakiem
towarowym Notion Labs, Inc.

## Licencja

MIT, zobacz [LICENSE](LICENSE).
