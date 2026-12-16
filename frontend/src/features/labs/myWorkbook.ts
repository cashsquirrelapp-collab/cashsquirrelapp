import type { AppSettings, Expense, Job } from '../../../../shared/types';
import { profileFromWelcome, readBusinessProfile } from '../../../../shared/businessProfile';
import { TEMPLATE_INFO, buildBookTemplate } from '../../../../shared/bookTemplates';
import { buildXlsx } from '../../../../shared/xlsxWriter';
import { download, templateData } from './TemplateDialog';
import { workbookOwner, type WorkbookOwner } from './workbookOwner';

// The person's own bookkeeping workbook, without any question: the one for their kind of work (the six answers, or what
// they said at sign-up) with this year's records already in. Used for the Google Sheet made for them and the Excel file.
export function myWorkbook(jobs: Job[], expenses: Expense[], settings: AppSettings | undefined, year = new Date().getFullYear(), owner: WorkbookOwner = workbookOwner()) {
  const profile = readBusinessProfile(settings?.business) ?? profileFromWelcome(settings?.onboarding as never);
  const rows = templateData(jobs, expenses, year);
  const { id } = buildBookTemplate(profile, { year });
  return {
    id,
    records: id === 'office' ? 0 : rows.income.length + rows.expenses.length,
    // Sarabun for a Google Sheet (a Google font for formal Thai), Tahoma for Excel (on every Windows and Mac).
    build(font: 'Tahoma' | 'Sarabun') {
      const book = buildBookTemplate(profile, { year, data: rows, owner: owner.name, tier: owner.tier });
      return { fileName: book.fileName, bytes: buildXlsx(book.sheets, { title: TEMPLATE_INFO[book.id].title, font }) };
    },
  };
}

export function downloadMyWorkbook(jobs: Job[], expenses: Expense[], settings: AppSettings): void {
  const { bytes, fileName } = myWorkbook(jobs, expenses, settings).build('Tahoma');
  download(bytes, fileName);
}
