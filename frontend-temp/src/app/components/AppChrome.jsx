'use client';
import { usePathname } from 'next/navigation';
import AppHeader, { usesAppHeader } from './AppHeader.jsx';

/** Adds the shared app header on logged-in pages only (not on the landing or sign-in pages). */
export default function AppChrome({ children }) {
  const pathname = usePathname() || '/';
  return (
    <>
      {usesAppHeader(pathname) && <AppHeader />}
      {children}
    </>
  );
}
