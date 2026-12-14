import { PERMISSIONS, permits, type CardLinksMade, type CardQrRow } from '@sodiq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/components/confirm-dialog';
import { FailureAlert } from '@/components/failure-alert';
import { ErrorState, LoadingOutline } from '@/components/states';
import { useView } from '@/features/access/use-view';
import { languageOf } from '@/i18n/i18n';
import { momentDateText, momentText } from '@/lib/dates';
import { save } from '@/components/list/use-export';
import { Button } from '@/components/ui/button';
import { SECTION_TITLE } from '@/components/ui/control';
import {
  cardLinkKey,
  cardQrCodes,
  downloadCardList,
  makeCardLinks,
  qrZip,
  replaceCardLink,
  studentCardLinkQuery,
  switchOffCardLink,
} from './student-cards-api';

/** The size of a QR code's PNG file, in pixels: sharp when printed on a card. */
const QR_SIZE = 512;

/** A canvas as the bytes of a PNG file. */
function pngOf(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('The QR code could not be drawn.'));
        return;
      }
      void blob.arrayBuffer().then((buffer) => {
        resolve(new Uint8Array(buffer));
      }, reject);
    }, 'image/png');
  });
}

/**
 * The QR codes of the rows as one zip (`04`, Downloads: "one PNG file per student named by class,
 * surname and name, in one zip file"): each drawn on a canvas out of sight, then zipped and saved.
 */
function QrZipper({
  rows,
  fileName,
  onDone,
}: {
  rows: readonly CardQrRow[];
  fileName: string;
  onDone: (error: unknown) => void;
}) {
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  // The parent draws a new callback on every render; the zip is made once per set of rows.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => {
    let stopped = false;
    void qrZip(rows, (url) => {
      const canvas = canvases.current.get(url);
      return canvas === undefined
        ? Promise.reject(new Error('The QR code was not drawn.'))
        : pngOf(canvas);
    }).then(
      (zip) => {
        if (stopped) return;
        save(new Blob([zip as BlobPart], { type: 'application/zip' }), `${fileName}.zip`);
        done.current(null);
      },
      (error: unknown) => {
        if (!stopped) done.current(error);
      },
    );
    return () => {
      stopped = true;
    };
  }, [rows, fileName]);
  return (
    <div aria-hidden className="sr-only">
      {rows.map((row) => (
        <QRCodeCanvas
          key={row.studentId}
          value={row.url}
          size={QR_SIZE}
          marginSize={4}
          ref={(canvas) => {
            if (canvas === null) canvases.current.delete(row.url);
            else canvases.current.set(row.url, canvas);
          }}
        />
      ))}
    </div>
  );
}

/**
 * "Card links" of the ticked students (`04`, Student cards: Making links, Downloads; task 11.64),
 * in the side panel of the student list: make the links, download the QR codes and the list.
 */
