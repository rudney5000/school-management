import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';

/** Whose photo: a teacher or a parent, by the id of their record. */
export type PersonKind = 'teacher' | 'parent';

const base = (kind: PersonKind) => (kind === 'teacher' ? '/teachers' : '/parents');

export class AccountPhotoApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  /** The photo of whoever is signed in, as a data URL, or null when there is none. */
  getMine() {
    return this.handleRequest<string | null>(
      this._baseApi.get('/auth/me/photo'),
      (raw) => (raw as { photo: string | null }).photo,
    );
  }

  setMine(picture: Blob) {
    return this.handleRequest<undefined>(
      this._baseApi.put('/auth/me/photo', picture, { headers: { 'Content-Type': picture.type } }),
      () => undefined,
    );
  }

  removeMine() {
    return this.handleRequest<undefined>(this._baseApi.delete('/auth/me/photo'), () => undefined);
  }

  /** The photo of a teacher or a parent of the school: private, so a data URL and not an address. */
  getOf(kind: PersonKind, id: string) {
    return this.handleRequest<string>(
      this._baseApi.get(`${base(kind)}/${id}/photo`),
      (raw) => (raw as { photo: string }).photo,
    );
  }

  setFor(kind: PersonKind, id: string, picture: Blob) {
    return this.handleRequest<undefined>(
      this._baseApi.put(`${base(kind)}/${id}/photo`, picture, {
        headers: { 'Content-Type': picture.type },
      }),
      () => undefined,
    );
  }

  removeFor(kind: PersonKind, id: string) {
    return this.handleRequest<undefined>(
      this._baseApi.delete(`${base(kind)}/${id}/photo`),
      () => undefined,
    );
  }
}

export const accountPhotoApi = new AccountPhotoApi();
