import {
  viewExportRequestSchema,
  type ViewExportFormat,
  type ViewKind,
  type ViewSpan,
} from '@sodiq/shared';
import { api, branchHeader } from '@/api/client';
import { useTranslation } from 'react-i18next';
import { DownloadIcon, MoreHorizIcon, PrintIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTimetableFile } from './timetable-file-buttons';

/** The view the buttons print: what the page shows. */
export interface ShownView {
  kind: ViewKind;
  /** The class, teacher or room; `null` for the school. */
  id: string | null;
  date: string;
  span: ViewSpan;
}

/** The body of the export route for the view and format (review correction 6: each kind its own id). */
function bodyOf(view: ShownView, format: ViewExportFormat) {
  const common = { date: view.date, span: view.span, format };
  const id = view.id ?? '';
  return viewExportRequestSchema.parse(
    view.kind === 'branch'
      ? { kind: 'branch', ...common }
      : view.kind === 'class'
        ? { kind: 'class', classId: id, ...common }
        : view.kind === 'teacher'
          ? { kind: 'teacher', staffId: id, ...common }
          : { kind: 'room', roomId: id, ...common },
  );
}

/**
 * Print, PDF and Excel of the view shown (task 5.9c-1, pull request #199; `06`, Views and
 * outputs). The server makes every file and logs it, in the scope of the role (decisions 2 and 5).
 * Task 11.42: they sit in the page's "⋯" menu (`06`, On a computer and On a phone: "Print, PDF
 * and Excel in the page's menu"); a refusal shows under the header.
 */
export function useViewFile(view: ShownView | null) {
  return useTimetableFile((format) =>
    api.POST('/api/timetable/views/export', {
      params: { header: branchHeader() },
      body: bodyOf(view ?? { kind: 'branch', id: null, date: '', span: 'day' }, format),
      parseAs: 'blob',
    }),
  );
}

/** The page's "⋯" menu: a square icon button (`web.md`) with Print, PDF and Excel. */
export function ViewFilesMenu({
  file,
  disabled,
}: {
  file: ReturnType<typeof useViewFile>;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const off = disabled || file.pending;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="secondary"
            size="icon"
            aria-label={t('timetable.views.menu')}
            data-view-menu=""
          />
        }
      >
        <MoreHorizIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem
          disabled={off}
          onClick={() => {
            file.start('print');
          }}
        >
          <PrintIcon />
          {t('timetable.views.print')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={off}
          onClick={() => {
            file.start('pdf');
          }}
        >
          <DownloadIcon />
          {t('timetable.views.pdf')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={off}
          onClick={() => {
            file.start('xlsx');
          }}
        >
          <DownloadIcon />
          {t('timetable.views.excel')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
