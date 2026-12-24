import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  Announcement,
  AnnouncementAudiences,
  CreateAnnouncementDto,
} from '@entities/announcement/model/types';

export class AnnouncementApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  list() {
    return this.handleRequest<Announcement[]>(this._baseApi.get('/announcements'));
  }

  audiences() {
    return this.handleRequest<AnnouncementAudiences>(this._baseApi.get('/announcements/audiences'));
  }

  create(dto: CreateAnnouncementDto) {
    return this.handleRequest<{ id: string }>(this._baseApi.post('/announcements', dto));
  }

  remove(id: string) {
    return this.handleRequest<void>(
      this._baseApi.delete(`/announcements/${encodeURIComponent(id)}`),
    );
  }
}

export const announcementApi = new AnnouncementApi();
