import { ApiWrapper } from '@shared/api/ApiWrapper';
import { baseApi } from '@shared/api/instance';
import type {
  AskDocumentDto,
  DocumentRequest,
  DocumentRequestStatus,
  RequestableTemplate,
  RequestOption,
  SchoolDocumentRequest,
} from '@entities/document-request/model/types';

type SchoolTemplate = RequestableTemplate & { requestable: boolean };

const path = (suffix: string) => `/document-requests${suffix}`;
const school = (subSchoolId: string) => `subSchoolId=${encodeURIComponent(subSchoolId)}`;

export class DocumentRequestApi extends ApiWrapper {
  constructor() {
    super(baseApi);
  }

  options() {
    return this.handleRequest<RequestOption[]>(this._baseApi.get(path('/mine/options')));
  }

  listMine() {
    return this.handleRequest<DocumentRequest[]>(this._baseApi.get(path('/mine')));
  }

  ask(dto: AskDocumentDto) {
    return this.handleRequest<{ id: string }>(this._baseApi.post(path('/mine'), dto));
  }

  cancel(id: string) {
    return this.handleRequest<null>(
      this._baseApi.post(path(`/mine/${encodeURIComponent(id)}/cancel`), {}),
    );
  }

  list(subSchoolId: string, status: DocumentRequestStatus) {
    return this.handleRequest<SchoolDocumentRequest[]>(
      this._baseApi.get(path(''), { subSchoolId, status }),
    );
  }

  reject(id: string, reason: string) {
    return this.handleRequest<null>(
      this._baseApi.post(path(`/${encodeURIComponent(id)}/reject`), { reason }),
    );
  }

  templates(subSchoolId: string) {
    return this.handleRequest<SchoolTemplate[]>(
      this._baseApi.get(path('/templates'), { subSchoolId }),
    );
  }

  setRequestable(subSchoolId: string, templateId: string, requestable: boolean) {
    return this.handleRequest<SchoolTemplate[]>(
      this._baseApi.put(
        path(`/templates/${encodeURIComponent(templateId)}?${school(subSchoolId)}`),
        { requestable },
      ),
    );
  }
}

export const documentRequestApi = new DocumentRequestApi();
