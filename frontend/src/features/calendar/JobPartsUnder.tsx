import React from 'react';
import type { Job } from '../../../../shared/types';
import { useSavedLine, type JobEditing } from './JobFields';
import { JobParts, PARTS_START, type PartsTools } from './JobParts';

/** งานย่อย under their job in หน้างาน (owner, 2026-12-19): the list of the job's own page, each with its status and its day; a press on one opens its page. */
export function JobPartsUnder({ job, editing, tools, phone, onOpen }: { job: Job; editing: JobEditing; tools: PartsTools; phone: boolean; onOpen: (partId: string) => void }) {
  const { apply, line } = useSavedLine(job, editing);
  const [at, setAt] = React.useState(PARTS_START);
  return (
    <>
      <JobParts job={job} tools={tools} apply={apply} phone={phone} at={at} onGo={next => (next.part ? onOpen(next.part) : setAt(next))} />
      {line}
    </>
  );
}
