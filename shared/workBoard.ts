import type { AppSettings, Job } from './types.js';
import { groupOrder, SENT_STAGE, NO_STAGE, STAGE_LABEL_MAX, STAGES_MAX, tidyStages, withStage, workStagesOf, type WorkStage } from './workStages.js';
import { PART_NAME_MAX } from './jobParts.js';

// A board set up for the person's own line of work (owner, 2026-12-19: "ให้น้องกระรอกช่วยสร้างเทมเพลตขึ้นมาให้ได้ว่าทำงานเกี่ยวกับอะไร ...
// อาจจะเป็นแบบอสังหาริมทรัพย์หรือการจัดงาน เอเจนซี่ต่างๆ"): เลขา thinks of the words, this file keeps the rules. What the person already has
// is never lost by it: a status with the same name is the same status, the others stay after the new ones, and only a
// request to start over (`replace`) takes them away. Pure.

/** A set of งานย่อย the trade repeats, put into a job at one press. */
export interface WorkTemplate { id: string; name: string; pieces: string[] }
export const WORK_ABOUT_MAX = 200;
export const TEMPLATES_MAX = 12;
export const TEMPLATE_NAME_MAX = 60;
export const TEMPLATE_PIECES_MAX = 40;
export const TEMPLATE_ID = /^wt-[a-z0-9]{4,20}$/;

export interface BoardSetup {
  /** What they do, in a few words. */
  about?: string;
  /** In order, from the job coming in to handed over; a name, or one already given its id and colour. */
  stages?: readonly (string | WorkStage)[];
  /** Only these statuses: the person asked to start over. */
  replace?: boolean;
  templates?: readonly { id?: string; name: string; pieces: readonly string[] }[];
  /** Templates to take away, by name. */
  dropTemplates?: readonly string[];
}
type BoardSettings = Pick<AppSettings, 'workStages' | 'stageOrder' | 'workAbout' | 'workTemplates'>;

const words = (typed: unknown, most: number) => String(typed ?? '').replace(/\s+/g, ' ').trim().slice(0, most).trim();
const same = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

export function workTemplatesOf(settings: Pick<AppSettings, 'workTemplates'> | null | undefined): WorkTemplate[] {
  const list = Array.isArray(settings?.workTemplates) ? settings.workTemplates : [], seen = new Set<string>();
  return list.flatMap(item => {
    const id = String(item?.id ?? ''), name = words(item?.name, TEMPLATE_NAME_MAX);
    const pieces = (Array.isArray(item?.pieces) ? item.pieces : []).map(piece => words(piece, PART_NAME_MAX)).filter(Boolean).slice(0, TEMPLATE_PIECES_MAX);
    if (!TEMPLATE_ID.test(id) || !name || !pieces.length || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name, pieces }];
  }).slice(0, TEMPLATES_MAX);
}
export const workAboutOf = (settings: Pick<AppSettings, 'workAbout'> | null | undefined) => words(settings?.workAbout, WORK_ABOUT_MAX);

const templateId = (taken: readonly WorkTemplate[], random: () => number) => {
  for (;;) {
    const id = `wt-${Math.floor(random() * 36 ** 8).toString(36).padStart(8, '0')}`;
    if (!taken.some(item => item.id === id)) return id;
  }
};

export interface BoardResult {
  /** What to save over the settings. */
  patch: BoardSettings;
  /** The whole board as it will be, and what is new on it. */
  stages: WorkStage[]; added: WorkStage[]; removed: WorkStage[]; templates: WorkTemplate[]; changedTemplates: WorkTemplate[]; about: string;
  /** Names that did not fit (the list is full). */
  left: string[];
}

export function setUpBoard(settings: BoardSettings | null | undefined, setup: BoardSetup, random: () => number = Math.random): BoardResult {
  const before = workStagesOf(settings);
  let all: readonly WorkStage[] = before;
  const asked: string[] = [], left: string[] = [];
  for (const item of setup.stages ?? []) {
    const label = words(typeof item === 'string' ? item : item.label, STAGE_LABEL_MAX);
    if (!label) continue;
    // One prepared before and applied to a list changed since keeps its id, so the jobs given it still find it.
    const kept = typeof item !== 'string' && !all.some(stage => same(stage.label, label) || stage.id === item.id) && all.length < STAGES_MAX ? item : null;
    const made = kept ? { stages: [...all, kept], stage: kept } : withStage(all, label);
    if (!made) { left.push(label); continue; }
    all = made.stages;
    if (!asked.includes(made.stage.id)) asked.push(made.stage.id);
  }
  // Those asked for stand in the order they were said, the person's others after them.
  const pick = (id: string) => all.find(stage => stage.id === id)!;
  const rest = setup.replace && asked.length ? [] : all.filter(stage => !asked.includes(stage.id));
  const stages = tidyStages([...asked.map(pick), ...rest]);
  const removed = before.filter(stage => !stages.some(item => item.id === stage.id));
  const order = settings?.stageOrder ? groupOrder(stages, settings.stageOrder.filter(id => id === NO_STAGE || id === SENT_STAGE || stages.some(stage => stage.id === id))) : undefined;

  let templates = workTemplatesOf(settings).filter(item => !(setup.dropTemplates ?? []).some(name => same(words(name, TEMPLATE_NAME_MAX), item.name)));
  const changedTemplates: WorkTemplate[] = [];
  for (const item of setup.templates ?? []) {
    const name = words(item.name, TEMPLATE_NAME_MAX), pieces = [...new Set(item.pieces.map(piece => words(piece, PART_NAME_MAX)).filter(Boolean))].slice(0, TEMPLATE_PIECES_MAX);
    if (!name || !pieces.length) continue;
    const there = templates.find(entry => same(entry.name, name));
    if (!there && templates.length >= TEMPLATES_MAX) { left.push(name); continue; }
    const made = { id: there?.id ?? (item.id && TEMPLATE_ID.test(item.id) ? item.id : templateId(templates, random)), name, pieces };
    templates = there ? templates.map(entry => (entry.id === made.id ? made : entry)) : [...templates, made];
    changedTemplates.push(made);
  }
  const about = words(setup.about, WORK_ABOUT_MAX) || workAboutOf(settings);
  return {
    patch: { ...(stages.length || before.length ? { workStages: stages } : {}), ...(order ? { stageOrder: order } : {}), ...(templates.length || settings?.workTemplates ? { workTemplates: templates } : {}), ...(about ? { workAbout: about } : {}) },
    stages, added: stages.filter(stage => !before.some(item => item.id === stage.id)), removed, templates, changedTemplates, about, left,
  };
}

/** A status by its name, as a person or เลขา says it. */
export const stageNamed = (stages: readonly WorkStage[], typed: string) => stages.find(stage => same(stage.label, words(typed, STAGE_LABEL_MAX)));
/** A job's pieces in a few words: "ส่งแล้ว 12/30". */
export const piecesWords = (job: Pick<Job, 'parts'>) => (job.parts?.length ? `ส่งแล้ว ${job.parts.filter(part => part.sent).length}/${job.parts.length}` : '');
