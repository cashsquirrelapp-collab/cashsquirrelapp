import { z } from 'zod';
import { isValidWhtRate } from './wht.js';
import { isDocumentColorValue } from './documentColors.js';
import { onboardingRecordSchema } from './onboarding.js';
import { BOARD_COVERS_SAVED, JOB_COVERS_SAVED, BOARD_FILE_ID, BOARD_GOAL_MAX, BOARD_LINE_MAX, BOARD_NOTE_MAX, BOARD_NOTE_TONES, BOARD_PAPERS, BOARD_PIN_ID, BOARD_PINS_MAX, BOARD_TITLE_MAX } from './boardLook.js';
import { businessProfileSchema } from './businessProfile.js';
import { EXTRAS_MAX, EXTRA_COUNT_MAX, EXTRA_ID, EXTRA_NAME_MAX, PIECE_TIMES_MAX } from './jobExtras.js';
import { PARTS_MAX, PART_FILES_MAX, PART_NAME_MAX, PART_NOTE_MAX,PART_TICKS_MAX} from './jobParts.js';
import { PART_COLUMNS_MAX, PART_COLUMN_KINDS, PART_FIELDS_MAX, COLUMNS_MAX, COLUMN_ID, COLUMN_KINDS, COLUMN_LABEL_MAX, FIELDS_MAX, FIELD_TEXT_MAX, FORMULA_NUMBER_MAX, FORMULA_OPS, FORMULA_STEPS_MAX, JOB_FIGURES } from './jobColumns.js';
export const entityTables = ['cashflow_jobs','cashflow_expenses','cashflow_goals','cashflow_invoices','cashflow_documents'] as const;
const id=z.string().min(1).max(128).refine(value=>!['__proto__','prototype','constructor'].includes(value));
const money=z.number().finite().min(0).max(1_000_000_000_000);
const text=z.string().max(10000);
export const notificationPreferences=z.object({
 enabled:z.boolean().optional(), alertEmail:z.union([z.email().max(254),z.literal('')]).optional(),
 serviceType:z.enum(['mailto','emailjs']).optional(),emailjsServiceId:text.optional(),emailjsTemplateId:text.optional(),emailjsPublicKey:text.optional(),
 pendingQueue:z.array(z.object({id,jobId:id,jobName:text,client:text,pendingAmount:money,dueDate:text,detectedDate:text,status:z.enum(['pending','sent','skipped']),sentDate:text.optional()})).max(10000).optional(),
 dailyDigestEnabled:z.boolean().optional(),monthlyReportEnabled:z.boolean().optional(),wht50ReminderEnabled:z.boolean().optional(),deliveryReminderEnabled:z.boolean().optional(),
 // เวลาเตือนส่งงาน (shared/deliveryTime.ts): a quarter hour, Bangkok time.
 deliveryReminderTime:z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/).optional()
});
// The person's own account from a slip (bank code + last four digits only) and the slip's reference (shared/slipAccounts.ts).
const slipAccount=z.object({bank:z.string().regex(/^[A-Z ]{2,8}$/),last4:z.string().regex(/^\d{4}$/)}).strict();
const slipRef=z.string().regex(/^[A-Z0-9]{6,40}$/);
const installment=z.object({id:text,label:z.string().min(1).max(100),amount:money,dueDate:z.string().nullable(),paidAt:z.string().nullable(),status:z.enum(['pending','paid'])});
// งานย่อย (shared/jobParts.ts): the limits together keep a full job well inside one request.
const partDay=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const part=z.object({id:z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),name:z.string().min(1).max(PART_NAME_MAX),stage:z.string().max(40).regex(/^[a-z0-9][a-z0-9-]*$/).nullable().optional(),date:partDay,sent:z.boolean().optional(),sentDate:partDay,stageSent:z.boolean().optional(),sentAt:z.record(z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).refine(held=>Object.keys(held).length<=PART_TICKS_MAX,'too many statuses').optional(),fields:z.record(z.string().regex(COLUMN_ID),z.union([z.string().max(FIELD_TEXT_MAX),z.number().finite(),z.boolean()])).refine(held=>Object.keys(held).length<=PART_FIELDS_MAX,'too many columns').optional(),note:z.string().max(PART_NOTE_MAX).optional(),files:z.array(z.string().min(1).max(60)).max(PART_FILES_MAX).optional()}).strict();
// คิดเงินเพิ่ม (shared/jobExtras.ts).
const times=z.number().int().min(0).max(EXTRA_COUNT_MAX);
const extra=z.object({id:z.string().regex(EXTRA_ID),name:z.string().trim().min(1).max(EXTRA_NAME_MAX),price:money,count:times,free:times,stage:z.string().max(40).regex(/^[a-z0-9][a-z0-9-]*$/).optional(),from:z.array(z.string().max(40)).max(PARTS_MAX+1).optional(),each:z.record(z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),z.number().int().min(0).max(PIECE_TIMES_MAX)).refine(value=>Object.keys(value).length<=PARTS_MAX).optional()}).strict();
const job=z.object({id,name:z.string().min(1).max(500),value:money,received:money,pending:money,client:text,type:text,status:text,creditTerm:z.number().int().min(0).max(3650),note:text,payDate:z.string().nullable(),hoursSpent:money.optional(),whtRate:z.number().min(0).max(100).refine(isValidWhtRate,'WHT rate allows at most 2 decimals').optional(),whtAmount:money.optional(),followUpCount:z.number().int().min(0).optional(),depositDate:z.string().max(10).nullable().optional(),depositAmount:money.optional(),remindAt:z.string().max(10).nullable().optional(),remindTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),remindKind:z.enum(['deliver','payment','other']).nullable().optional(),remindNote:z.string().max(80).nullable().optional(),installments:z.array(installment).max(100).optional(),extras:z.array(extra).max(EXTRAS_MAX).optional(),parts:z.array(part).max(PARTS_MAX).refine(list=>new Set(list.map(item=>item.id)).size===list.length,'the same piece twice').optional(),wht50NotNeeded:z.boolean().optional(),account:slipAccount.optional(),slipRefs:z.array(slipRef).max(200).optional(),workStage:z.string().max(40).regex(/^[a-z0-9][a-z0-9-]*$/).nullable().optional(),workStageSent:z.boolean().optional(),sentWhole:z.boolean().nullable().optional(),sentBefore:z.string().max(10).nullable().optional(),cover:z.enum(JOB_COVERS_SAVED).nullable().optional(),photo:z.enum(BOARD_COVERS_SAVED).nullable().optional(),fields:z.record(z.string().regex(COLUMN_ID),z.union([z.string().max(FIELD_TEXT_MAX),z.number().finite(),z.boolean()])).refine(held=>Object.keys(held).length<=FIELDS_MAX,'too many columns').optional()}).passthrough();
const expense=z.object({id,name:z.string().min(1).max(500),amount:money,category:text,date:text,note:text.optional(),account:slipAccount.optional(),slipRef:slipRef.optional()}).passthrough();
const goal=z.object({id,name:z.string().min(1).max(500),target:money,current:money,history:z.array(z.object({id,type:z.enum(['deposit','withdraw']),amount:money,date:text,reason:text}).passthrough()).max(10000).optional()}).passthrough();
const profile=z.object({name:text,address:text,phone:text,email:text,taxId:text,bankName:text,bankAccount:text,bankAccountName:text,promptPayId:z.string().max(40).optional(),qrSource:z.enum(['promptpay','bank']).optional(),logoUrl:z.string().max(500000).optional(),signatureUrl:z.string().max(500000).optional(),logoHeight:z.number().min(20).max(300).optional(),logoPosition:z.enum(['left','center','right','custom']).optional(),logoOffset:z.number().min(0).max(100).optional(),docColor:z.string().max(12).refine(isDocumentColorValue,'unknown document colour').optional(),website:text.optional()});
const invoice=z.object({id,documentType:z.enum(['invoice','receipt','quotation','taxInvoice','receiptTaxInvoice']),documentNo:text,createdDate:text,issuer:profile,client:z.object({name:text,address:text,phone:text,email:text,taxId:text,contactName:text.optional(),code:text.optional(),branch:text.optional()}),items:z.array(z.object({id,description:text,quantity:money,price:money,discount:money.optional(),unit:text.optional(),detail:text.optional()})).max(1000),vatRate:z.number().min(0).max(100),whtRate:z.number().min(0).max(100)}).passthrough();
// Rows taken from the connected sheet (frontend/src/features/labs/sheetSync.ts): at most 12 tabs × 400 rows are read.
const seenCounts=z.record(z.string().max(40),z.number().int().min(0).max(100000)).refine(value=>Object.keys(value).length<=6000,'too many');
const settings=z.object({monthlyExpense:money,monthlyRevenueGoal:money,savingsPercentage:z.number().min(0).max(100),fixedExpenseItems:z.array(z.object({id,name:text,amount:money})).max(1000).optional(),cashOpening:z.object({amount:z.number().finite().min(-1e12).max(1e12),createdAt:z.string().max(40),updatedAt:z.string().max(40)}).strict().optional(),onboarding:onboardingRecordSchema.optional(),business:businessProfileSchema.optional(),filed:z.record(z.string().regex(/^[a-z0-9]+:\d{4}(-\d{2})?$/),z.string().max(40)).refine(value=>Object.keys(value).length<=400,'too many').optional(),accountNames:z.record(z.string().regex(/^[A-Z ]{2,8}:\d{4}$/),z.string().max(40)).refine(value=>Object.keys(value).length<=50,'too many').optional(),expenseCategories:z.array(z.string().trim().min(1).max(60)).max(100).optional(),receiptSigners:z.object({business:z.string().max(120).optional(),payer:z.string().max(120).optional(),approver:z.string().max(120).optional()}).strict().optional(),sheetSeen:z.object({fileId:z.string().max(300),jobs:seenCounts.optional(),expenses:seenCounts.optional()}).passthrough().optional(),recurringMade:z.object({month:z.string().regex(/^\d{4}-\d{2}$/),ids:z.array(z.string().max(100)).max(200)}).optional(),
 // สถานะงาน (shared/workStages.ts, 2026-12-18): the account's own list.
 workStages:z.array(z.object({id:z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),label:z.string().trim().min(1).max(30),tone:z.number().int().min(0).max(47).optional(),charge:money.optional()}).strict()).max(30).optional(),
 jobColumns:z.array(z.object({id:z.string().regex(COLUMN_ID),label:z.string().trim().min(1).max(COLUMN_LABEL_MAX),kind:z.enum(COLUMN_KINDS as [string,...string[]]),options:z.array(z.object({id:z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),label:z.string().trim().min(1).max(30),tone:z.number().int().min(0).max(47).optional()}).strict()).max(30).optional(),formula:z.array(z.object({op:z.enum(FORMULA_OPS as [string,...string[]]),of:z.union([z.enum(JOB_FIGURES),z.string().regex(COLUMN_ID),z.number().min(-FORMULA_NUMBER_MAX).max(FORMULA_NUMBER_MAX)])}).strict()).min(1).max(FORMULA_STEPS_MAX).optional(),as:z.literal('number').optional()}).strict()).max(COLUMNS_MAX).refine(list=>new Set(list.map(item=>item.id)).size===list.length,'the same column twice').optional(),
 partColumns:z.array(z.object({id:z.string().regex(COLUMN_ID),label:z.string().trim().min(1).max(COLUMN_LABEL_MAX),kind:z.enum(PART_COLUMN_KINDS as [string,...string[]]),options:z.array(z.object({id:z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),label:z.string().trim().min(1).max(30),tone:z.number().int().min(0).max(47).optional()}).strict()).max(30).optional()}).strict()).max(PART_COLUMNS_MAX).refine(list=>new Set(list.map(item=>item.id)).size===list.length,'the same column twice').optional(),
 stageNames:z.object({none:z.string().trim().min(1).max(30).optional(),sent:z.string().trim().min(1).max(30).optional(),paid:z.string().trim().min(1).max(30).optional()}).strict().optional(),
 stageOrder:z.array(z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/)).max(33).optional(),
 // How the board is dressed (shared/boardLook.ts, 2026-12-22).
 boardLook:z.object({cover:z.enum(BOARD_COVERS_SAVED).optional(),picture:z.string().regex(BOARD_FILE_ID).optional(),focus:z.number().int().min(0).max(100).optional(),title:z.string().trim().min(1).max(BOARD_TITLE_MAX).optional(),line:z.string().trim().min(1).max(BOARD_LINE_MAX).optional(),hideMoney:z.boolean().optional(),goal:z.number().int().min(1).max(BOARD_GOAL_MAX).optional(),noPictures:z.boolean().optional(),paper:z.enum(BOARD_PAPERS).optional(),
  pins:z.array(z.object({id:z.string().regex(BOARD_PIN_ID),file:z.string().regex(BOARD_FILE_ID).optional(),text:z.string().trim().min(1).max(BOARD_NOTE_MAX).optional(),tone:z.number().int().min(0).max(BOARD_NOTE_TONES-1).optional()}).strict().refine(pin=>Boolean(pin.file||pin.text),'an empty pin')).max(BOARD_PINS_MAX).optional()}).strict().optional(),
 // What they do, and the sets of งานย่อย it repeats (shared/workBoard.ts, 2026-12-19).
 workAbout:z.string().max(200).optional(),
 workTemplates:z.array(z.object({id:z.string().regex(/^wt-[a-z0-9]{4,20}$/),name:z.string().trim().min(1).max(60),pieces:z.array(z.string().trim().min(1).max(120)).min(1).max(40)}).strict()).max(12).optional(),
 // The ready-made boards by trade they put on (shared/tradeBoards.ts, 2026-12-26).
 tradeBoards:z.array(z.string().regex(/^[a-z_]{2,32}$/)).max(40).optional(),tradeTipClosed:z.boolean().optional(),
 // นัดหมาย (shared/appointments.ts, 2026-12-12): what, which day, an optional time and LINE reminder.
 appointments:z.array(z.object({id:z.string().regex(/^apt-[a-z0-9]{4,40}$/),title:z.string().trim().min(1).max(120),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),end:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  place:z.string().max(300).nullable().optional(),note:z.string().max(2000).nullable().optional(),jobId:z.string().max(80).nullable().optional(),
  remindBefore:z.number().int().min(0).max(10080).nullable().optional(),remindAt:z.string().max(10).nullable().optional(),
  remindTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional()}).passthrough()).max(300).optional()}).passthrough();
