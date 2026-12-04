import { Outlet, useParams } from '@tanstack/react-router';
import { useEffect } from 'react';
import { PortalShell, rememberChild } from './portal-shell';
import { loadTelegramScript, telegramLaunchData } from './telegram';

/**
 * The frame of the parent portal (task 11.2, pull request #294; `10`, What parents see: "switches
 * between children at the top of the page"): the portal's shell around the page of the child in
 * the address. The child switcher lists each child the server answers (an open link, portal
 * access on, active, in any branch); switching keeps the page.
 *
 * Inside the mini app every portal page loads Telegram's script, not only the start page: a
 * reload inside the mini app opens the page in the address, and Telegram's events to the page
 * (`TelegramGameProxy.receiveEvent`) then found no script to take them (Sentry
 * SODIQ-PRODUCTION-WEB-W). Outside Telegram nothing is loaded.
 */
export function PortalFrame(): React.JSX.Element {
  const params: { studentId?: string } = useParams({ strict: false });
  const studentId = params.studentId;
  useEffect(() => {
    if (studentId !== undefined) rememberChild(studentId);
  }, [studentId]);
  useEffect(() => {
    if (telegramLaunchData() !== undefined) void loadTelegramScript();
  }, []);
  return (
    <PortalShell studentId={studentId}>
      <Outlet />
    </PortalShell>
  );
}
