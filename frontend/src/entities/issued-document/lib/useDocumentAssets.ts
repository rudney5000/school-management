import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { documentAssetApi } from '@entities/issued-document/api/document-asset.api';
import type { DocumentAsset, DocumentAssetKind } from '@entities/issued-document/model/types';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['document-assets'] as const,
  list: (kind?: DocumentAssetKind) => ['document-assets', 'list', kind] as const,
  picture: (id: string) => ['document-assets', 'picture', id] as const,
};

/** The images of the school for one kind of use, the most recent first. */
export const useDocumentAssets = (kind: DocumentAssetKind) =>
  useQuery<DocumentAsset[], Error>({
    queryKey: keys.list(kind),
    queryFn: async () => unwrap(await documentAssetApi.list(kind)),
  });

export const useUploadDocumentAsset = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, picture }: { kind: DocumentAssetKind; picture: Blob }) =>
      unwrap<DocumentAsset>(await documentAssetApi.upload(kind, picture)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
};

export const useRemoveDocumentAsset = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap<undefined>(await documentAssetApi.remove(id)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
};

/**
 * An address for <img> of an image of the school: the picture is private, so it is fetched with
 * the session and shown from memory. Undefined while it loads or when it is not there.
 */
export function useDocumentAssetUrl(ref: unknown): string | undefined {
  const id = typeof ref === 'string' && ref.startsWith('asset:') ? ref.slice('asset:'.length) : '';
  const { data } = useQuery<Blob, Error>({
    queryKey: keys.picture(id),
    enabled: !!id,
    staleTime: Infinity,
    retry: false,
    queryFn: () => documentAssetApi.content(id),
  });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!data) return setUrl(undefined);
    const made = URL.createObjectURL(data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data]);
  return url;
}
