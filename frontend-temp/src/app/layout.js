// app/layout.js
import './globals.css';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import AssistantChat from './components/AssistantChat.jsx';
import AppChrome from './components/AppChrome.jsx';

const inter = Inter({ subsets: ['latin'], variable: '--nf-inter', display: 'swap' });
const display = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--nf-display', display: 'swap', weight: ['600', '700', '800'] });

export const metadata = {
  title: { default: 'GreenLens: track your footprint, earn green tokens', template: '%s | GreenLens' },
  description: 'Measure your electricity, travel and green habits, compare with your own history and earn tokens for lowering your footprint.',
  applicationName: 'GreenLens',
  icons: { icon: '/greenlens_logo.svg', apple: '/greenlens_logo.svg' },
  openGraph: {
    title: 'GreenLens',
    description: 'Shrink your footprint, grow your impact.',
    siteName: 'GreenLens',
    type: 'website',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#064e3b',
};

export default function RootLayout({ children }) {
  return (
    <ClerkProvider>
      <html lang="en" className={`${inter.variable} ${display.variable}`}>
        <body>
          <a href="#main" className="skip-link">Skip to content</a>
          <div id="main"><AppChrome>{children}</AppChrome></div>
          <AssistantChat />
        </body>
      </html>
    </ClerkProvider>
  );
}
