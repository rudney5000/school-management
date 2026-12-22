import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { CardVerification, ClassCards, IssuedCards } from '@entities/card/model/types';

const id = (value: string) => encodeURIComponent(value);

export class CardApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  classCards(classId: string) {
    return this.handleRequest<ClassCards>(this._baseApi.get(`/cards/classes/${id(classId)}`));
  }

  /** The cards of these students, ready to print: the ones they hold, or new ones. */
  issue(studentIds: string[]) {
    return this.handleRequest<IssuedCards>(this._baseApi.post('/cards/issue', { studentIds }));
  }

  revoke(cardId: string) {
    return this.handleRequest<void>(this._baseApi.post(`/cards/${id(cardId)}/revoke`));
  }

  /** Public: no token needed. */
  verify(cardId: string) {
    return this.handleRequest<CardVerification>(this._baseApi.get(`/cards/verify/${id(cardId)}`));
  }
}

export const cardApi = new CardApi();
