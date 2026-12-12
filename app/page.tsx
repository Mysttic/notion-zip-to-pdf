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
      setError('Pick the ZIP file of a Notion export.');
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
      throw new Error(`The file is over the ${Math.round(config.maxZip / MB)} MB limit.`);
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
        `Files over ${Math.round(config.directLimit / MB)} MB need Vercel Blob. ` +
          'Connect a private Blob store to the project.',
      );
    }
    const pathname = `uploads/${crypto.randomUUID()}.zip`;
    try {
      await upload(pathname, source, {
        access: 'private',
        handleUploadUrl: '/api/upload',
        contentType: 'application/zip',
        // Bigger archives go up in parallel parts, with retries per part.
        multipart: source.size > MULTIPART_BYTES,
        onUploadProgress: (event) => setProgress(Math.round(event.percentage)),
      });
    } catch {
      // The SDK hides the status code, so a rate limit and a network failure look the same here.
      throw new Error('The upload failed. Try again in a few minutes.');
    }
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
      if (response.status === 429) {
        throw new Error('Too many conversions in a short time. Try again in a few minutes.');
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `Server error (${response.status}).`);
      }
      const blob = await response.blob();
      const name = decodeURIComponent(response.headers.get('X-File-Name') ?? '') || 'document.pdf';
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
      setError(cause instanceof Error ? cause.message : 'The conversion failed.');
      setPhase('error');
    }
  }

  return (
    <main className="shell">
      <header className="intro">
        <h1>Notion ZIP → PDF</h1>
        <p>
          Drop a Notion HTML export. Subpages become numbered sections of one PDF, with a table of contents and
          bookmarks.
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
            <span>{formatSize(file.size)} · click to pick another file</span>
          </>
        ) : (
          <>
            <strong>Drop the ZIP file here</strong>
            <span>or click to pick one</span>
          </>
        )}
      </label>

      <details className="help">
        <summary>How to export a page from Notion</summary>
        <ol>
          <li>Open the top page of your docs, then the “•••” menu in the top right corner, “Export”.</li>
          <li>Export format: HTML. Turn on “Include subpages” and “Create folders for subpages”.</li>
          <li>Drop the downloaded ZIP above, without unpacking it.</li>
        </ol>
      </details>

      <details className="help">
        <summary>What happens to your file</summary>
        <ul>
          <li>The file is processed in server memory and never saved anywhere. The finished PDF goes straight back to you.</li>
          <li>
            Files over 4 MB wait for the conversion in a private Vercel Blob store. They are deleted right after it, and
            if the conversion never happens, they delete themselves within 2 days.
          </li>
          <li>No accounts, cookies or analytics. The server runs on Vercel, in a US region.</li>
        </ul>
      </details>

      <fieldset className="options" disabled={busy}>
        <legend>Document settings</legend>

        <label className="field field-wide">
          <span>Document title</span>
          <input
            type="text"
            value={options.title}
            placeholder="Default: title of the top page"
            maxLength={200}
            onChange={(event) => set('title', event.target.value)}
          />
        </label>

        <label className="field">
          <span>Paper size</span>
          <select value={options.format} onChange={(event) => set('format', event.target.value as PaperFormat)}>
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
          </select>
        </label>

        <label className="field">
          <span>Start a new page</span>
          <select value={options.pageBreaks} onChange={(event) => set('pageBreaks', event.target.value as PageBreakMode)}>
            <option value="chapter">Before each chapter</option>
            <option value="all">Before each subpage</option>
            <option value="none">Only where the content ends</option>
          </select>
        </label>

        <label className="check">
          <input type="checkbox" checked={options.cover} onChange={(event) => set('cover', event.target.checked)} />
          <span>Cover page</span>
        </label>

        <label className="check">
          <input type="checkbox" checked={options.numbering} onChange={(event) => set('numbering', event.target.checked)} />
          <span>Section numbers (1, 1.1, 1.1.1)</span>
        </label>

        <label className="check">
          <input type="checkbox" checked={options.toc} onChange={(event) => set('toc', event.target.checked)} />
          <span>Table of contents with page numbers</span>
        </label>

        <label className="check">
          <input
            type="checkbox"
            checked={options.dropChildLinks}
            onChange={(event) => set('dropChildLinks', event.target.checked)}
          />
          <span>Remove links to subpages from the text</span>
        </label>

        {options.toc && (
          <>
            <label className="field">
              <span>Table of contents heading</span>
              <input
                type="text"
                value={options.tocTitle}
                maxLength={80}
                onChange={(event) => set('tocTitle', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Levels in the table of contents</span>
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
        {phase === 'uploading' && `Uploading… ${progress}%`}
        {phase === 'converting' && `Converting… ${seconds} s`}
        {!busy && 'Convert to PDF'}
      </button>

      <div className="status" role="status" aria-live="polite">
        {phase === 'converting' && <p>Large exports with many images can take a minute or two.</p>}
        {phase === 'error' && <p className="error">{error}</p>}
        {phase === 'done' && result && (
          <p className="done">
            Done: <strong>{result.name}</strong> ({formatSize(result.size)}
            {result.pdfPages && `, ${result.pdfPages} pages`}
            {result.notionPages && `, ${result.notionPages} Notion pages`}).{' '}
            <a href={result.url} download={result.name}>
              Download again
            </a>
          </p>
        )}
      </div>

      <footer className="foot">
        <a href="https://programistticsolutions.com/notion-zip-to-pdf/">How it works and a sample PDF</a>
        <a href="https://github.com/Mysttic/notion-zip-to-pdf">Source code on GitHub</a>
      </footer>
    </main>
  );
}
