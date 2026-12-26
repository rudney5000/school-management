import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { DocumentAsset, DocumentAssetKind } from '@entities/issued-document/model/types';

export class DocumentAssetApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  list(kind?: DocumentAssetKind) {
    return this.handleRequest<DocumentAsset[]>(this._baseApi.get('/documents/assets', { kind }));
  }

  /** The body is the picture itself: the server reduces it and keeps it as a PNG. */
  upload(kind: DocumentAssetKind, picture: Blob) {
    return this.handleRequest<DocumentAsset>(
      this._baseApi.send(
        this._baseApi.axiosInstance.post('/documents/assets', picture, {
          params: { kind },
          headers: { 'Content-Type': picture.type },
        }),
      ),
    );
  }

  remove(id: string) {
    return this.handleRequest<undefined>(
      this._baseApi.delete(`/documents/assets/${encodeURIComponent(id)}`),
      () => undefined,
    );
  }

  /** The picture itself: private to the school, so it comes with the token, as a blob. */
  async content(id: string): Promise<Blob> {
    const response = await this._baseApi.axiosInstance.get(
      `/documents/assets/${encodeURIComponent(id)}/content`,
      { responseType: 'blob' },
    );
    return response.data as Blob;
  }
}

export const documentAssetApi = new DocumentAssetApi();
