// app/layout.js
import './globals.css';
import { ClerkProvider } from '@clerk/nextjs';
import AssistantChat from './components/AssistantChat.jsx';

export const metadata = {
  title: 'GreenLens',
  description: 'Track Your Carbon Footprint with GreenLens',
  icons: {
    icon: '/greenlens_logo.svg',
    apple: '/greenlens_logo.svg',
  },
};

export default function RootLayout({ children }) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body>
          {children}
          <AssistantChat />
        </body>
      </html>
    </ClerkProvider>
  );
}
