import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type { Inbox } from '@entities/notification/model/types';

export class NotificationApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  inbox() {
    return this.handleRequest<Inbox>(this._baseApi.get('/notifications'));
  }

  markRead(id: string) {
    return this.handleRequest<null>(
      this._baseApi.post(`/notifications/${encodeURIComponent(id)}/read`, {}),
    );
  }

  markAllRead() {
    return this.handleRequest<null>(this._baseApi.post('/notifications/read-all', {}));
  }
}

export const notificationApi = new NotificationApi();
