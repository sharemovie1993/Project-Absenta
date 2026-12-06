import { useQuery } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import { getMyTenant, type Tenant } from '../api/tenants.api';

/**
 * SSoT Hook: Memeriksa apakah Engine Absensi Gerbang aktif untuk sekolah/tenant saat ini.
 * Memanfaatkan cache React Query ['my-tenant'] yang sama dengan useJenjang() tanpa request ganda.
 * Default: true (backward-compatible untuk sekolah yang sudah memakai scanner gerbang).
 */
export function useGerbangEnabled() {
  const { user } = useAuth();
  const tenantId = user?.tenant_id;
  const embeddedTenant: Tenant | undefined = (user as any)?.tenant;

  const { data: tenantData, isLoading } = useQuery({
    queryKey: ['my-tenant'],
    queryFn: async () => {
      const res = await getMyTenant();
      return res.data;
    },
    placeholderData: embeddedTenant,
    enabled: !!tenantId,
    staleTime: 30 * 1000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const tenant: Tenant | undefined = tenantData || embeddedTenant;
  const isGerbangEnabled = tenant?.gerbang_enabled !== false;

  return {
    isGerbangEnabled,
    isLoading: isLoading && !tenant,
    tenant,
  };
}
