import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Notion ZIP → PDF',
  description: 'Zamienia eksport HTML z Notion (z podstronami) w jeden dokument PDF z sekcjami i spisem treści.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
