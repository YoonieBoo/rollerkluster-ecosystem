import type { Metadata, Viewport } from 'next'
import { Inter, Noto_Sans_Thai } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
import { Providers } from './providers'
import { SpeedInsights } from "@vercel/speed-insights/next"

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const notoThai = Noto_Sans_Thai({ subsets: ['thai'], variable: '--font-thai', weight: ['400', '500', '600', '700', '800'] });

export const metadata: Metadata = {
  title: 'RollerKluster | Creator Ecosystem Platform',
  description: 'A governed creator ecosystem for managing creator capability, brand campaign demand, readiness training, structured engagements, and quality oversight.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'RollerKluster',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/brand/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/brand/favicon-48.png', sizes: '48x48', type: 'image/png' },
    ],
    apple: '/brand/apple-touch-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#7457E6',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${notoThai.variable}`}>
      <body className="font-sans antialiased bg-background text-foreground">
        <Providers>{children}</Providers>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
