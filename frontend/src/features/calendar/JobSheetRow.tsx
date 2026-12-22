import React from 'react';
import type { Job } from '../../../../shared/types';

const SheetRowLine = React.lazy(() => import('../labs/SheetSource').then(module => ({ default: module.SheetRowLine })));

/** On an opened job that came from the person's Google sheet: which row it is, and ดูในชีต, as in its form. */
export const JobSheetRow = ({ job, phone = false }: { job: Job; phone?: boolean }) => (job.sheetLink ? <React.Suspense fallback={null}><div className="job-sheetrow"><SheetRowLine job={job} mobile={phone} /></div></React.Suspense> : null);
