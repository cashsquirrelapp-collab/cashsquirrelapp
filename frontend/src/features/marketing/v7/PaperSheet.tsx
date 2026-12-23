import type { Invoice } from '../../../../../shared/types';
import { Sheet, useDocumentStyles } from '../v5/DocsLive';

/** The A4 page of v7/Papers.tsx, in a file of its own: the app's document sheet with its font is about as heavy as the landing's whole
 *  first screen, so it is fetched only when the documents come near the screen. */
export default function PaperSheet({ invoice }: { invoice: Invoice }) {
  useDocumentStyles();
  return <Sheet key={invoice.id} invoice={invoice} />;
}
