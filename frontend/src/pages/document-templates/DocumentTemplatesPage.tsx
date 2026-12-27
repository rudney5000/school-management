import { Fragment, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  GripVertical,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  TextCursorInput,
  Trash2,
} from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { cn } from '@shared/lib/utils';
import { useAppSelector } from '@shared/store/hooks';
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Label,
  Spinner,
} from '@/shared/ui';
import { selectRole } from '@features/auth/model/selectors';
import {
  blankBulletinLayout,
  blankEnrollmentLayout,
  blankTeacherContractLayout,
  isSingleTemplateType,
  type SingleTemplateType,
} from '@features/template-editor/model/blocks';
import {
  templateActions,
  TemplateError,
  useTemplateAction,
  useTemplateLibrary,
  useTemplateStarters,
  type DocumentFolder,
  type DocumentTemplate,
} from '@entities/issued-document';

const MANAGERS = ['director', 'secretary', 'super_admin'];
// The table adapts to the width it is given, not to the screen: name and actions
// always, then the status, then fields, version and date.
const COLUMNS =
  'grid grid-cols-[minmax(0,1fr)_2.5rem] @xl:grid-cols-[minmax(0,1fr)_7rem_2.5rem] @3xl:grid-cols-[minmax(0,1fr)_5rem_7rem_5rem_8rem_2.5rem] items-center gap-2 @xl:gap-3';
const FROM_XL = 'hidden @xl:block';
const FROM_3XL = 'hidden @3xl:block';

type MenuEntry = {
  key: string;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
  tone?: 'primary' | 'destructive';
  /** A line above, to set this entry apart from the group before it. */
  separated?: boolean;
};

type Filter = 'all' | 'published' | 'drafts';
type Dragged = { kind: 'folder' | 'template'; id: string };
type Row =
  | { kind: 'folder'; folder: DocumentFolder; depth: number; count: number }
  | { kind: 'template'; template: DocumentTemplate; depth: number };

/** A blank free document: a centred title and an empty line, in the serif font of official papers. */
const blankLayout = (name: string) => ({
  format: 1,
  page: {},
  theme: { font: 'NotoSerif', fontSize: 11 },
  fields: [],
  blocks: [
    {
      type: 'richText',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, textAlign: 'center' },
          content: [{ type: 'text', text: name.toUpperCase() }],
        },
        { type: 'paragraph' },
      ],
    },
  ],
});

const fieldCount = (template: DocumentTemplate) =>
  Array.isArray((template.draftLayout as { fields?: unknown[] } | null)?.fields)
    ? (template.draftLayout as { fields: unknown[] }).fields.length
    : 0;

const isPublished = (template: DocumentTemplate) => template.activeVersion !== null;

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

type NewTemplateChoice = {
  name: string;
  documentType: 'free' | SingleTemplateType;
  /** A ready-made design to copy; absent to start from an empty page. */
  starter?: string;
};

/**
 * A new template: its name and its kind. A free document is written by hand
 * and filled at issue time; a bulletin prints the grades of the modules; a
 * fiche d'inscription prints one enrollment; a teacher contract prints one
 * teacher's assignment. A school has one of each of those three: when it
 * exists, the dialog says so.
 */
