import type { RowData } from '@tanstack/react-table';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Narrowest table that shows the column: S 512px, M 768px, L 1024px. */
    from?: 'S' | 'M' | 'L';
    /** The column that names the row: takes the room left and truncates. */
    primary?: boolean;
  }
}

// By the width of the table, not of the screen: the menu and the detail panel
// take their share. Written out in full so that Tailwind sees them.
const FROM = {
  S: 'hidden @lg:table-cell',
  M: 'hidden @3xl:table-cell',
  L: 'hidden @5xl:table-cell',
};

export const columnClass = (meta: { from?: keyof typeof FROM; primary?: boolean } | undefined) =>
  [meta?.from && FROM[meta.from], meta?.primary && 'w-full max-w-0'].filter(Boolean).join(' ');
