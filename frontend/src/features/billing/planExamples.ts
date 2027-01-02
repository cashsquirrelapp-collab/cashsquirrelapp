// Which example opens from each line of a plan card, in the order of shared/planPitch.ts (null: that line has none). The
// examples themselves are marketing/v6/FeatureExamples.tsx, loaded only when one is opened.
import type { SoldPlan } from '../../../../shared/planPitch';
import type { FeatureKey } from '../marketing/v6/FeatureExamples';

const LINE_EXAMPLES: Record<SoldPlan, (FeatureKey | null)[]> = {
  free: ['board', 'cats', 'records', null, null, 'vault'],
  pro: ['chat', 'alarm', 'slipPro', 'brand', 'report', 'tax', 'vault'],
};
/** The examples of a plan in order, as the window walks them. */
export const planExamples = (plan: SoldPlan): FeatureKey[] => LINE_EXAMPLES[plan].filter((key): key is FeatureKey => key !== null);
/** Where a line's example is in that order; -1 without one. */
export const exampleOfLine = (plan: SoldPlan, line: number): number => {
  const key = LINE_EXAMPLES[plan][line];
  return key ? planExamples(plan).indexOf(key) : -1;
};
