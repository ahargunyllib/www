/** Asks before a destructive action, with the browser's own dialog. */
// oxlint-disable-next-line no-alert -- a native confirm is enough for a one-person CMS
export const confirmAction = (message: string) => window.confirm(message);
