import type { Metadata } from 'next';
import '@fontsource/ibm-plex-sans-thai/400.css';
import '@fontsource/ibm-plex-sans-thai/500.css';
import '@fontsource/ibm-plex-sans-thai/600.css';
import { Toaster } from '@/components/ui/sonner';
import { th } from '@/lib/i18n/th';
import './globals.css';

export const metadata: Metadata = {
  title: th.app.name,
  description: 'Employee Performance Evaluation System',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="th" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
