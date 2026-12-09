import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { bpbkApi } from '@/api/bpbk.api';

export const MY_SIGNATURE_QUERY_KEY = ['bpbk', 'my-signature'] as const;

export function useMyDigitalSignature() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: MY_SIGNATURE_QUERY_KEY,
    queryFn: () => bpbkApi.getMySignature(),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const mutation = useMutation({
    mutationFn: (ttd: string | null) => bpbkApi.updateMySignature(ttd),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MY_SIGNATURE_QUERY_KEY });
    },
  });

  return {
    mySignature: query.data?.data?.ttd_digital || null,
    myName: query.data?.data?.nama || null,
    myNip: query.data?.data?.nip || null,
    isLoading: query.isLoading,
    saveMySignature: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
