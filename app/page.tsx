'use client';

import { upload } from '@vercel/blob/client';
import { useEffect, useState, type DragEvent } from 'react';
import { DEFAULT_OPTIONS, type ConvertOptions, type PageBreakMode, type PaperFormat } from '@/lib/options';

type Phase = 'idle' | 'uploading' | 'converting' | 'done' | 'error';

interface UploadConfig {
  blob: boolean;
  directLimit: number;
  maxZip: number;
}

interface Result {
  url: string;
  name: string;
  size: number;
  pdfPages: string;
  notionPages: string;
}

const MB = 1024 * 1024;
const MULTIPART_BYTES = 16 * MB;

function formatSize(bytes: number): string {
  return bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;
}

function download(url: string, name: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [options, setOptions] = useState<ConvertOptions>(DEFAULT_OPTIONS);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [dragging, setDragging] = useState(false);

  const busy = phase === 'uploading' || phase === 'converting';

  useEffect(() => {
    if (phase !== 'converting') return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    return () => {
      if (result) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  function set<K extends keyof ConvertOptions>(key: K, value: ConvertOptions[K]) {
    setOptions((current) => ({ ...current, [key]: value }));
  }

  function pick(candidate: File | undefined) {
    if (!candidate || busy) return;
    if (!/\.zip$/i.test(candidate.name)) {
      setError('Wybierz plik ZIP z eksportu Notion.');
      setPhase('error');
      return;
    }
    setFile(candidate);
    setResult(null);
    setError('');
    setPhase('idle');
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files[0]);
  }

  async function send(source: File): Promise<Response> {
    const config = (await fetch('/api/upload').then((response) => response.json())) as UploadConfig;
    if (source.size > config.maxZip) {
      throw new Error(`Plik przekracza limit ${Math.round(config.maxZip / MB)} MB.`);
    }

    if (source.size <= config.directLimit) {
      const form = new FormData();
      form.append('file', source);
      form.append('options', JSON.stringify(options));
      setPhase('converting');
      return fetch('/api/convert', { method: 'POST', body: form });
    }

    if (!config.blob) {
      throw new Error(
        `Pliki powyżej ${Math.round(config.directLimit / MB)} MB wymagają Vercel Blob. ` +
          'Podłącz do projektu prywatny Blob store.',
      );
    }
    const pathname = `uploads/${crypto.randomUUID()}.zip`;
    await upload(pathname, source, {
      access: 'private',
      handleUploadUrl: '/api/upload',
      contentType: 'application/zip',
      // Bigger archives go up in parallel parts, with retries per part.
      multipart: source.size > MULTIPART_BYTES,
      onUploadProgress: (event) => setProgress(Math.round(event.percentage)),
    });
    setPhase('converting');
    return fetch('/api/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pathname, name: source.name, options }),
    });
  }

  async function convert() {
    if (!file || busy) return;
    setPhase('uploading');
    setProgress(0);
    setError('');
    setResult(null);
    try {
      const response = await send(file);
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `Błąd serwera (${response.status}).`);
      }
      const blob = await response.blob();
      const name = decodeURIComponent(response.headers.get('X-File-Name') ?? '') || 'dokument.pdf';
      const url = URL.createObjectURL(blob);
      setResult({
        url,
        name,
        size: blob.size,
        pdfPages: response.headers.get('X-Pdf-Pages') ?? '',
        notionPages: response.headers.get('X-Notion-Pages') ?? '',
      });
      setPhase('done');
      download(url, name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Konwersja nie powiodła się.');
      setPhase('error');
    }
  }

  return (
    <main className="shell">
      <header className="intro">
        <h1>Notion ZIP → PDF</h1>
        <p>
          Wrzuć eksport HTML z Notion. Podstrony staną się ponumerowanymi sekcjami jednego dokumentu PDF ze spisem
          treści i zakładkami.
        </p>
      </header>

      <label
        className={`drop${dragging ? ' drop-active' : ''}${file ? ' drop-filled' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input
          type="file"
          accept=".zip,application/zip"
          disabled={busy}
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        {file ? (
          <>
            <strong>{file.name}</strong>
            <span>{formatSize(file.size)} · kliknij, aby zmienić plik</span>
          </>
        ) : (
          <>
            <strong>Przeciągnij plik ZIP tutaj</strong>
            <span>albo kliknij, aby wybrać</span>
          </>
        )}
      </label>

      <details className="help">
        <summary>Jak wyeksportować stronę z Notion</summary>
        <ol>
          <li>Otwórz stronę główną dokumentacji, menu „•••” w prawym górnym rogu, „Export”.</li>
          <li>Export format: HTML. Włącz „Include subpages” oraz „Create folders for subpages”.</li>
          <li>Pobrany plik ZIP wrzuć powyżej, bez rozpakowywania.</li>
        </ol>
      </details>

      <details className="help">
        <summary>Co dzieje się z plikiem</summary>
        <ul>
          <li>Plik jest przetwarzany w pamięci serwera i nigdzie nie jest zapisywany. Gotowy PDF trafia prosto do Ciebie.</li>
          <li>
            Pliki powyżej 4 MB czekają na konwersję w prywatnym magazynie Vercel Blob. Znikają zaraz po niej, a gdy
            konwersja się nie odbędzie, usuwają się same najpóźniej po 2 dniach.
          </li>
          <li>Bez kont, ciasteczek i analityki. Serwer działa na Vercel, w regionie USA.</li>
        </ul>
      </details>

      <fieldset className="options" disabled={busy}>
        <legend>Ustawienia dokumentu</legend>

        <label className="field field-wide">
          <span>Tytuł dokumentu</span>
          <input
            type="text"
            value={options.title}
            placeholder="Domyślnie: tytuł strony głównej"
            maxLength={200}
            onChange={(event) => set('title', event.target.value)}
          />
        </label>

        <label className="field">
          <span>Format strony</span>
          <select value={options.format} onChange={(event) => set('format', event.target.value as PaperFormat)}>
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
          </select>
        </label>

        <label className="field">
          <span>Nowa strona</span>
          <select value={options.pageBreaks} onChange={(event) => set('pageBreaks', event.target.value as PageBreakMode)}>
            <option value="chapter">Przed każdym rozdziałem</option>
            <option value="all">Przed każdą podstroną</option>
            <option value="none">Bez wymuszania</option>
          </select>
        </label>

        <label className="check">
          <input type="checkbox" checked={options.cover} onChange={(event) => set('cover', event.target.checked)} />
          <span>Strona tytułowa</span>
        </label>

        <label className="check">
          <input type="checkbox" checked={options.numbering} onChange={(event) => set('numbering', event.target.checked)} />
          <span>Numeracja sekcji (1, 1.1, 1.1.1)</span>
        </label>

        <label className="check">
          <input type="checkbox" checked={options.toc} onChange={(event) => set('toc', event.target.checked)} />
          <span>Spis treści z numerami stron</span>
        </label>

        <label className="check">
          <input
            type="checkbox"
            checked={options.dropChildLinks}
            onChange={(event) => set('dropChildLinks', event.target.checked)}
          />
          <span>Usuń z treści odnośniki do podstron</span>
        </label>

        {options.toc && (
          <>
            <label className="field">
              <span>Nagłówek spisu treści</span>
              <input
                type="text"
                value={options.tocTitle}
                maxLength={80}
                onChange={(event) => set('tocTitle', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Poziomy w spisie treści</span>
              <select value={options.tocDepth} onChange={(event) => set('tocDepth', Number(event.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((depth) => (
                  <option key={depth} value={depth}>
                    {depth}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </fieldset>

      <button className="primary" type="button" disabled={!file || busy} onClick={convert}>
        {phase === 'uploading' && `Wysyłanie… ${progress}%`}
        {phase === 'converting' && `Konwersja… ${seconds} s`}
        {!busy && 'Konwertuj do PDF'}
      </button>

      <div className="status" role="status" aria-live="polite">
        {phase === 'converting' && <p>Duże eksporty z wieloma obrazami mogą potrzebować minuty lub dwóch.</p>}
        {phase === 'error' && <p className="error">{error}</p>}
        {phase === 'done' && result && (
          <p className="done">
            Gotowe: <strong>{result.name}</strong> ({formatSize(result.size)}
            {result.pdfPages && `, ${result.pdfPages} str.`}
            {result.notionPages && `, podstron Notion: ${result.notionPages}`}).{' '}
            <a href={result.url} download={result.name}>
              Pobierz ponownie
            </a>
          </p>
        )}
      </div>

      <footer className="foot">
        <a href="https://github.com/Mysttic/notion-zip-to-pdf">Kod źródłowy i dokumentacja na GitHub</a>
      </footer>
    </main>
  );
}