function NewTemplateDialog({
  existingByType,
  onClose,
  onSubmit,
}: {
  existingByType: Record<SingleTemplateType, DocumentTemplate | null>;
  onClose: () => void;
  onSubmit: (choice: NewTemplateChoice) => void;
}) {
  const { t } = useTranslation();
  const { data: starters = [] } = useTemplateStarters();
  const [name, setName] = useState('');
  const [documentType, setDocumentType] = useState<'free' | SingleTemplateType>('free');
  const [start, setStart] = useState('blank');
  const startable = documentType !== 'free';
  const typeStarters = starters.filter((s) => s.documentType === documentType);
  const existing = documentType === 'free' ? null : existingByType[documentType];
  const blocked = startable && !!existing;

  const kinds = [
    {
      value: 'free' as const,
      title: t('templatesPage.newTemplate.free'),
      help: t('templatesPage.newTemplate.freeHelp'),
    },
    {
      value: 'bulletin' as const,
      title: t('templatesPage.newTemplate.bulletin'),
      help: t('templatesPage.newTemplate.bulletinHelp'),
    },
    {
      value: 'enrollment' as const,
      title: t('templatesPage.newTemplate.enrollment'),
      help: t('templatesPage.newTemplate.enrollmentHelp'),
    },
    {
      value: 'teacher_contract' as const,
      title: t('templatesPage.newTemplate.teacherContract'),
      help: t('templatesPage.newTemplate.teacherContractHelp'),
    },
    {
      value: 'payslip' as const,
      title: t('templatesPage.newTemplate.payslip'),
      help: t('templatesPage.newTemplate.payslipHelp'),
    },
    {
      value: 'results_summary' as const,
      title: t('templatesPage.newTemplate.resultsSummary'),
      help: t('templatesPage.newTemplate.resultsSummaryHelp'),
    },
  ];

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || blocked) return;
            onSubmit({
              name: name.trim(),
              documentType,
              starter: typeStarters.find((s) => s.key === start)?.key,
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('templatesPage.library.newTemplate')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="new-template-name">{t('templatesPage.library.name')}</Label>
            <Input
              id="new-template-name"
              autoFocus
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('templatesPage.newTemplate.kind')}</Label>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
              {kinds.map((kind) => (
                <button
                  key={kind.value}
                  type="button"
                  role="radio"
                  aria-checked={documentType === kind.value}
                  onClick={() => {
                    setDocumentType(kind.value);
                    // A payslip or a results summary starts from the ready-made design: an empty
                    // page would lack the signature or the table they cannot be published without.
                    setStart(
                      kind.value === 'payslip'
                        ? 'payslip'
                        : kind.value === 'results_summary'
                          ? 'results-summary'
                          : 'blank',
                    );
                  }}
                  className={cn(
                    'rounded-lg border p-3 text-left transition-colors hover:bg-muted/50',
                    documentType === kind.value &&
                      'border-primary bg-primary/5 ring-1 ring-primary',
                  )}
                >
                  <div className="text-sm font-medium">{kind.title}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{kind.help}</div>
                </button>
              ))}
            </div>
          </div>
          {startable &&
            (existing ? (
              <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                {t('templatesPage.newTemplate.singleExists', { name: existing.name })}
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label>{t('templatesPage.newTemplate.start')}</Label>
                <div className="space-y-1.5">
                  {[
                    {
                      value: 'blank',
                      label:
                        documentType === 'enrollment'
                          ? t('templatesPage.newTemplate.blankEnrollment')
                          : documentType === 'teacher_contract'
                            ? t('templatesPage.newTemplate.blankTeacherContract')
                            : t('templatesPage.newTemplate.blank'),
                    },
                    ...typeStarters.map((s) => ({
                      value: s.key,
                      label: t('templatesPage.newTemplate.fromStarter', { name: s.name }),
                    })),
                  ]
                    .filter(
                      (option) =>
                        !(
                          (documentType === 'payslip' || documentType === 'results_summary') &&
                          option.value === 'blank'
                        ),
                    )
                    .map((option) => (
                      <label key={option.value} className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name={`${documentType}-start`}
                          className="accent-primary"
                          checked={start === option.value}
                          onChange={() => setStart(option.value)}
                        />
                        {option.label}
                      </label>
                    ))}
                </div>
              </div>
            ))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('documentsPage.revokeDialog.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || blocked}>
              {t('templatesPage.create.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A dialog asking for one name: new folder, new template, rename, duplicate. */
function NameDialog({
  open,
  title,
  initial,
  submit,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  initial: string;
  submit: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onSubmit(name.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="library-name">{t('templatesPage.library.name')}</Label>
            <Input
              id="library-name"
              autoFocus
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('documentsPage.revokeDialog.cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function DocumentTemplatesPage() {
  const { subSchoolId, locale = 'fr' } = useParams({ strict: false }) as {
    subSchoolId?: string;
    locale?: string;
  };
  const navigate = useNavigate();
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const canManage = !!role && MANAGERS.includes(role);

  const { data, isLoading, isError, error, refetch } = useTemplateLibrary(subSchoolId);
  const folders = useMemo(() => data?.folders ?? [], [data]);
  const templates = useMemo(() => data?.templates ?? [], [data]);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);

  const create = useTemplateAction(templateActions.create);
  const createFolder = useTemplateAction(templateActions.createFolder);
  const rename = useTemplateAction(templateActions.rename);
  const renameFolder = useTemplateAction(templateActions.renameFolder);
  const move = useTemplateAction(templateActions.move);
  const moveFolder = useTemplateAction(templateActions.moveFolder);
  const duplicate = useTemplateAction(templateActions.duplicate);
  const remove = useTemplateAction(templateActions.remove);
  const deleteFolder = useTemplateAction(templateActions.deleteFolder);

  const fail = (err: unknown) =>
    toast.error(
      err instanceof TemplateError &&
        ['CONFLICT', 'NOT_FOUND', 'FORBIDDEN', 'NOT_CONFIGURED'].includes(err.code)
        ? t(`templatesPage.library.errors.${err.code}`)
        : err instanceof Error
          ? err.message
          : t('templatesPage.errors.unknown'),
    );
  const close = () => setDialog(null);

  const counts = {
    all: templates.length,
    published: templates.filter(isPublished).length,
    drafts: templates.filter((tpl) => !isPublished(tpl)).length,
  };

  const visible = useMemo(() => {
    const query = normalize(search.trim());
    return templates.filter(
      (tpl) =>
        (filter === 'all' || (filter === 'published') === isPublished(tpl)) &&
        (!query || normalize(tpl.name).includes(query)),
    );
  }, [templates, filter, search]);
  const narrowed = filter !== 'all' || search.trim() !== '';

  /** The tree, flattened in display order: each folder, then its sub-folders, then its templates. */
  const rows = useMemo(() => {
    const childrenOf = (parentId: string | null) =>
      folders.filter((f) => f.parentId === parentId).sort((a, b) => a.position - b.position);
    const templatesIn = (folderId: string | null) =>
      visible.filter((tpl) => tpl.folderId === folderId).sort((a, b) => a.position - b.position);
    const countIn = (folderId: string): number =>
      templatesIn(folderId).length + childrenOf(folderId).reduce((n, f) => n + countIn(f.id), 0);

    const result: Row[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const folder of childrenOf(parentId)) {
        const count = countIn(folder.id);
        // While searching or filtering, folders with nothing to show are hidden.
        if (narrowed && count === 0) continue;
        result.push({ kind: 'folder', folder, depth, count });
        if (narrowed || !closed.has(folder.id)) walk(folder.id, depth + 1);
      }
      for (const template of templatesIn(parentId)) {
        result.push({ kind: 'template', template, depth });
      }
    };
    walk(null, 0);
    return result;
  }, [folders, visible, closed, narrowed]);

  // ── Actions ────────────────────────────────────────────────────────────

  const openEditor = (template: DocumentTemplate) =>
    navigate({
      to: '/$locale/sub-schools/$subSchoolId/documents/templates/$templateId/edit',
      params: { locale, subSchoolId: subSchoolId ?? '', templateId: template.id },
    });

  const groupTemplateOf = (type: SingleTemplateType) =>
    templates.find((tpl) => tpl.documentType === type && tpl.subSchoolId === null) ?? null;

  const askNewTemplate = (folderId: string | null) =>
    setDialog(
      <NewTemplateDialog
        // Templates of the whole group; one for a single sub-school is set elsewhere.
        existingByType={{
          bulletin: groupTemplateOf('bulletin'),
          enrollment: groupTemplateOf('enrollment'),
          teacher_contract: groupTemplateOf('teacher_contract'),
          payslip: groupTemplateOf('payslip'),
          results_summary: groupTemplateOf('results_summary'),
        }}
        onClose={close}
        onSubmit={({ name, documentType, starter }) =>
          subSchoolId &&
          create.mutate(
            [
              subSchoolId,
              {
                documentType,
                name,
                subSchoolId: null,
                folderId,
                ...(starter
                  ? { starter }
                  : {
                      layout:
                        documentType === 'bulletin'
                          ? blankBulletinLayout()
                          : documentType === 'enrollment'
                            ? blankEnrollmentLayout()
                            : documentType === 'teacher_contract'
                              ? blankTeacherContractLayout()
                              : blankLayout(name),
                    }),
              },
            ],
            {
              onSuccess: (tpl) => {
                close();
                if (folderId)
                  setClosed((prev) => new Set([...prev].filter((id) => id !== folderId)));
                openEditor(tpl as DocumentTemplate);
              },
              onError: fail,
            },
          )
        }
      />,
    );

  const askNewFolder = (parentId: string | null) =>
    setDialog(
      <NameDialog
        open
        title={t('templatesPage.library.newFolder')}
        initial=""
        submit={t('templatesPage.create.submit')}
        onClose={close}
        onSubmit={(name) =>
          subSchoolId &&
          createFolder.mutate({ subSchoolId, name, parentId }, { onSuccess: close, onError: fail })
        }
      />,
    );

  const askRename = (row: Row) =>
    setDialog(
      <NameDialog
        open
        title={t('templatesPage.library.rename')}
        initial={row.kind === 'folder' ? row.folder.name : row.template.name}
        submit={t('templatesPage.library.save')}
        onClose={close}
        onSubmit={(name) =>
          row.kind === 'folder'
            ? renameFolder.mutate({ id: row.folder.id, name }, { onSuccess: close, onError: fail })
            : rename.mutate({ id: row.template.id, name }, { onSuccess: close, onError: fail })
        }
      />,
    );

  const askDuplicate = (template: DocumentTemplate) =>
    setDialog(
      <NameDialog
        open
        title={t('templatesPage.library.duplicate')}
        initial={t('templatesPage.library.copyOf', { name: template.name })}
        submit={t('templatesPage.library.duplicate')}
        onClose={close}
        onSubmit={(name) =>
          duplicate.mutate({ id: template.id, name }, { onSuccess: close, onError: fail })
        }
      />,
    );

  /** A folder and all its sub-folders: where it cannot be moved. */
  const selfAndBelow = (folderId: string) => {
    const found = new Set<string>();
    const stack = [folderId];
    while (stack.length) {
      const id = stack.pop()!;
      found.add(id);
      stack.push(...folders.filter((f) => f.parentId === id).map((f) => f.id));
    }
    return found;
  };

  /** Folders a row may move into: not itself, not one of its own sub-folders. */
  const destinations = (row: Row) => {
    const blocked = row.kind === 'folder' ? selfAndBelow(row.folder.id) : new Set<string>();
    const list: Array<{ id: string | null; name: string; depth: number }> = [
      { id: null, name: t('templatesPage.library.root'), depth: 0 },
    ];
    const walk = (parentId: string | null, depth: number) => {
      for (const f of folders
        .filter((f) => f.parentId === parentId)
        .sort((a, b) => a.position - b.position)) {
        if (blocked.has(f.id)) continue;
        list.push({ id: f.id, name: f.name, depth });
        walk(f.id, depth + 1);
      }
    };
    walk(null, 1);
    return list;
  };

  const moveInto = (item: Dragged, folderId: string | null, index = 10_000) => {
    if (item.kind === 'folder') {
      moveFolder.mutate({ id: item.id, parentId: folderId, index }, { onError: fail });
    } else {
      move.mutate({ id: item.id, folderId, index }, { onError: fail });
    }
  };

  const askMove = (row: Row) =>
    setDialog(
      <Dialog open onOpenChange={(next) => !next && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('templatesPage.library.moveTo')}</DialogTitle>
            <DialogDescription>
              {row.kind === 'folder' ? row.folder.name : row.template.name}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto rounded-lg border">
            {destinations(row).map((dest) => (
              <button
                key={dest.id ?? 'root'}
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                style={{ paddingLeft: `${0.75 + dest.depth * 1.25}rem` }}
                onClick={() => {
                  moveInto(
                    {
                      kind: row.kind,
                      id: row.kind === 'folder' ? row.folder.id : row.template.id,
                    },
                    dest.id,
                  );
                  close();
                }}
              >
                <Folder className="size-4 text-amber-500" />
                {dest.name}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>,
    );

  const askDelete = (row: Row) => {
    const published = row.kind === 'template' && isPublished(row.template);
    setDialog(
      <Dialog open onOpenChange={(next) => !next && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('templatesPage.library.delete')}</DialogTitle>
            <DialogDescription>
              {row.kind === 'folder'
                ? t('templatesPage.library.deleteFolderText', { name: row.folder.name })
                : published
                  ? t('templatesPage.library.archiveText', { name: row.template.name })
                  : t('templatesPage.library.deleteText', { name: row.template.name })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              {t('documentsPage.revokeDialog.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                row.kind === 'folder'
                  ? deleteFolder.mutate({ id: row.folder.id }, { onSuccess: close, onError: fail })
                  : remove.mutate(
                      { id: row.template.id },
                      {
                        onSuccess: (result) => {
                          close();
                          toast.success(
                            (result as { result: string }).result === 'archived'
                              ? t('templatesPage.library.archived')
                              : t('templatesPage.library.deleted'),
                          );
                        },
                        onError: fail,
                      },
                    )
              }
            >
              {published ? t('templatesPage.archive') : t('templatesPage.library.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );
  };

  // ── Drag and drop ──────────────────────────────────────────────────────

  const rowKey = (row: Row) =>
    row.kind === 'folder' ? `f:${row.folder.id}` : `t:${row.template.id}`;

  /** Where a dragged item lands on this row: inside a folder, or just before a template. */
  const dropOn = (row: Row): { folderId: string | null; index: number } | null => {
    if (!dragged) return null;
    if (row.kind === 'folder') {
      if (dragged.kind === 'folder' && selfAndBelow(dragged.id).has(row.folder.id)) return null;
      return { folderId: row.folder.id, index: 10_000 };
    }
    if (dragged.kind === 'folder') return null;
    const siblings = templates
      .filter((tpl) => tpl.folderId === row.template.folderId && tpl.id !== dragged.id)
      .sort((a, b) => a.position - b.position);
    return {
      folderId: row.template.folderId,
      index: siblings.findIndex((tpl) => tpl.id === row.template.id),
    };
  };

  const dragProps = (row: Row) =>
    canManage && !narrowed
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.effectAllowed = 'move';
            setDragged(
              row.kind === 'folder'
                ? { kind: 'folder', id: row.folder.id }
                : { kind: 'template', id: row.template.id },
            );
          },
          onDragEnd: () => {
            setDragged(null);
            setDropTarget(null);
          },
          onDragOver: (e: DragEvent) => {
            if (dropOn(row)) {
              e.preventDefault();
              setDropTarget(rowKey(row));
            }
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            const target = dropOn(row);
            if (target && dragged) moveInto(dragged, target.folderId, target.index);
            setDragged(null);
            setDropTarget(null);
          },
        }
      : {};

  // ── Rendering ──────────────────────────────────────────────────────────

  const entries = (row: Row): MenuEntry[] => {
    const here = row.kind === 'folder' ? row.folder.id : row.template.folderId;
    const list: MenuEntry[] = [];
    if (row.kind === 'template') {
      const { template } = row;
      list.push({
        key: 'open',
        icon: <PenLine />,
        label: t('templatesPage.library.openEditor'),
        onSelect: () => openEditor(template),
        tone: 'primary',
      });
      if (template.documentType === 'free' && isPublished(template)) {
        list.push({
          key: 'issue',
          icon: <FileText />,
          label: t('templatesPage.library.issue'),
          onSelect: () =>
            navigate({
              to: '/$locale/sub-schools/$subSchoolId/documents/new/$templateId',
              params: { locale, subSchoolId: subSchoolId ?? '', templateId: template.id },
            }),
        });
      }
    }
    if (canManage) {
      list.push(
        {
          key: 'newTemplate',
          icon: <FilePlus2 />,
          label: t('templatesPage.library.newTemplateHere'),
          onSelect: () => askNewTemplate(here),
          separated: row.kind === 'template',
        },
        {
          key: 'newFolder',
          icon: <FolderPlus />,
          label: t('templatesPage.library.newFolderHere'),
          onSelect: () => askNewFolder(here),
        },
      );
      if (row.kind === 'template') {
        const { template } = row;
        list.push({
          key: 'duplicate',
          icon: <Copy />,
          label: t('templatesPage.library.duplicate'),
          onSelect: () => askDuplicate(template),
          separated: true,
        });
      }
      list.push(
        {
          key: 'rename',
          icon: <TextCursorInput />,
          label: t('templatesPage.library.rename'),
          onSelect: () => askRename(row),
          separated: row.kind === 'folder',
        },
        {
          key: 'move',
          icon: <ArrowRight />,
          label: t('templatesPage.library.moveTo'),
          onSelect: () => askMove(row),
        },
        {
          key: 'delete',
          icon: <Trash2 />,
          label: t('templatesPage.library.delete'),
          onSelect: () => askDelete(row),
          tone: 'destructive',
          separated: true,
        },
      );
    }
    return list;
  };

  // Right-click on a computer.
  const menu = (row: Row) => (
    <ContextMenuContent>
      {entries(row).map((entry) => (
        <Fragment key={entry.key}>
          {entry.separated && <ContextMenuSeparator />}
          <ContextMenuItem variant={entry.tone} onSelect={entry.onSelect}>
            {entry.icon}
            {entry.label}
          </ContextMenuItem>
        </Fragment>
      ))}
    </ContextMenuContent>
  );

  // The same actions behind a button, for a finger or a keyboard.
  const actionsButton = (row: Row) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9 justify-self-end"
          aria-label={t('templatesPage.library.actions')}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {entries(row).map((entry) => (
          <Fragment key={entry.key}>
            {entry.separated && <DropdownMenuSeparator />}
            <DropdownMenuItem
              variant={entry.tone === 'destructive' ? 'destructive' : 'default'}
              className={entry.tone === 'primary' ? 'font-medium text-primary' : undefined}
              onSelect={entry.onSelect}
            >
              {entry.icon}
              {entry.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const indent = (depth: number) => ({ paddingLeft: `${0.5 + depth * 1.25}rem` });

  const renderRow = (row: Row) => {
    const key = rowKey(row);
    const target = dropTarget === key;
    const grip = canManage && !narrowed && (
      <GripVertical className="hidden size-4 shrink-0 cursor-grab text-muted-foreground/60 @xl:block" />
    );
    if (row.kind === 'folder') {
      const open = narrowed || !closed.has(row.folder.id);
      return (
        <ContextMenu key={key}>
          <ContextMenuTrigger asChild>
            <div
              {...dragProps(row)}
              className={cn(
                COLUMNS,
                'min-h-14 border-b py-2 pr-1 hover:bg-muted/40 @xl:pr-2',
                target && 'bg-primary/10 ring-2 ring-primary ring-inset',
              )}
              onClick={() =>
                setClosed((prev) => {
                  const next = new Set(prev);
                  if (next.has(row.folder.id)) next.delete(row.folder.id);
                  else next.add(row.folder.id);
                  return next;
                })
              }
            >
              <div className="flex min-w-0 items-center gap-2" style={indent(row.depth)}>
                {grip}
                {open ? (
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                )}
                <Folder className="size-5 shrink-0 fill-amber-300 text-amber-500" />
                <span className="min-w-0 break-words font-medium">{row.folder.name}</span>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {t('templatesPage.library.models', { count: row.count })}
                </span>
              </div>
              <span className={FROM_XL} />
              <span className={FROM_3XL} />
              <span className={FROM_3XL} />
              <span className={FROM_3XL} />
              {actionsButton(row)}
            </div>
          </ContextMenuTrigger>
          {menu(row)}
        </ContextMenu>
      );
    }
    const tpl = row.template;
    const version = tpl.activeVersion;
    const status = isPublished(tpl) ? (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
        {t('templatesPage.library.published')}
      </span>
    ) : (
      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
        {t('templatesPage.library.draft')}
      </span>
    );
    const modified = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
      new Date(tpl.updatedAt),
    );
    return (
      <ContextMenu key={key}>
        <ContextMenuTrigger asChild>
          <div
            {...dragProps(row)}
            onDoubleClick={() => openEditor(tpl)}
            className={cn(
              COLUMNS,
              'min-h-14 border-b py-2 pr-1 hover:bg-muted/40 @xl:pr-2 data-[state=open]:bg-primary/5 data-[state=open]:shadow-[inset_3px_0_0_var(--color-primary)]',
              target && 'shadow-[inset_0_2px_0_var(--color-primary)]',
            )}
          >
            <div className="flex min-w-0 items-center gap-2" style={indent(row.depth + 1)}>
              {grip}
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 break-words">{tpl.name}</span>
                  {isSingleTemplateType(tpl.documentType) && (
                    <span className="shrink-0 rounded bg-sky-50 px-1.5 py-px text-[11px] font-medium text-sky-700">
                      {t(`templateEditor.types.${tpl.documentType}`)}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 @xl:hidden">
                  {status}
                  <span className="text-xs text-muted-foreground">{modified}</span>
                </div>
              </div>
            </div>
            <span className={cn(FROM_3XL, 'tabular-nums')}>
              {tpl.documentType === 'free' ? fieldCount(tpl) : '—'}
            </span>
            <span className={FROM_XL}>{status}</span>
            <span className={cn(FROM_3XL, 'tabular-nums')}>
              {version !== null ? `v${version}` : '—'}
            </span>
            <span className={cn(FROM_3XL, 'text-sm text-muted-foreground')}>{modified}</span>
            {actionsButton(row)}
          </div>
        </ContextMenuTrigger>
        {menu(row)}
      </ContextMenu>
    );
  };

  return (
    <div className="min-h-screen bg-secondary/40">
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {t('templatesPage.title')}
            </h1>
            <p className="text-muted-foreground">{t('templatesPage.library.subtitle')}</p>
            {!canManage && (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                {t('templatesPage.library.readOnly')}
              </p>
            )}
          </div>
          {canManage && (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <Button
                variant="outline"
                className="grow sm:grow-0"
                onClick={() => askNewFolder(null)}
              >
                <FolderPlus className="mr-2 size-4" />
                {t('templatesPage.library.newFolder')}
              </Button>
              <Button className="grow sm:grow-0" onClick={() => askNewTemplate(null)}>
                <Plus className="mr-2 size-4" />
                {t('templatesPage.library.newTemplate')}
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('templatesPage.library.search')}
              className="bg-background pl-9"
            />
          </div>
          <div className="flex max-w-full overflow-x-auto rounded-lg bg-muted p-1">
            {(['all', 'published', 'drafts'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  'shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition',
                  filter === key ? 'bg-background shadow-sm' : 'text-muted-foreground',
                )}
              >
                {t(`templatesPage.library.filters.${key}`)}{' '}
                <span className="text-muted-foreground">{counts[key]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="@container overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <div>
            <div
              className={cn(
                COLUMNS,
                'border-b bg-muted/40 py-3 pr-1 pl-3 text-xs font-medium tracking-wider text-muted-foreground uppercase @xl:pr-2',
              )}
            >
              <span>{t('templatesPage.library.columns.name')}</span>
              <span className={FROM_3XL}>{t('templatesPage.library.columns.fields')}</span>
              <span className={FROM_XL}>{t('templatesPage.library.columns.status')}</span>
              <span className={FROM_3XL}>{t('templatesPage.library.columns.version')}</span>
              <span className={FROM_3XL}>{t('templatesPage.library.columns.modified')}</span>
              <span />
            </div>
            {isLoading ? (
              <div className="py-16 text-center">
                <Spinner />
              </div>
            ) : isError ? (
              <div className="space-y-3 py-12 text-center text-sm">
                <p className="text-destructive">
                  {t('documentsPage.loadFailed')}
                  {error?.message ? ` (${error.message})` : ''}
                </p>
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  {t('verifyDocument.error.retry')}
                </Button>
              </div>
            ) : rows.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                {narrowed ? t('templatesPage.library.noMatch') : t('templatesPage.library.empty')}
              </p>
            ) : (
              rows.map(renderRow)
            )}
            {dragged && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTarget('root');
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  moveInto(dragged, null);
                  setDragged(null);
                  setDropTarget(null);
                }}
                className={cn(
                  'm-2 rounded-lg border-2 border-dashed py-3 text-center text-sm text-muted-foreground',
                  dropTarget === 'root' && 'border-primary bg-primary/5 text-primary',
                )}
              >
                {t('templatesPage.library.dropRoot')}
              </div>
            )}
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          {t('templatesPage.library.footer', {
            folders: folders.length,
            templates: templates.length,
          })}
        </p>
      </main>
      {dialog}
    </div>
  );
}
