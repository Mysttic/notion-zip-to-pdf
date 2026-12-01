import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Notion ZIP → PDF',
  description: 'Turns a Notion HTML export with subpages into one PDF with numbered sections, a table of contents and bookmarks.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
