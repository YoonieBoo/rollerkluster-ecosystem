'use client';

import type { ReactNode } from 'react';
import { Sidebar } from '@/components/sidebar';
import { useUiStore } from '@/lib/ui-store';
import { CreatorShell, type PortalPage } from './shell';

/**
 * Layout for pages shared by both roles: creators get the creator portal
 * shell, brands keep the existing sidebar layout.
 */
export function PageFrame({ page, title, children }: { page: PortalPage; title?: { th: string; en: string }; children: ReactNode }) {
  const { activeRole } = useUiStore();
  if (activeRole === 'creator') {
    return <CreatorShell page={page} title={title}>{children}</CreatorShell>;
  }
  return (
    <div className="flex h-screen ecosystem-shell">
      <Sidebar />
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
