import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Prístino | Control de exportación',
    template: '%s | Prístino',
  },
  description:
    'Control preexportación, evidencia sanitaria y trazabilidad de lotes de camarón.',
  applicationName: 'Prístino',
  icons: {
    icon: '/pristino-mark.png',
    shortcut: '/pristino-mark.png',
    apple: '/pristino-mark.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var theme = localStorage.getItem('pristino_theme');
                if (theme === 'dark') {
                  document.documentElement.setAttribute('data-theme', 'dark');
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
