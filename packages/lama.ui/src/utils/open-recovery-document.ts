// packages/lama.ui/src/utils/open-recovery-document.ts

import { type RecoveryBundle } from './recovery-url';

export interface RecoveryDocumentOptions {
  appName: string;
  logoUrl: string;
  webUrl: string;
  bundle: RecoveryBundle;
}

/**
 * Open the recovery document in a new window for printing.
 * Renders the RecoveryDocument component into a popup window.
 */
export async function openRecoveryDocument(options: RecoveryDocumentOptions): Promise<void> {
  const { createRoot } = await import('react-dom/client');
  const { createElement } = await import('react');
  const { RecoveryDocument } = await import('../components/recovery/RecoveryDocument');

  const printWindow = window.open('', '_blank', 'width=800,height=1000');
  if (!printWindow) {
    throw new Error('Could not open print window. Please allow popups for this site.');
  }

  // Copy stylesheets for font access
  const baseUrl = window.location.href;
  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <base href="${baseUrl}" />
      <title>${options.appName} Identity Recovery Key</title>
      <meta charset="utf-8" />
    </head>
    <body>
      <div id="recovery-root"></div>
    </body>
    </html>
  `);
  printWindow.document.close();

  const root = printWindow.document.getElementById('recovery-root');
  if (!root) {
    printWindow.close();
    throw new Error('Failed to initialize print window');
  }

  const reactRoot = createRoot(root);
  reactRoot.render(createElement(RecoveryDocument, options));
}
