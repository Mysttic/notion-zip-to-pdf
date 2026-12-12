import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

const description =
  'Turns a Notion HTML export with subpages into one PDF with numbered sections, a table of contents and bookmarks.';

export const metadata: Metadata = {
  // The app's own address, for the canonical link and link previews. The
  // vercel.app address keeps working.
  metadataBase: new URL('https://notion-zip-to-pdf.programistticsolutions.com'),
  title: 'Notion ZIP → PDF',
  description,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'ProgramistticSolutions',
    title: 'Notion ZIP → PDF: a Notion page with all its subpages, in one PDF',
    description,
    images: [
      {
        // The picture of the project page, which the hub serves.
        url: 'https://programistticsolutions.com/notion-zip-to-pdf/img/og.jpg',
        width: 1200,
        height: 630,
        alt: 'The contents with page numbers, a chapter and the cover of a converted Notion handbook',
      },
    ],
  },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
