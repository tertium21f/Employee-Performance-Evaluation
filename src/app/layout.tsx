import type { Metadata } from 'next';
import { headers } from 'next/headers';
import '@fontsource/ibm-plex-sans-thai/400.css';
import '@fontsource/ibm-plex-sans-thai/500.css';
import '@fontsource/ibm-plex-sans-thai/600.css';
import { Toaster } from '@/components/ui/sonner';
import { ZodBrowserConfig } from '@/components/zod-browser-config';
import { th } from '@/lib/i18n/th';
import './globals.css';

export const metadata: Metadata = {
  title: th.app.name,
  description: 'Employee Performance Evaluation System',
};

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  // reading the request makes every page render per request, so each gets its own CSP nonce (D-76)
  await headers();
  return (
    <html lang="th" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <ZodBrowserConfig />
        {children}
        {/* top-centre: clear of the page-header action buttons on the right (M12 minor) */}
        <Toaster richColors position="top-center" />
      </body>
    </html>
  );
}