const documentSchemas:Record<string,z.ZodType>={
 settings,statuses:z.array(z.object({id,label:text,behavior:z.enum(['done','partial','pending'])})).max(1000),job_types:z.array(z.string().max(500)).max(1000),
 notif_settings:notificationPreferences,avatar_data_url:z.union([z.literal(''),z.string().max(500000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),z.null()]),issuer_profile:profile
};
export const changeSchema=z.object({table:z.enum(entityTables),id,op:z.enum(['set','delete']),version:z.number().int().positive().nullable(),data:z.unknown().optional()});
export type Change=z.infer<typeof changeSchema>;
export function validateChanges(input:unknown):Change[] {
 assertSafeJson(input);
 const changes=z.array(changeSchema).max(10000).parse(input); const seen=new Set<string>();
 return changes.map(c=>{
  const key=`${c.table}:${c.id}`; if(seen.has(key)) throw new Error('Duplicate mutation'); seen.add(key);
  if(c.op==='delete') { if(c.version===null) throw new Error('Delete requires version'); return c; }
  const schema=c.table==='cashflow_documents'?documentSchemas[c.id]:({cashflow_jobs:job,cashflow_expenses:expense,cashflow_goals:goal,cashflow_invoices:invoice}[c.table]);
  if(!schema) throw new Error('Invalid document'); const data=schema.parse(c.data);
  if(c.table!=='cashflow_documents'&&(data as any).id!==c.id) throw new Error('ID mismatch');
  // A new job must be worth more than 0 (6b8e474). Jobs saved before that rule may be worth 0; they can still be
  // saved (marked paid, moved, edited) or every later save from the app would be refused with them.
  if(c.table==='cashflow_jobs'&&c.version===null&&!((data as any).value>=0.01)) throw new Error('A new job needs a value above 0');
  return {...c,data};
 });
}

function assertSafeJson(value:unknown,depth=0):void {
 if(depth>30)throw new Error('Nested data is too deep');
 if(typeof value==='number'&&!Number.isFinite(value))throw new Error('Invalid number');
 if(Array.isArray(value)){for(const item of value)assertSafeJson(item,depth+1);}
 else if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)) {
  if(['__proto__','prototype','constructor'].includes(key))throw new Error('Unsafe object key');
  assertSafeJson(item,depth+1);
 }
}
