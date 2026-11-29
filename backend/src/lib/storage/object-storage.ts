/**
 * Where uploaded files live. The cloud uses an S3-compatible server; a
 * school's local server will use a folder on its disk (ADR-010 D8). Every
 * module goes through this port, never through an S3 client directly.
 *
 * The browser sends and fetches files itself: the API only hands it short-lived
 * URLs, so file bytes never go through the API except for the files the
 * server writes (issued documents, seeds).
 */
export interface ObjectStorage {
  /** A URL the browser PUTs the file to, valid for `expiresInSeconds`. */
  uploadUrl(key: string, file: UploadedFile, expiresInSeconds: number): Promise<string>;

  /**
   * A URL the browser downloads the file from, valid for `expiresInSeconds`.
   * With `filename`, the browser saves it under that name.
   */
  downloadUrl(
    key: string,
    expiresInSeconds: number,
    options?: { filename?: string },
  ): Promise<string>;

  /** Writes a file the server produced itself. */
  put(key: string, bytes: Uint8Array, mimeType: string): Promise<void>;

  get(key: string): Promise<Uint8Array>;

  delete(key: string): Promise<void>;
}

/** What the server knows of a file before the browser sends it. */
export interface UploadedFile {
  mimeType: string;
  /** Bytes, when the client declared it: the upload must then match it exactly. */
  size?: number;
}
