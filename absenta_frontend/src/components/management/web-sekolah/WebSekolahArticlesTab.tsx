import React from 'react';
import type { PublicArticleSummary } from '../../../api/public-portal.api';
import { WebSekolahBeritaView } from './WebSekolahBeritaView';

interface WebSekolahArticlesTabProps {
  tenantSlug?: string;
  articles?: PublicArticleSummary[];
  onReload?: () => Promise<void>;
}

/**
 * Wrapper tipis kompatibilitas untuk WebSekolahCmsPage (Admin / Humas Pusat).
 * Seluruh logika terpusat di Universal Role-Ready View `WebSekolahBeritaView`.
 */
export const WebSekolahArticlesTab: React.FC<WebSekolahArticlesTabProps> = () => {
  return <WebSekolahBeritaView divisionScope="ALL" isModerator={true} hideLayout={true} />;
};