export function CardLinksPanel({
  studentIds,
  onClose,
}: {
  studentIds: readonly string[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const [made, setMade] = useState<CardLinksMade | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<readonly CardQrRow[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  // A second tap before the button is drawn switched off sends nothing (`.claude/rules/web.md`).
  const busy = useRef(false);

  const once = <T,>(run: () => Promise<T>) => {
    if (busy.current) return Promise.reject(new Error('busy'));
    busy.current = true;
    return run().finally(() => {
      busy.current = false;
    });
  };

  const make = useMutation({
    mutationFn: () => once(() => makeCardLinks(studentIds)),
    onMutate: () => {
      setFailure(null);
    },
    onSuccess: setMade,
    onError: setFailure,
  });
  const qr = useMutation({
    mutationFn: () => once(() => cardQrCodes(studentIds)),
    onMutate: () => {
      setFailure(null);
      setSaid(null);
    },
    onSuccess: (answer) => {
      setSaid(
        [
          t('studentCards.downloaded', { n: number.format(answer.rows.length) }),
          answer.leftOut > 0 ? t('studentCards.leftOut', { n: number.format(answer.leftOut) }) : '',
        ]
          .filter((line) => line !== '')
          .join(' '),
      );
      if (answer.rows.length > 0) setDrawing(answer.rows);
    },
    onError: setFailure,
  });
  const list = useMutation({
    mutationFn: () => once(() => downloadCardList(studentIds)),
    onMutate: () => {
      setFailure(null);
      setSaid(null);
    },
    onSuccess: (leftOut) => {
      setSaid(leftOut > 0 ? t('studentCards.leftOut', { n: number.format(leftOut) }) : null);
    },
    onError: setFailure,
  });
  const pending = make.isPending || qr.isPending || list.isPending || drawing !== null;

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {t('studentCards.ticked', {
          count: studentIds.length,
          n: number.format(studentIds.length),
        })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => void make.mutateAsync().catch(() => undefined)}>
          {t('studentCards.make')}
        </Button>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => void qr.mutateAsync().catch(() => undefined)}
        >
          {t('studentCards.qr')}
        </Button>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => void list.mutateAsync().catch(() => undefined)}
        >
          {t('studentCards.list')}
        </Button>
      </div>
      {made !== null && (
        <p role="status" className="text-sm" data-cards="made">
          {t('studentCards.made', {
            made: number.format(made.made),
            kept: number.format(made.kept),
            notActive: number.format(made.notActive),
          })}
        </p>
      )}
      {said !== null && (
        <p role="status" className="text-sm" data-cards="downloaded">
          {said}
        </p>
      )}
      {failure !== null && <FailureAlert error={failure} />}
      {drawing !== null && (
        <QrZipper
          rows={drawing}
          fileName={t('studentCards.qrFile')}
          onDone={(error) => {
            setDrawing(null);
            if (error !== null) setFailure(error);
          }}
        />
      )}
      <div>
        <Button variant="ghost" onClick={onClose}>
          {t('people.students.cancel')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The part "Card link" of the profile's Overview (`04`, Student cards: "The profile's Overview
 * shows the student's link and QR code"; task 11.64), for the readers of `student_cards`: the QR
 * code, the link, when it was made, opened and how often; Replace link and Switch off, each
 * asked first; Make link when there is none.
 */
export function StudentCardPart({ studentId, name }: { studentId: string; name: string }) {
  const { t, i18n } = useTranslation();
  const language = languageOf(i18n);
  const number = new Intl.NumberFormat(i18n.language);
  const { role, branchId } = useView();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const reads = role !== null && permits(PERMISSIONS, role, 'student_cards', 'view');
  const link = useQuery({
    ...studentCardLinkQuery(branchId, studentId),
    enabled: reads && branchId !== null,
  });
  const [said, setSaid] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: cardLinkKey(studentId) });
  const change = useMutation({
    mutationFn: async (kind: 'make' | 'replace' | 'switchOff') => {
      const current = link.data?.link ?? null;
      if (kind === 'make') {
        await makeCardLinks([studentId]);
        return null;
      }
      if (current === null) return null;
      const go = await confirm({
        title: t(
          kind === 'replace'
            ? 'studentCards.profile.replaceTitle'
            : 'studentCards.profile.switchOffTitle',
        ),
        text: t(
          kind === 'replace'
            ? 'studentCards.profile.replaceText'
            : 'studentCards.profile.switchOffText',
        ),
        action: t(
          kind === 'replace' ? 'studentCards.profile.replace' : 'studentCards.profile.switchOff',
        ),
        names: [name],
        destructive: true,
      });
      if (!go) return null;
      if (kind === 'replace') {
        await replaceCardLink(studentId, current.id);
        return t('studentCards.profile.replaced');
      }
      await switchOffCardLink(studentId, current.id);
      return t('studentCards.profile.switchedOff');
    },
    onMutate: () => {
      setSaid(null);
    },
    onSuccess: (text) => {
      if (text !== null) setSaid(text);
    },
    onSettled: () => refresh(),
  });

  if (!reads) return null;
  let body;
  if (link.isPending) {
    body = <LoadingOutline lines={2} />;
  } else if (link.isError) {
    body = <ErrorState error={link.error} onRetry={() => void link.refetch()} />;
  } else if (link.data.link === null) {
    body = (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">{t('studentCards.profile.none')}</p>
        <Button
          size="sm"
          variant="secondary"
          disabled={change.isPending}
          onClick={() => change.mutate('make')}
        >
          {t('studentCards.profile.makeOne')}
        </Button>
      </div>
    );
  } else {
    const live = link.data.link;
    body = (
      <div className="flex flex-wrap items-start gap-4">
        <QRCodeSVG
          value={live.url}
          size={128}
          marginSize={2}
          role="img"
          aria-label={t('studentCards.profile.qr')}
          className="rounded-md bg-white"
        />
        <div className="grid min-w-0 flex-1 gap-2 text-sm">
          <a
            href={live.url}
            target="_blank"
            rel="noreferrer"
            className="text-link break-all"
            data-cards="url"
          >
            {live.url}
          </a>
          <p className="text-muted-foreground">
            {live.madeBy === null
              ? t('studentCards.profile.madeNoName', {
                  date: momentDateText(language, live.madeAt),
                })
              : t('studentCards.profile.made', {
                  date: momentDateText(language, live.madeAt),
                  name: live.madeBy,
                })}
          </p>
          <p className="text-muted-foreground" data-cards="opened">
            {live.lastOpenedAt === null
              ? t('studentCards.profile.never')
              : t('studentCards.profile.opened', {
                  moment: momentText(language, live.lastOpenedAt),
                  n: number.format(live.openedCount),
                })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(live.url).then(() => {
                  setSaid(t('studentCards.profile.copied'));
                });
              }}
            >
              {t('studentCards.profile.copy')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={change.isPending}
              onClick={() => change.mutate('replace')}
            >
              {t('studentCards.profile.replace')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={change.isPending}
              onClick={() => change.mutate('switchOff')}
            >
              {t('studentCards.profile.switchOff')}
            </Button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <section className="grid gap-3" aria-labelledby={`card-link-${studentId}`} data-cards="profile">
      <h3 id={`card-link-${studentId}`} className={SECTION_TITLE}>
        {t('studentCards.profile.title')}
      </h3>
      {body}
      {said !== null && (
        <p role="status" className="text-sm">
          {said}
        </p>
      )}
      {change.isError && <FailureAlert error={change.error} />}
    </section>
  );
}
