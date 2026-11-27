import type { Metadata } from 'next';
import { Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { Suspense } from 'react';
import AppProviders from '@/components/AppProviders';
import SiteShell from '@/components/SiteShell';
import TopProgressBar from '@/components/TopProgressBar';
import { GENERATED_ASSETS } from '@/lib/constants';
import { getR2ConfigStatus } from '@/lib/r2';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-display',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'blozee — Independent Editorial Publishing',
  description:
    'Read, write, and discuss thoughtful essays across engineering, design, architecture, science, and culture on blozee.',
  icons: {
    icon: [
      {
        url: GENERATED_ASSETS.socialLogo,
        type: 'image/png',
      },
    ],
    shortcut: [
      {
        url: GENERATED_ASSETS.socialLogo,
        type: 'image/png',
      },
    ],
    apple: [
      {
        url: GENERATED_ASSETS.socialLogo,
        type: 'image/png',
      },
    ],
  },
  openGraph: {
    title: 'blozee — Independent Editorial Publishing',
    description:
      'Read, write, and discuss thoughtful essays across engineering, design, architecture, science, and culture on blozee.',
    siteName: 'blozee',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'blozee — Independent Editorial Publishing',
    description:
      'Read, write, and discuss thoughtful essays across engineering, design, architecture, science, and culture on blozee.',
  },
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('monograph-theme');
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

const gtmInitScript = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const r2Status = getR2ConfigStatus();
  const r2AssetBaseUrl = r2Status.configured
    ? r2Status.publicBaseUrl || '/api/media'
    : null;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${fraunces.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script
          async
          src="https://www.googletagmanager.com/gtm.js?id=GTM-5L5FJH26"
        />
        <script dangerouslySetInnerHTML={{ __html: gtmInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen flex flex-col antialiased selection:bg-[#9a3412]/15 dark:selection:bg-[#ea8c55]/25">
        <AppProviders r2AssetBaseUrl={r2AssetBaseUrl}>
          <Suspense fallback={null}>
            <TopProgressBar />
          </Suspense>
          <SiteShell>{children}</SiteShell>
        </AppProviders>
      </body>
    </html>
  );
}
