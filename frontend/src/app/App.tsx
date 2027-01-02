import { trialEndsAt as trialEndsOn } from '../../../shared/trial';
import { inFirstWeek } from '../../../shared/firstWeek';
import { nameOf, setWorkbookOwner } from '../features/labs/workbookOwner';
import { CardPaymentModal, PreparingCardModal } from '../features/billing/CardPaymentModal';
import type { AssistantTransport } from '../features/assistant/assistantApi';
import { safeAssistantPath } from '../features/assistant/assistantNavigation';
import { LandingPopups } from '../features/popups/LandingPopups';
import { popupPlanOf, type PopupViewer } from '../../../shared/popupBanners';
import type { LineInboxApi } from '../features/assistant/lineInbox';
import type { ChatHandoff } from '../features/assistant/chatHandoff';
import { askBuddy } from '../features/assistant/askBuddy';
import { rememberLineContinue } from '../features/assistant/lineContinue';
import { notePage } from '../features/assistant/greeting';
import { CARD_CONSENT_VERSION, type CardOptions } from '../../../shared/cardConsent';
import { leftBehindSubscription } from '../../../shared/leftBehindSubscription';
import { formatBaht, proPricing, type ProPeriod } from '../../../shared/proPricing';
import { checkoutParts, checkoutPartsForCharge, type CheckoutPeriod, type CheckoutTier } from '../../../shared/checkoutPrice';
import { LICENCE_PERIOD, LICENCE_TIER, LICENCE_PRICES, LOCKED_CODE, salesAccess } from '../../../shared/salesSystem';
import type { SalesWindowKind } from '../features/billing/SalesWindow';
import { markSalesNotice, salesNoticeDue } from '../features/billing/salesNotice';
import { InstallStrip } from '../features/install/InstallStrip';
import { setSalesGate } from '../features/billing/salesGate';
import { useLicenceSale } from '../features/billing/promoNotice';
import { setAssistantOutfit } from '../components/mascot/assistantOutfit';
import { PLAN_LIMITS, paidTierOfPlan, spaceLabel, type PaidTier, type PlanTier } from '../../../shared/plans';
import PageHeader from '../components/ui/PageHeader';
import { uiPrimaryButton } from '../components/ui/uiStyles';
import { shrinkImageDataUrl } from '../services/images';
// The goals page's computer/iPad look; loaded here because unit tests import SplitTab and Node cannot load CSS.
import '../features/goals/goalsAmber.css';
import { AccountSwitcher } from '../components/account/AccountSwitcher';
import { NavGlyph } from '../components/ui/NavGlyph';
import { privateCache } from '../services/privateCache';
import { useIssuerName } from '../features/incomeExpense/useIssuerName';
import { validateChanges, notificationPreferences } from '../../../shared/validation';
import { safeDocumentReturnPath } from '../../../shared/documentReturnPath';
import { hasFullFeatureAccess, isPhaseOneFeatureAvailable, resolvePhaseOneTab } from '../../../shared/featureAvailability';
import React, { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, lazy, Suspense, startTransition } from 'react';
import { releasePush } from '../services/push';
import { markSetup } from '../features/setup/setupFlags';
import { createPortal } from 'react-dom';
import { Job, Goal, AppSettings, StatusOption, CustomDialogState, NotifSettings, Expense, GoalTransaction, type Invoice } from '../../../shared/types';
import { defaultSettings, defaultJobs, defaultGoals, buildSampleData } from '../sampleData';
import { getMonthKey, DEFAULT_JOB_TYPES, dateLocale, formatCurrency, isReminderDue, toLocalDateKey } from '../utils';
import DashboardTab from '../features/dashboard/DashboardTab';
import JobsTab from '../features/jobs/JobsTab';
import CalendarTab from '../features/calendar/CalendarTab';
import IncomeExpenseTab from '../features/incomeExpense/IncomeExpenseTab';

const loadFeedbackPage = () => import('../features/feedback/FeedbackPage');
const FeedbackPage = lazy(loadFeedbackPage);
// Once fetched (the phone's หน้าแรก fetches it while idle), the chat renders straight away: React.lazy would still hold the
// new page back ~300ms on its first show, which read as a blank flash on the way into the chat (owner, 2026-12-06).
let LoadedAssistantChat: React.ComponentType<React.ComponentProps<typeof import('../features/assistant/AssistantChat').default>> | null = null;
const loadAssistantChat = () => import('../features/assistant/AssistantChat').then(module => { LoadedAssistantChat = module.default; return module; });
const LazyAssistantChat = lazy(loadAssistantChat);
const AssistantChat = (props: React.ComponentProps<typeof LazyAssistantChat>) => {
  // Chosen once per mount: switching component type mid-life would remount the chat and lose what is on screen.
  const [Chat] = React.useState(() => LoadedAssistantChat ?? LazyAssistantChat);
  return <Chat {...props} />;
};
// เลขากระรอกติดตัว: the squirrel at the corner of every page for Pro accounts (owner, 2026-10-23).
const AssistantBuddy = lazy(() => import('../features/assistant/AssistantBuddy'));
// Keeps a substitute receipt in the vault for every expense with no receipt of its own (owner, 2026-12-06).
const SubstituteReceiptKeeper = lazy(() => import('../features/incomeExpense/SubstituteReceipt').then(module => ({ default: module.SubstituteReceiptKeeper })));
const FlexDisplay = lazy(() => import('../features/flex/FlexDisplay'));
// The squirrel's arrival: only right after a payment for Pro is confirmed (owner, 2026-10-23: "ขึ้นเฉพาะตอนที่เพิ่งเติมโปรเสร็จ").
const AssistantBirth = lazy(() => import('../features/assistant/AssistantBirth'));
const MemberArrival = lazy(() => import('../features/assistant/MemberArrival'));
const ProGuide = lazy(() => import('../features/assistant/ProGuide'));
const LineKvBanner = lazy(() => import('../features/notifications/LineKvBanner'));
const BroadcastPrompt = lazy(() => import('../features/broadcast/BroadcastPrompt'));
const PopupBanners = lazy(() => import('../features/popups/PopupBanners'));
const SalesWindow = lazy(() => import('../features/billing/SalesWindow'));
const NewYearCard = lazy(() => import('../features/popups/NewYearCard'));
import { newYearCardDue } from '../features/popups/newYear';
const SetupWheel = lazy(() => import('../features/setup/SetupWheel'));
const WelcomeOnboarding = lazy(() => import('../features/onboarding/WelcomeOnboarding'));
import type { OnboardingResult } from '../features/onboarding/WelcomeOnboarding';
import { jobTypesForOccupations, onboardingRecord, personaForWorkType, shouldShowOnboarding, type OnboardingStatus } from '../../../shared/onboarding';
const loadDashboardTab = () => import('../features/dashboard/DashboardTab');
const loadAdminDashboardTab = () => import('../features/groups/AdminDashboard');
const loadJobsTab = () => import('../features/jobs/JobsTab');
const loadSplitTab = () => import('../features/goals/SplitTab');
const loadTaxTab = () => import('../features/tax/TaxTab');
const loadSettingsTab = () => import('../features/settings/SettingsTab').then(module => ({ default: module.SettingsTab }));
const loadInvoiceTab = () => import('../features/invoices/InvoiceTab').then(module => ({ default: module.InvoiceTab }));
const loadPlansTab = () => import('../features/billing/PlansTab').then(module => ({ default: module.PlansTab }));
const loadGroupsTab = () => import('../features/groups/GroupsTab');
const loadReceivablesTab = () => import('../features/receivables/ReceivablesTab');
const loadVaultPage = () => import('../features/vault/VaultPage');
const loadWht50Page = () => import('../features/vault/Wht50Page');
const loadIncomeExpenseTab = () => import('../features/incomeExpense/IncomeExpenseTab');
const loadReportOverviewTab = () => import('../features/report/ReportTab');
const loadCalendarTab = () => import('../features/calendar/CalendarTab');
const ReceivablesTab = lazy(loadReceivablesTab);
const VaultPage = lazy(loadVaultPage);
const Wht50Page = lazy(loadWht50Page);
const LineDocumentsPage = lazy(() => import('../features/vault/LineDocumentsPage'));
const ReportOverviewTab = lazy(loadReportOverviewTab);
const AdminDashboardTab = lazy(loadAdminDashboardTab);
const SplitTab = lazy(loadSplitTab);
import CustomDialog from '../components/ui/CustomDialog';
import { AppShellSkeleton, ContentLoadingSkeleton } from '../components/ui/AppLoadingSkeleton';
import { FullPageLoader } from '../components/ui/FullPageLoader';
import { useDelayedLoader } from '../hooks/useDelayedLoader';
import Login from '../features/auth/Login';
import LandingPage from '../features/marketing/LandingPage';
import { MobileBottomNav, MobileHeader, MobileMenuPage, type MobileTool, type MobileToolGroup } from '../features/mobile/MobileChrome';
import { ADVANCED_MOBILE_TOOLS, MOBILE_MENU_SECTIONS, type MobileMenuSectionId } from '../features/mobile/mobileNavigation';
import type { StartBanner, StartTile } from '../features/mobile/MobileStart';
import type { StartGlyph } from '../features/mobile/glyphs';
import { AskBox } from '../features/mobile/MobileAskBox';
import { VAULT_FREE_FILES } from '../../../shared/vault';
import { useFeedbackWaiting } from '../features/feedback/useFeedbackWaiting';
import { applyFields, carriesBatch, recentImports, undoUpdate } from '../features/import/importBatches';
import type { ImportCommit, ImportResult, SaveOutcome } from '../features/import/importShared';
import { asWorkStands, jobsAsWorkStands } from '../../../shared/jobStage';
import { EXPENSE_SHEET_FIELDS, JOB_SHEET_FIELDS, writtenSig, type SheetExpenseChanges, type SheetSyncChanges } from '../features/labs/sheetSync';
import { sheetReadyFor, useSheetEngine } from '../features/labs/SheetSource';
import { deletedRowOf, type DeletedRecordRow } from '../../../shared/sheetRow';
import { recurringExpensesDue } from '../../../shared/recurringExpenses';
import { IMPORT_FILE_EVENT } from '../features/assistant/importFileEvent';
import { importActionsChanged, registerImportActions, type ImportActions } from '../features/import/importActions';
import type { SettingsView } from '../features/settings/SettingsTab';
import { KsIcon, type KsIconName } from '../features/mobile/icons';
import { useMobileLayout } from '../features/mobile/useMobileLayout';
import { hideSplash } from './splash';
import { isUpdateReady, reloadForUpdate, setUpdateGuard } from './appUpdate';
import { MobilePageHero } from '../features/mobile/MobilePageHero';
import { requestNewDocument } from '../features/invoices/documentEvents';
import { LineLogo } from '../components/ui/LineLogo';
const TaxTab = lazy(loadTaxTab);
const SettingsTab = lazy(loadSettingsTab);
const InvoiceTab = lazy(loadInvoiceTab);
const PlansTab = lazy(loadPlansTab);
const GroupsTab = lazy(loadGroupsTab);
import FinanceWorkspacePicker from '../features/groups/FinanceWorkspacePicker';
import { VaultProvider } from '../features/vault/VaultProvider';
import { EXPENSE_DELETED_EVENT, FIXED_COST_REMOVED_EVENT, JOB_DELETED_EVENT } from '../features/vault/vaultStatus';
import { financeKey, setFinanceWorkspace, assertFinanceWorkspace } from '../services/financeWorkspace';
import { groupApi } from '../services/groups';
import { usageAnalyticsApi } from '../services/usageAnalytics';
import { authClient } from '../services/auth';
import { apiFetch, apiJson, getCurrentAccount } from '../services/api';
import type { MemberInfo } from '../features/assistant/MemberArrival';
import { googleApi } from '../services/google';
import { readCloud, refreshCloud, saveCloud, saveAppCloud, clearCloud, exportCloud, flushCloud, savedRecord, type CloudState } from '../services/cloud';
import { useLanguage } from '../i18n/LanguageContext';
// Aliased: this file already has its own local `currentMonthKey` (a memoized string further
// down, computed from local machine time) -- importing the same name here would silently shadow
// it, and calling the shadowed string as a function is exactly the "Je is not a function" bug
// that made the LINE-notify balance figure fail (found via a decoded production sourcemap).
import { nowInBangkok } from '../../../shared/monthlySummary';
import { effectiveThemePreference, readThemePreference, scheduleIsDark, schedulePeriod, type ThemePreference } from '../../../shared/themeSchedule';
import { TermsGate } from './TermsGate';
import { useConsents } from '../services/consent';
import { asksTerms } from '../../../shared/consents';
import { usageStatsAllowed, readCookieConsent, COOKIE_CHOICE_EVENT } from '../services/cookieConsent';
import { trackAdEvent, trackNewAccount } from '../services/metaPixel';
import { reportSignupSource } from '../services/signupSource';
import { SIGNED_IN_HINT } from './landingFirst';
import { buildBriefing } from '../../../shared/briefing';
import { currentCash } from '../../../shared/cashBalance';
import { Mascot } from '../components/mascot/Mascot';
import { MascotToast } from '../components/mascot/MascotToast';
import { normalizeProfileSetupSettings } from '../features/onboarding/profileSetupState';
import { PremiumUpsell } from '../features/billing/PremiumUpsell';
import { DirectQrModal, type DirectQrPayment } from '../features/billing/DirectQrModal';
import { EmbeddedPaymentModal, type EmbeddedPayment } from '../features/billing/EmbeddedPaymentModal';
const ProPromoModal = lazy(() => import('../features/billing/ProPromoModal').then(module => ({ default: module.ProPromoModal })));
const ImportChat = lazy(() => import('../features/import/ImportChat').then(module => ({ default: module.ImportChat })));
// Development only: the study of the landing reference's motion. Left out of production builds.
const MotionStudy = import.meta.env.DEV ? lazy(() => import('../features/marketing/landing/study/MotionStudy')) : null;
// The founder's story (owner, 2026-10-31): a public page, signed in or not.
const FounderStory = lazy(() => import('../features/marketing/v5/FounderStory'));
const QuoteApprovalPage = lazy(() => import('../features/invoices/QuoteApprovalPage'));
const Guides = lazy(() => import('../features/marketing/v5/Guides'));
// Signing up inside LINE with the website's welcome screens (owner, 2026-11-13); opened by the LINE page, signed out.
const LineStartPage = lazy(() => import('../features/onboarding/LineStartPage'));
// เชื่อมชีตจาก LINE: the page the one-use link opens in the phone's own browser (2026-11-13).
const ConnectSheetsPage = lazy(() => import('../features/labs/ConnectSheetsPage'));
/** The phone layout's height: what is really visible (app/visibleHeight.ts), 100dvh until it is measured. */
const PHONE_HEIGHT: React.CSSProperties = { height: 'var(--ksm-vh, 100dvh)' };
import { reorderGroups, tidyStages, workStagesOf, type WorkStage } from '../../../shared/workStages';
import type { TradePatch } from '../../../shared/tradeBoards';
import { boardLookOf, editLook, type BoardLook } from '../../../shared/boardLook';
import { keepPhotos } from '../../../shared/jobPicture';
import { tidyColumns, tidyPartColumns, type JobColumn } from '../../../shared/jobColumns';
import type { ColumnNotice } from '../features/calendar/JobColumns';
import type { WorkView } from '../features/calendar/WorkViews';
import { appointmentsOf, tidyAppointments, type Appointment } from '../../../shared/appointments';
import { fireMascot } from '../mascotBus';
import { leafBus } from '../leafBus';
import { DashboardPeriodPicker } from '../features/dashboard/DashboardPeriodPicker';
import { BrandLockup } from '../components/brand/BrandLogo';
import { MoneyEye } from '../components/ui/MoneyEye';
import { setMoneyInApp } from '../moneyPrivacy';
import { ChristmasShell, ChristmasSidebar } from '../features/season/Christmas';
import type { GroupSummary, PublicProfile, SystemRole } from '../../../shared/groups';
import { applyGoalTransaction, applyGoalTransfer, hasLinkedGoalTransactions, undoGoalTransaction } from '../../../shared/goalLedger';

import { 
  Home, 
  LayoutDashboard,
  Settings,
  Briefcase, 
  PiggyBank,
  ShoppingBag,
  Sparkles,
  MoreHorizontal,
  Sun,
  Moon,
  LogOut,
  ArrowLeftRight,
  User,
  Users,
  TrendingUp,
  Menu,
  X,
  Cloud,
  Calculator,
  Database,
  Terminal,
  Check,
  Copy,
  ShieldAlert,
  Leaf,
  FileText,
  FolderOpen,
  FileCheck2,
  Smartphone,
  ChevronDown,
  ChevronRight,
  CalendarDays,
  Bell,
  Plus,
  Clock,
  Receipt,
  MessageSquare,
  MessageSquareWarning,
  Presentation,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { tr, T } from '../i18n/tr';
type TabKey = 'dashboard' | 'adminDashboard' | 'jobs' | 'tax' | 'split' | 'report' | 'settings' | 'invoice' | 'insight' | 'plans' | 'groups' | 'calendar' | 'receivables' | 'incomeExpense' | 'vault' | 'wht50' | 'feedback' | 'assistant';

type BillingStatus = 'free' | 'incomplete' | 'incomplete_expired' | 'active' | 'trialing' | 'past_due' | 'canceled' | 'unpaid' | 'paused';
type StripeSubscriptionStatus = Exclude<BillingStatus, 'free'>;
type BillingSubscription = {
  status: BillingStatus;
  plan: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  stripeStatus: StripeSubscriptionStatus | null;
  hasSubscription: boolean;
  customCardSubscription?: boolean;
  introEligible: boolean;
  managed: boolean;
  introPaidCycles: number;
};

const CHECKOUT_PENDING_OWNER_KEY = 'cashflow_checkout_pending_owner';

function checkoutPendingOwner(): string | null {
  try { return sessionStorage.getItem(CHECKOUT_PENDING_OWNER_KEY); }
  catch { return null; }
}

// What is being waited for: ซื้อขาด is confirmed by the account's licence, a plan by its subscription.
const CHECKOUT_PENDING_WEB_KEY = 'krarok.checkoutPendingWeb';
const waitingForLicence = (): boolean => { try { return sessionStorage.getItem(CHECKOUT_PENDING_WEB_KEY) === '1'; } catch { return false; } };
function markCheckoutPending(userId: string, tier?: CheckoutTier): void {
  try {
    sessionStorage.setItem(CHECKOUT_PENDING_OWNER_KEY, userId);
    if (tier) sessionStorage.setItem(CHECKOUT_PENDING_WEB_KEY, tier === LICENCE_TIER ? '1' : '0');
  }
  catch { /* The live effect still polls; only reload recovery is unavailable. */ }
}

function clearCheckoutPending(userId?: string): void {
  try {
    if (!userId || sessionStorage.getItem(CHECKOUT_PENDING_OWNER_KEY) === userId) {
      sessionStorage.removeItem(CHECKOUT_PENDING_OWNER_KEY);
      sessionStorage.removeItem(CHECKOUT_PENDING_WEB_KEY);
    }
  } catch { /* Storage can be unavailable in a restricted browser context. */ }
}

function billingSubscription(data: any, introEligibleWhenMissing: boolean): BillingSubscription {
  return {
    status: data?.status || 'free',
    plan: data?.plan || null,
    currentPeriodEnd: data?.current_period_end || null,
    cancelAtPeriodEnd: data?.cancel_at_period_end === true,
    stripeStatus: data?.stripe_status || null,
    hasSubscription: data?.has_subscription === true,
    customCardSubscription: data?.custom_card_subscription === true,
    introEligible: data ? data.intro_eligible === true : introEligibleWhenMissing,
    managed: data?.managed === true,
    introPaidCycles: Number.isInteger(data?.intro_paid_cycles) ? data.intro_paid_cycles : 0,
  };
}

function isConfirmedCheckoutSubscription(subscription: BillingSubscription, now = Date.now()): boolean {
  return ['active', 'trialing'].includes(subscription.status)
    && !['admin_revoked', 'admin_removed'].includes(subscription.plan || '')
    && !!subscription.currentPeriodEnd
    && new Date(subscription.currentPeriodEnd).getTime() > now;
}

const TAB_KEYS: TabKey[] = ['dashboard', 'adminDashboard', 'jobs', 'tax', 'split', 'report', 'settings', 'invoice', 'insight', 'plans', 'groups', 'calendar', 'receivables', 'incomeExpense', 'vault', 'wht50', 'feedback', 'assistant'];
// line-start: signing up in LINE (LineStartPage), never a workspace name.
const ROOT_RESERVED_SLUGS = new Set(['login', 'app', 'privacy', 'terms', 'api', 'line-documents', 'line-start', 'connect-sheets']);
// The ลูกค้า page was removed; its per-client numbers live in รายงาน › ลูกค้า (the insight alias).
const RETIRED_TAB_ALIASES: Record<string, TabKey> = { timeline: 'calendar', summary: 'incomeExpense', clients: 'insight' };
/** The account's light / dark choice kept on the device, and the stretch of the clock last applied (themeSchedule). */
const THEME_PREF_KEY = 'cashflow_theme_pref';
const THEME_PERIOD_KEY = 'cashflow_theme_auto_period';

function isTabKey(value: string | undefined): value is TabKey {
  return !!value && TAB_KEYS.includes(value as TabKey);
}

function workspaceSlug(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

function parseWorkspaceRoute(pathname: string): { tab: TabKey; workspaceSlug: string | null } {
  let segments: string[];
  try { segments = pathname.split('/').filter(Boolean).map(segment => decodeURIComponent(segment)); }
  catch { segments = []; }
  if (segments[0] && RETIRED_TAB_ALIASES[segments[0]]) {
    return { tab: RETIRED_TAB_ALIASES[segments[0]], workspaceSlug: segments[1] ? workspaceSlug(segments[1]) || null : null };
  }
  if (segments.length >= 2 && isTabKey(segments[0])) {
    return { tab: segments[0], workspaceSlug: workspaceSlug(segments[1]) || null };
  }
  if (segments.length === 1 && isTabKey(segments[0])) return { tab: segments[0], workspaceSlug: null };
  if (segments.length === 1) {
    const slug = workspaceSlug(segments[0]);
    if (ROOT_RESERVED_SLUGS.has(slug)) return { tab: 'dashboard', workspaceSlug: null };
    return { tab: 'dashboard', workspaceSlug: slug || null };
  }
  return { tab: 'dashboard', workspaceSlug: null };
}

function workspaceRoutePath(tab: TabKey, slug: string): string {
  return `/${tab}/${encodeURIComponent(slug)}`;
}

// Set while a real (non-guest) session is open, so the next page load can show the app's skeleton
// before the session check finishes. Holds no account data; index.html reads it too.
function hadSessionBefore(): boolean {
  try { return localStorage.getItem(SIGNED_IN_HINT) === '1'; } catch { return false; }
}

function personalWorkspaceSlug(profile: Pick<PublicProfile, 'displayName' | 'publicId' | 'userId'>): string {
  return workspaceSlug(profile.displayName) || workspaceSlug(profile.publicId) || 'account';
}

function groupWorkspaceSlug(group: GroupSummary, groups: GroupSummary[], personalSlug: string): string {
  const slug = workspaceSlug(group.name) || 'group';
  const duplicateName = groups.filter(candidate => workspaceSlug(candidate.name) === slug).length > 1;
  return slug === personalSlug || duplicateName
    ? `${slug}-${group.id.replace(/-/g, '').slice(0, 8).toLowerCase()}`
    : slug;
}

// Fetch a feature's code before navigation when the user shows intent to open it. Dynamic
// imports are cached by the browser, so React.lazy reuses the same download on selection.
const FEATURE_LOADERS: Partial<Record<TabKey, () => Promise<unknown>>> = {
  adminDashboard: loadAdminDashboardTab,
  jobs: loadJobsTab,
  groups: loadGroupsTab,
  split: loadSplitTab,
  report: loadReportOverviewTab,
  tax: loadTaxTab,
  invoice: loadInvoiceTab,
  plans: loadPlansTab,
  settings: loadSettingsTab,
  receivables: loadReceivablesTab,
  vault: loadVaultPage,
  wht50: loadWht50Page,
  calendar: loadCalendarTab,
  incomeExpense: loadIncomeExpenseTab,
  feedback: loadFeedbackPage,
  assistant: loadAssistantChat,
};
const prefetchFeature = (tab: TabKey) => { void FEATURE_LOADERS[tab]?.().catch(() => {}); };

// Core items stay visible at all times; "more" items are grouped under a
// collapsible section so first-time users see a simpler menu by default.
// This is the freelance-persona grouping -- also the fallback when no persona is set
// (existing accounts, or the setup wizard's persona step was skipped).
// label is a translation key (resolved via t() at render time), not display text -- this array
// is a module-level constant built once at load, before any component (and its language context)
// exists, so it can't call t() itself.
const NAV_ITEMS: { key: TabKey; labelKey: string; icon: React.ComponentType<{ className?: string }>; group: 'core' | 'more' | 'bottom' | 'sub'; parent?: TabKey }[] = [
  { key: 'dashboard', labelKey: 'nav.dashboard', icon: Home, group: 'core' },
  { key: 'adminDashboard', labelKey: 'nav.adminDashboard', icon: LayoutDashboard, group: 'core' },
  { key: 'jobs', labelKey: 'nav.jobs', icon: Briefcase, group: 'core' },
  // The calendar, the board and the timeline of งาน (owner, 2026-12-19: "เอามารวมกับงานนั่นแหละ"): a page of its own to links and to
  // what an account may open, but not a line of the sidebar (renderNavGroup); the switch on งาน opens it.
  { key: 'calendar', labelKey: 'nav.calendar', icon: CalendarDays, group: 'core' },
  // Money still owed belongs to the jobs, so it opens as a sub-item under งาน.
  { key: 'receivables', labelKey: 'nav.receivables', icon: Clock, group: 'sub', parent: 'jobs' },
  // Recording an expense is a primary action, so รายจ่าย is always in the main row.
  { key: 'incomeExpense', labelKey: 'nav.incomeExpense', icon: Receipt, group: 'core' },
  { key: 'split', labelKey: 'nav.split', icon: PiggyBank, group: 'more' },
  { key: 'report', labelKey: 'nav.report', icon: TrendingUp, group: 'more' },
  { key: 'tax', labelKey: 'nav.tax', icon: Calculator, group: 'more' },
  { key: 'invoice', labelKey: 'nav.invoice', icon: FileText, group: 'more' },
  // Kept files (50 ทวิ, contracts / POs) open as a sub-item under เอกสาร.
  { key: 'vault', labelKey: 'nav.vault', icon: FolderOpen, group: 'sub', parent: 'invoice' },
  { key: 'wht50', labelKey: 'nav.wht50', icon: FileCheck2, group: 'sub', parent: 'invoice' },
  { key: 'groups', labelKey: 'nav.groups', icon: Users, group: 'more' },
  // เลขากระรอก, the chat assistant (owner, 2026-10-23): a Pro screen preview, open to every member since pkg41.
  { key: 'assistant', labelKey: 'nav.assistant', icon: Sparkles, group: 'core' },
  // แจ้งปัญหา (was บอกเรา; owner, 2026-10-28: people took it for เลขากระรอก): a report icon, not a chat bubble.
  { key: 'feedback', labelKey: 'nav.feedback', icon: MessageSquareWarning, group: 'core' },
  { key: 'plans', labelKey: 'nav.plans', icon: ShoppingBag, group: 'bottom' },
  { key: 'settings', labelKey: 'nav.settings', icon: Settings, group: 'bottom' },
];

// Every feature stays reachable regardless of persona -- these lists only decide which
// tabs default to the always-visible "core" row vs the collapsible "more" section.
// dashboard/jobs/settings/plans aren't listed because they're always core/bottom
// (handled separately below) for every persona.
const PERSONA_CORE_KEYS: Record<'school' | 'university' | 'employee', TabKey[]> = {
  school: ['split'],
  university: ['split', 'incomeExpense'],
  employee: ['split', 'incomeExpense'],
};

const cleanStatuses = (arr: any[]): StatusOption[] => {
  if (!Array.isArray(arr)) return [
    { id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' },
    { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' },
    { id: 'installment', label: 'แบ่งชำระเป็นงวด', behavior: 'partial' },
    { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' },
  ];

  let cleaned = arr.map(s => {
    let label = (s.label || '').trim();
    const compacted = label.replace(/\s+/g, '');
    if (
      compacted === 'ยังไม่จ่ายเลย' || 
      compacted === 'ยังไม่จ่ายเงินเลย' || 
      compacted === 'ยังไม่จ่ายเงิน' || 
      compacted === 'ยังไม่ไม่จ่าย' ||
      compacted === 'ยังไม่จ่าย'
    ) {
      label = 'ยังไม่จ่าย';
    }
    return {
      id: s.id,
      label: label,
      behavior: s.behavior || 'pending'
    };
  });

  const seenLabels = new Set<string>();
  const seenIds = new Set<string>();
  cleaned = cleaned.filter(s => {
    if (!s.id || !s.label) return false;
    const key = s.label.toLowerCase().trim().replace(/\s+/g, '');
    if (seenIds.has(s.id) || seenLabels.has(key)) {
      return false;
    }
    seenIds.add(s.id);
    seenLabels.add(key);
    return true;
  });
  if (!cleaned.some((status) => status.id === 'installment')) {
    cleaned.splice(Math.min(2, cleaned.length), 0, { id: 'installment', label: 'แบ่งชำระเป็นงวด', behavior: 'partial' });
  }
  return cleaned;
};

const cleanJobType = (t: any): string => {
  return String(t || '')
    .replace(/[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]|📢|🎬|📦|💡|💼/g, "")
    .trim();
};

const cleanJobTypes = (arr: any[]): string[] => {
  if (!Array.isArray(arr)) return DEFAULT_JOB_TYPES;

  return Array.from(new Set(arr.map(cleanJobType))).filter(Boolean);
};

const cleanJobs = (arr: any[]): Job[] => {
  if (!Array.isArray(arr)) return [];
  return arr.map(j => ({
    ...j,
    type: cleanJobType(j.type) || 'ยังไม่ระบุ'
  }));
};

// A delete needs to survive not just this session's in-memory deletedJobIdsRef/deletedExpenseIdsRef
// guard (which only protects saveCloudData's own merge step) but also a *reload*: loadCloudData
// blindly trusts whatever the server currently has, and every edit -- including a delete -- has to
// round-trip a SELECT, then an UPSERT of the *entire* jobs/expenses array, then an RPC call before
// it actually lands, since this app stores them as one JSON blob per user rather than real rows.
// That's easily a few hundred ms, plenty of time to hit reload right after confirming a delete and
// have it pull the "deleted" record right back in from the still-stale server copy (a real report:
// deleting 6 WIP jobs then reloading brought all 6 back). A short-lived list of just-deleted ids in
// localStorage survives a full page reload (unlike a React ref), so both loadCloudData and this
// device's own next save-merge can filter the stale record out regardless of how fast the reload was.
const RECENTLY_DELETED_TTL_MS = 10 * 60 * 1000; // far more than any realistic reload delay
/** How often an open app fetches the records again, for changes made on another device (and at once when it comes back). */
const LIVE_REFRESH_MS = 12_000;
/** Always for people; an automated browser (the test suite, whose servers do not change by themselves) only when asked. */
const liveRefreshOn = () => {
  try { return !navigator.webdriver || localStorage.getItem('krarok.liveRefresh') === 'on'; } catch { return !navigator.webdriver; }
};

// Returns the raw {id, ts} entries, ts preserved from when each was actually deleted -- callers
// that only need membership should use readRecentlyDeletedIds below instead of re-deriving this.
const readRecentlyDeletedEntries = (storageKey: string): { id: string; ts: number }[] => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const fresh = parsed.filter((entry) => entry && typeof entry.id === 'string' && typeof entry.ts === 'number' && now - entry.ts < RECENTLY_DELETED_TTL_MS);
    // Piggyback the read with cleanup so this doesn't grow forever on an account that deletes often.
    if (fresh.length !== parsed.length) {
      localStorage.setItem(storageKey, JSON.stringify(fresh));
    }
    return fresh;
  } catch {
    return [];
  }
};

const readRecentlyDeletedIds = (storageKey: string): Set<string> => {
  return new Set(readRecentlyDeletedEntries(storageKey).map((entry) => entry.id));
};

const markRecentlyDeleted = (storageKey: string, id: string) => {
  try {
    const entries = readRecentlyDeletedEntries(storageKey);
    entries.push({ id, ts: Date.now() });
    localStorage.setItem(storageKey, JSON.stringify(entries.slice(-200)));
  } catch {
    // localStorage can throw (private mode, quota) -- the in-memory ref guard still covers this
    // session, it's only the cross-reload protection that's lost.
  }
};

// Phones: tool pages that draw their own terracotta header (it holds their summary box), and the
// names the header shows where the sidebar's label is not the one the phone menu uses.
const PHONE_OWN_HEADER: string[] = ['incomeExpense', 'receivables', 'split', 'wht50', 'settings', 'adminDashboard', 'invoice', 'vault'];
const PHONE_PAGE_TITLES: Partial<Record<string, string>> = { plans: T("แพ็กเกจ Pro"), receivables: T("เงินรอรับ") };

// ทำต่อในแอป from LINE keeps its conversation id on this tab before the address changes (assistant/lineContinue.ts).
if (typeof window !== 'undefined') rememberLineContinue();

const PENDING_RECEIPT_KEY = 'krarok:openReceipt';
const pendingReceipt = {
  read(): string | null {
    try {
      const saved = JSON.parse(sessionStorage.getItem(PENDING_RECEIPT_KEY) || 'null') as { id?: unknown; at?: unknown } | null;
      return saved && typeof saved.id === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(saved.id) && Date.now() - Number(saved.at) < 120_000 ? saved.id : null;
    } catch { return null; }
  },
  write(id: string | null) {
    try { if (id) sessionStorage.setItem(PENDING_RECEIPT_KEY, JSON.stringify({ id, at: Date.now() })); else sessionStorage.removeItem(PENDING_RECEIPT_KEY); } catch { /* this load only */ }
  },
};

/* The app is one fixed screen (phones: owner, 2026-12-07 "ด้านล่าง ... ไม่ควรดึงแบบนี้ได้"; iPads: 2026-12-25 "เห็นป่ะว่ามัน
   ยืดได้ ปรับหน้าให้มันพอดี"): the page itself never rubber-bands and shows what sits behind it; only the content area
   inside scrolls. A keyboard that closes leaves iOS scrolled, so the page is put back at the top. */
function DocumentLock({ phone }: { phone: boolean }) {
  React.useEffect(() => {
    const root = document.documentElement;
    const locked = phone ? 'ksm-app-locked' : 'app-fixed';
    root.classList.add(locked);
    let timer = 0;
    // Only after the keyboard has gone (no field keeps the focus), so iOS can still lift a field above the keyboard.
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const field = document.activeElement?.closest('input, textarea, select, [contenteditable="true"]');
        if (!field && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
      }, 120);
    };
    document.addEventListener('focusout', reset);
    return () => {
      root.classList.remove(locked);
      window.clearTimeout(timer);
      document.removeEventListener('focusout', reset);
    };
  }, [phone]);
  return null;
}

export default function App() {
  const { t, language, toggleLanguage } = useLanguage();
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const navigatePath = (path: string, replace = false, preserveSearch = false) => {
    const search = preserveSearch ? window.location.search : '';
    const nextUrl = `${path}${search}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (currentUrl !== nextUrl) window.history[replace ? 'replaceState' : 'pushState']({}, '', nextUrl);
    setPathname(path);
  };
  useEffect(() => {
    const syncPath = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', syncPath);
    window.addEventListener('cash-squirrel:navigate', syncPath);
    return () => {
      window.removeEventListener('popstate', syncPath);
      window.removeEventListener('cash-squirrel:navigate', syncPath);
    };
  }, []);

  const [session, setSession] = useState<any>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [routeContext, setRouteContext] = useState<{
    userId: string;
    profile: PublicProfile;
    groups: GroupSummary[];
    groupsLoaded: boolean;
    systemRole: SystemRole | null;
  } | null>(null);
  // The admin page: the owner (ผู้ดูแล) sees all of it, a team admin everything but money (owner, 2026-11-04). The server
  // decides the level; every section it serves checks again.
  const adminPageLevel: 'owner' | 'admin' | null = !session?.isGuest
    && routeContext?.userId === session?.user?.id
    && routeContext?.systemRole === 'admin'
    ? (session?.user?.adminLevel ?? (session?.user?.canViewAdminAnalytics === true ? 'owner' : null))
    : null;
  const adminPageOpen = adminPageLevel !== null;
  // Unreleased features are the owner's alone; a team admin has the admin page and nothing more (owner, 2026-11-04).
  const fullFeatureAccess = hasFullFeatureAccess({
    isGuest: session?.isGuest,
    userId: session?.user?.id,
    roleUserId: routeContext?.userId,
    systemRole: routeContext?.systemRole,
    isOwner: adminPageLevel === 'owner',
  });
  // Features released to everyone are read from the launch policy one by one; fullFeatureAccess still
  // covers what is not released yet (goals, reports, tax, vault, 50 ทวิ, teams).
  const receivablesAccess = isPhaseOneFeatureAvailable('receivables', fullFeatureAccess);
  const quotationAccess = isPhaseOneFeatureAvailable('quotation', fullFeatureAccess);
  const notificationsAccess = isPhaseOneFeatureAvailable('notifications', fullFeatureAccess);

  // Resolve deep links before the first render so Suspense and cloud-loading
  // placeholders match the requested page instead of flashing the dashboard.
  const [requestedActiveTab, setActiveTab] = useState<TabKey>(() => parseWorkspaceRoute(window.location.pathname).tab);
  // Render the safe tab immediately; async role lookup can never flash a hidden page.
  const activeTab: TabKey = resolvePhaseOneTab(requestedActiveTab, fullFeatureAccess, adminPageOpen);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // Phones: the overview tab shows หน้าแรก (banners, menu grid) or, from the bar's การเงิน, the month's figures.
  const [phoneFinance, setPhoneFinance] = useState(false);
  // A dressed board's picture is the top of its page (CalendarTab): the phone's bar lies on it.
  const [boardCrowned, setBoardCrowned] = useState(false);
  /** Which of the four views of งาน is open: the phone's bar lights งาน for the board and the timeline, ปฏิทิน for the calendar alone. */
  const [shownWorkView, setShownWorkView] = useState<WorkView>('calendar');
  // From the LINE menu's ออกเอกสาร tile (?hint=new, shared/lineDestination.ts): a light blinks on the phone's ออกเอกสาร
  // button until it is pressed, or for 20 seconds.
  const [newDocumentHint, setNewDocumentHint] = useState(() => { try { return new URLSearchParams(window.location.search).get('hint') === 'new'; } catch { return false; } });
  useEffect(() => {
    if (!newDocumentHint) return;
    const timer = window.setTimeout(() => setNewDocumentHint(false), 20_000);
    return () => window.clearTimeout(timer);
  }, [newDocumentHint]);
  const [assistantFollowing, setAssistantFollowing] = useState(false);
  // The full chat's conversation, carried to the floating window when the chat opens another page (computers, iPads).
  const [buddyCarry, setBuddyCarry] = useState<ChatHandoff | null>(null);
  const [assistantDocumentEntry, setAssistantDocumentEntry] = useState(0);
  // The floating chat's conversation on its way to the full chat page (its expand button, owner 2026-10-27).
  const [chatHandoff, setChatHandoff] = useState<ChatHandoff | null>(null);
  // The settings page a phone-menu entry asked for; `n` remounts the page when asked again.
  const [settingsEntry, setSettingsEntry] = useState<{ view: SettingsView; n: number; sheet?: 'display' }>({ view: 'home', n: 0 });
  // หน้าแรก's spending card opens รายงาน on หมวดหมู่ (owner's pick, 2026-12-22); any other way in opens it as before.
  const [reportEntry, setReportEntry] = useState<'categories' | undefined>(undefined);
  // Once the settings page is left, the next visit opens on its overview again. Only on leaving: the
  // tab switch runs in a transition, so the page asked for is not yet the active one when the entry is set.
  const lastTabRef = React.useRef(activeTab);
  useEffect(() => {
    if (lastTabRef.current === 'settings' && activeTab !== 'settings') setSettingsEntry(entry => (entry.view === 'home' && !entry.sheet ? entry : { ...entry, view: 'home', sheet: undefined }));
    if (activeTab !== 'report') setReportEntry(undefined);
    lastTabRef.current = activeTab;
  }, [activeTab]);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  // Switching between accounts signed in on this browser (owner, 2026-10-21). Adding one shows the
  // sign-in page while the current account stays signed in; the page reloads once the new one is in.
  const [accountSwitcherOpen, setAccountSwitcherOpen] = useState(false);
  // โหมดโชว์ผลงาน (pkg78): full screen over the app; admins on computers and iPads until the owner opens it.
  const [flexOpen, setFlexOpen] = useState(false);
  const [addingAccount, setAddingAccount] = useState<{ email?: string; from: string } | null>(null);
  // The account corner lives in the desktop sidebar and in the floating top bar on smaller screens;
  // only one is rendered so there is a single profile menu and workspace picker on the page.
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  // Phones only get the mobile design; tablets and computers keep the layout they always had.
  const isPhone = useMobileLayout();
  // The fullscreen Credit Radar (2026-10-30) is gone (owner, 2026-11-20: "เอาหน้านี้ออกมันดูติดเล่นไป"): every device now gets
  // the plain overdue alert below, which leads to เงินรอรับ. Its files stay in features/receivables/radar until deleted.
  const openPhoneMenu = React.useCallback(() => setIsMobileMenuOpen(true), []);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  // เลขากระรอก on computers (owner, 2026-10-23, option ข.): the app's sidebar folds away so only the chat's
  // own history sidebar is on screen, and "กลับ" returns to the page the person came from.
  const chatFocus = activeTab === 'assistant' && isDesktop;
  const chatReturnTab = React.useRef<TabKey>('dashboard');
  useEffect(() => { if (activeTab !== 'assistant') chatReturnTab.current = activeTab; }, [activeTab]);
  // What the person opens, for เลขา's greeting (greeting.ts): counted on this device, per account, never sent.
  useEffect(() => { if (session && !session.isGuest) notePage(session.user.id, activeTab); }, [activeTab, session?.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The terms, once per account and version (owner, 2026-11-05; TermsGate.tsx): before the first questions and every
  // other popup. Until the answer is known, nothing else opens on its own. Asked only of a new account, once (owner,
  // 2026-11-05: "ถามแค่ครั้งเดียวพอตอนที่เขาเพิ่งสมัครมาใหม่"; shared/consents.ts asksTerms).
  const consentAccount: string | undefined = session && !session.isGuest && !session.user?.accountPaused ? session.user.id : undefined;
  const consents = useConsents(consentAccount);
  const termsGiven = consentAccount && asksTerms(session?.user?.created_at) ? consents.given('terms') : true;
  const termsWaiting = termsGiven !== true;
  const termsOpen = Boolean(consentAccount) && termsGiven === false && pathname !== '/recover';

  const navigateTab = (requestedTab: TabKey, keepSearch = false) => {
    const tab: TabKey = resolvePhaseOneTab(requestedTab, fullFeatureAccess, adminPageOpen);
    const workspace = parseWorkspaceRoute(window.location.pathname).workspaceSlug;
    // A newer build is out (app/appUpdate.ts): open the next page in it, as a normal page load, so the
    // new features arrive without an error page; the person stays signed in (owner, 2026-10-22). A link that opens one
    // record (LINE's ดูใบรับรองแทนใบเสร็จ) keeps what to open: without it the page arrived on the list alone (owner,
    // 2026-12-06: "กดปุ๊บใบขึ้นปั๊บ").
    if (workspace && isUpdateReady() && reloadForUpdate(`${workspaceRoutePath(tab, workspace)}${keepSearch ? window.location.search : ''}`)) return;
    prefetchFeature(tab);
    // ปฏิทิน pressed while it is open on another of its views: the calendar again, as on arrival.
    if (tab === 'calendar' && !keepSearch) setCalendarView(ask => ({ view: 'calendar', n: ask.n + 1 }));
    startTransition(() => setActiveTab(tab));
    if (workspace) navigatePath(workspaceRoutePath(tab, workspace));
  };
  // The switch on งาน: the table is the page itself, the other three are the calendar's address with the view's name in it.
  const dressBoard = (change: (look: BoardLook) => Partial<BoardLook>) => setSettings(prev => { const look = boardLookOf(prev); return { ...prev, boardLook: editLook(look, change(look)) }; });
  const openWorkView = (view: WorkView) => {
    navigateTab(view === 'table' ? 'jobs' : 'calendar');
    if (view === 'table' || view === 'calendar') return;
    setCalendarView(ask => ({ view, n: ask.n + 1 }));
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?view=${view}`);
  };
  // ตารางงาน's old table (/calendar?view=table) is งาน now.
  useEffect(() => {
    if (activeTab !== 'calendar' || new URLSearchParams(window.location.search).get('view') !== 'table') return;
    const workspace = parseWorkspaceRoute(window.location.pathname).workspaceSlug;
    if (!workspace) return; // wait until the address carries the workspace
    window.history.replaceState(window.history.state, '', window.location.pathname);
    navigateTab('jobs');
  }, [activeTab, pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  // Old links to the vault (/invoice?area=vault) open its own page now.
  useEffect(() => {
    if (!isPhaseOneFeatureAvailable('vault', fullFeatureAccess) || activeTab !== 'invoice' || new URLSearchParams(window.location.search).get('area') !== 'vault') return;
    const workspace = parseWorkspaceRoute(window.location.pathname).workspaceSlug;
    if (!workspace) return; // wait until the address carries the workspace
    window.history.replaceState(window.history.state, '', window.location.pathname);
    navigateTab('vault');
  }, [activeTab, pathname, fullFeatureAccess, adminPageOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Old links to the 50 ทวิ tab on the tax page (/tax?view=wht50) open its page under เอกสาร.
  useEffect(() => {
    if (!isPhaseOneFeatureAvailable('wht50', fullFeatureAccess) || activeTab !== 'tax' || new URLSearchParams(window.location.search).get('view') !== 'wht50') return;
    const workspace = parseWorkspaceRoute(window.location.pathname).workspaceSlug;
    if (!workspace) return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    navigateTab('wht50');
  }, [activeTab, pathname, fullFeatureAccess, adminPageOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const profileMenuItem = 'flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2.5 text-left text-[13px] font-medium text-brand-text transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer';
  // The phone's "เมนู" screen: five numbered sections and, for admins, one group of tools not released to
  // everyone yet (layout in features/mobile/mobileNavigation.ts). An entry appears only when the launch
  // policy lets this account open it (`has`, the same list the sidebar uses); what is not open yet in
  // a section shows "เร็ว ๆ นี้" instead of a link.
  const renderMobileMenu = () => {
    const has = (key: TabKey) => navItems.some(item => item.key === key);
    const go = (tab: TabKey, before?: () => void) => () => { before?.(); setIsMobileMenuOpen(false); navigateTab(tab); };
    const openSettings = (view: SettingsView) => go('settings', () => setSettingsEntry(entry => ({ view, n: entry.n + 1 })));
    const tool = (key: TabKey, title: string, description: string, icon: KsIconName, search = '', before?: () => void, id: string = key): MobileTool[] =>
      has(key) ? [{ key: id, title, description, icon, search, onOpen: go(key, before) }] : [];
    const soon = (key: string, title: string, description: string, icon: KsIconName, search = ''): MobileTool => ({ key, title, description, icon, search, soon: true, onOpen: () => {} });
    const hasPro = hasPaidPlan && !isGuestProPreview;
    const plan = isGuestProPreview ? t('plans.guestPreviewBadge') : isPaidActive ? paidBadge : isInFreeTrial ? t('plans.freeTrialBadge') : 'FREE';
    const lineLinked = Boolean(notifSettings.lineUserId);
    const lineAvailable = isPhaseOneFeatureAvailable('line', fullFeatureAccess) && has('settings');
    const notificationsAvailable = notificationsAccess;
    const hasOldNotifications = !session?.isGuest && !financeGroupId && Boolean(notifSettings.lineUserId || notifSettings.monthlyReportEnabled || notifSettings.dailyDigestEnabled || notifSettings.wht50ReminderEnabled || notifSettings.deliveryReminderEnabled);
    const entries: Record<MobileMenuSectionId, MobileTool[]> = {
      // Off the bottom bar since 2026-10-20 (owner), so it leads the menu; the page itself is unchanged.
      receivables: tool('receivables', tr("เงินรอรับ"), tr("ยอดตามวันครบกำหนด ยอดค้างจากเดือนก่อน และเตือนตามเงิน"), 'wallet', "รอรับ ค้างรับ ตามเงิน เตือน ลูกหนี้"),
      expenses: tool('incomeExpense', tr("รายจ่าย"), tr("บันทึกและดูรายการรายจ่าย"), 'expense', "ค่าใช้จ่าย บันทึก รายรับ รายการประจำ"),
      goals: tool('split', tr("เป้าหมาย"), tr("ตั้งเป้าเก็บเงิน แบ่งเงิน และดูความคืบหน้า"), 'piggy', "เป้าหมาย ออม เก็บเงิน สัดส่วน จัดสรร ฝาก ถอน"),
      documents: [...tool('invoice', tr("เอกสาร"), quotationAccess ? tr("ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ใบกำกับภาษี") : tr("ใบแจ้งหนี้ ใบเสร็จ และใบกำกับภาษี"), 'document', "invoice quotation receipt pdf ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ใบกำกับภาษี ดาวน์โหลด"),
        // Open to everyone since 2026-10-31 (owner): under เอกสาร, as on the computer's sidebar.
        ...tool('vault', tr("คลังเอกสาร"), tr("ใบ 50 ทวิ สัญญา สลิป และหลักฐานแนบงาน"), 'folder', 'อัปโหลด รูป กล้อง คลังไฟล์ สลิป vault'),
        ...tool('wht50', tr("ติดตามใบ 50 ทวิ"), tr("ใบรับรองหัก ณ ที่จ่ายของแต่ละงาน"), 'receipt', '50ทวิ ทวิ50 wht ใบรับรอง'),
        // รายงาน, open to everyone since 2026-11-20 (owner: "รายงาน ปล่อยให้คนธรรมดาใช้เลย"; was among the admin tools). In this
        // group so เงินรอรับ and รายจ่าย stay one tap.
        ...tool('report', tr("รายงาน"), tr("รายรับ ลูกค้า ประเภท และจังหวะรับเงิน"), 'chart', "รายงาน วิเคราะห์ กราฟ CSV ส่งออก รายได้"),
        // ภาษี, open to everyone since 2026-12-03: beside รายงาน, not in the admin-only group (owner, 2026-12-07: ordinary
        // accounts saw เครื่องมือขั้นสูง · เฉพาะผู้ดูแล holding it).
        ...tool('tax', tr("ภาษี"), tr("รายได้ ค่าใช้จ่าย ลดหย่อน และสรุป"), 'receipt', 'ภาษี ปี แบบประเมิน ลดหย่อน ยื่นภาษี')],
      // LINE and เลขา, open to every account (owner, 2026-12-04); the package rows are under บัญชีและการตั้งค่า.
      line: [
        // เลขากระรอก wears the squirrel itself, like LINE wears its logo.
        ...tool('assistant', tr("เลขากระรอก"), tr("นักบัญชีส่วนตัวในแชท · ตัวอย่างหน้าจอ"), 'chat', "ai แชท ผู้ช่วย กระรอก bot เลขา นักบัญชี").map(item => ({ ...item, mark: (
          <span className="grid h-[30px] w-[30px] place-items-center overflow-hidden rounded-[8px] bg-[#FFF1E8] dark:bg-[#E65F2B]/15" aria-hidden="true"><Mascot mood="happy" animated={false} size={30} viewBox="12 8 76 76" /></span>
        ) })),
        lineAvailable
          ? { key: 'line', title: tr("เชื่อมต่อ LINE"), description: tr("ผู้ช่วยการเงินผ่าน LINE"), icon: 'chat', mark: <LineLogo size={30} />, search: "line ไลน์ ผู้ช่วย ai", value: !lineOpen ? tr("อยู่ใน Pro") : lineLinked ? tr("เชื่อมต่อแล้ว") : tr("ยังไม่เชื่อมต่อ"), onOpen: openSettings('line') }
          : { ...soon('line', tr("เชื่อมต่อ LINE"), tr("ผู้ช่วยการเงินผ่าน LINE"), 'chat', "line ไลน์ ผู้ช่วย ai"), mark: <LineLogo size={30} /> },
        // Reminders are Pro too (owner, 2026-10-21): the monthly summary, credit-term and 50 ทวิ jobs only
        // send to Pro accounts, the trial and admin grants, so they sit with the package and LINE.
        notificationsAvailable && has('settings')
          ? { key: 'notif', title: tr("การแจ้งเตือน"), description: fullFeatureAccess ? tr("สรุปรายเดือน เตือนครบกำหนดรับเงิน และใบ 50 ทวิ") : tr("สรุปรายเดือน และเตือนครบกำหนดรับเงิน"), icon: 'bell', search: "แจ้งเตือน เตือน สรุป เครดิตเทอม", onOpen: openSettings('notif') }
          : hasOldNotifications && has('settings')
            ? { key: 'notif', title: tr("จัดการการแจ้งเตือนเดิม"), description: tr("ปิดการแจ้งเตือนหรือช่องทางที่เคยเปิดไว้"), icon: 'bell', search: "แจ้งเตือน เตือน", onOpen: openSettings('notif') }
            : soon('notif', tr("การแจ้งเตือน"), fullFeatureAccess ? tr("สรุปรายเดือน เตือนครบกำหนดรับเงิน และใบ 50 ทวิ") : tr("สรุปรายเดือน และเตือนครบกำหนดรับเงิน"), 'bell', "แจ้งเตือน เตือน"),
      ],
      account: [
        // The vault, with the plan's space beside it (owner, 2026-12-03: counted in GB, not files).
        ...tool('vault', tr("คลังเอกสาร"), tr("ใบ 50 ทวิ สลิป บิล และใบเสร็จ ในคลังเอกสาร"), 'folder', 'คลังเอกสาร ไฟล์ สลิป บิล ใบเสร็จ 50 ทวิ พื้นที่', undefined, 'vault-pro')
          .map(item => ({ ...item, value: spaceLabel(PLAN_LIMITS[limitTier].vaultBytes) })),
        // The package (owner, 2026-12-04: no longer the LINE section's heading): its status or price, and the plan's space.
        ...tool('plans', hasPro ? tr("สถานะแพ็กเกจ") : tr("ดูราคาและอัปเกรด"), hasPro ? tr("สถานะ การต่ออายุ และการชำระเงิน") : tr("ราคาและสิ่งที่ได้เมื่อเป็น Pro"), 'shield', "Pro สมัคร อัปเกรด ชำระเงิน แพ็กเกจ ราคา").map(item => ({ ...item, value: plan })),
        ...(has('settings') ? [{ key: 'profile', title: tr("โปรไฟล์"), description: tr("ชื่อ รูป และข้อมูลบัญชี"), icon: 'users' as const, search: "ชื่อ รูปโปรไฟล์ อีเมล", onOpen: openSettings('profile') }] : []),
        { key: 'theme', title: tr("โหมดสว่างและมืด"), description: '', icon: darkMode ? 'moon' : 'sun', search: "มืด สว่าง ธีม dark", value: darkMode ? tr("มืด") : tr("สว่าง"), onOpen: toggleDarkMode },
        { key: 'language', title: tr("ภาษา"), description: '', icon: 'globe', search: "ภาษา language english ไทย", value: language === 'th' ? tr("ไทย") : 'English', onOpen: toggleLanguage },
        ...tool('settings', tr("ตั้งค่าทั้งหมด"), tr("ผู้ออกเอกสาร สำรองข้อมูล และอื่น ๆ"), 'settings', "นำเข้า เป้ารายรับ สำรอง ผู้ออกเอกสาร"),
        ...tool('feedback', tr("แจ้งปัญหา"), tr("แจ้งปัญหา เสนอไอเดีย หรือติดต่อทีมงาน"), 'report', "feedback ข้อเสนอแนะ ติดต่อ แจ้งปัญหา ไอเดีย"),
        { key: 'logout', title: tr("ออกจากระบบ"), description: '', icon: 'logout', search: 'logout ออก', onOpen: () => {
          setIsMobileMenuOpen(false);
          triggerConfirm(tr("ออกจากระบบ"), tr("คุณต้องการออกจากระบบจากแอปพลิเคชันหรือไม่?"), async () => { await handleSignOut(); });
        } },
      ],
    };
    // บอกเรา messages waiting for the team show on the admin tool (owner, 2026-10-27), as on the computer's sidebar.
    const advanced = ADVANCED_MOBILE_TOOLS.flatMap(item => tool(item.key, tr(item.title),
      item.key === 'adminDashboard' && feedbackWaiting ? tr("ข้อความจากผู้ใช้รอตอบ {0} เรื่อง", feedbackWaiting) : tr(item.description), item.icon, item.search));
    const groups: MobileToolGroup[] = [
      // The LINE section wears LINE's own logo (owner, 2026-12-04: LINE is for everyone, so no Pro crown).
      // Numbered in the order shown, so a section that is not open (เป้าหมาย since 2026-12-14) leaves no gap.
      ...MOBILE_MENU_SECTIONS.filter(section => entries[section.id].length > 0).map((section, at) => ({ ...section, number: String(at + 1).padStart(2, '0'), name: tr(section.name), sub: tr(section.sub), items: entries[section.id], mark: section.id === 'line' ? (
        <span className="grid h-[38px] w-[38px] place-items-center"><LineLogo size={38} /></span>
      ) : undefined })),
      { id: 'advanced', name: tr("เครื่องมือขั้นสูง"), sub: tr("เฉพาะผู้ดูแล · ยังไม่เปิดให้ผู้ใช้ทั่วไป"), icon: 'grid' as const, items: advanced },
    ].filter(group => group.items.length > 0);
    const name = routeContext?.profile.displayName || session?.user?.email?.split('@')[0] || tr("บัญชีของฉัน");
    return (
      <MobileMenuPage
        groups={groups}
        // Signed-in accounts: the profile box opens the account sheet (switch, add, profile, sign out), owner 2026-10-23.
        account={session && !session.isGuest
          ? { name, detail: tr("สลับบัญชีและออกจากระบบ"), plan, avatarUrl: userAvatar || undefined, onOpen: () => setAccountSwitcherOpen(true) }
          : { name, detail: tr("โปรไฟล์ของฉัน"), plan, avatarUrl: userAvatar || undefined, onOpen: has('settings') ? openSettings('profile') : go('dashboard') }}
        workspace={fullFeatureAccess && session && !session.isGuest ? <FinanceWorkspacePicker account={session.user.id} groupId={financeGroupId} busy={switchingFinance} onChange={switchFinance}/> : undefined}
      />
    );
  };

  /** ตั้งค่าให้ครบ (features/setup): the signed-in person's own account, once its records are here. */
  const setupWheel = (place: 'sidebar' | 'bar' | 'phone') => (session && !session.isGuest && !financeGroupId && accountLoaded
    ? <Suspense fallback={null}><SetupWheel key={session.user.id} account={session.user.id} place={place} jobs={jobs} expenses={expenses} settings={settings} onImport={openImport}
        lineLinked={Boolean(notifSettings.lineUserId)} onConnectLine={() => { setSettingsEntry(entry => ({ view: 'line', n: entry.n + 1 })); navigateTab('settings'); }}  /></Suspense>
    : null);

  const renderProfileMenu = (position: string) => (
    <AnimatePresence>
      {isProfileMenuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.15 }}
          className={`lg-glass is-menu absolute ${position} z-[120] overflow-hidden rounded-[22px] p-1.5`}
        >

          {/* Who is signed in, and on which plan */}
          <div className="flex items-center gap-3 px-2.5 pb-3 pt-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-faint text-brand-muted">
              {userAvatar ? <img src={userAvatar} className="h-full w-full object-cover" alt="" /> : <User className="h-4.5 w-4.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-brand-text">{routeContext?.profile.displayName || session?.user?.email?.split('@')[0] || tr("บัญชีผู้ใช้")}</span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
                <span className={`shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold ${isPaidActive || isGuestProPreview ? 'bg-[#FFF1E8] text-[#C24A16] dark:bg-[#E65F2B]/15 dark:text-[#FF9A6B]' : 'bg-brand-faint text-brand-muted'}`}>
                  {isGuestProPreview ? t('plans.guestPreviewBadge') : isPaidActive ? paidBadge : isInFreeTrial ? t('plans.freeTrialBadge') : 'FREE'}
                </span>
              </span>
            </span>
          </div>
          <div className="border-t border-brand-border pt-1.5">
            {session && !session.isGuest && (
              <button type="button" onClick={() => { setIsProfileMenuOpen(false); setAccountSwitcherOpen(true); }} className={profileMenuItem}>
                <ArrowLeftRight className="h-4 w-4 text-brand-muted" />{tr("สลับบัญชี")}</button>
            )}
            <button type="button" onClick={() => { setIsProfileMenuOpen(false); navigateTab('plans'); }} className={profileMenuItem}>
              <ShoppingBag className="h-4 w-4 text-brand-muted" />{t(navLabelKey({ key: 'plans', labelKey: 'nav.plans' }))}
            </button>
            <button type="button" onClick={() => { setIsProfileMenuOpen(false); navigateTab('settings'); }} className={profileMenuItem}>
              <Settings className="h-4 w-4 text-brand-muted" />{tr("ตั้งค่า")}</button>
            {!isPhone && session && !session.isGuest && !financeGroupId && isPhaseOneFeatureAvailable('flex', fullFeatureAccess) && (
              <button type="button" onClick={() => { setIsProfileMenuOpen(false); setFlexOpen(true); }} className={profileMenuItem}>
                <Presentation className="h-4 w-4 text-brand-muted" />{tr("โหมดโชว์ผลงาน")}</button>
            )}
            <button type="button" role="switch" aria-checked={darkMode} onClick={toggleDarkMode} className={profileMenuItem}>
              <Moon className="h-4 w-4 text-brand-muted" />
              <span className="flex-1">{tr("โหมดมืด")}</span>
              <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${darkMode ? 'bg-[#E65F2B]' : 'bg-[#D9D4CE] dark:bg-[#3A3B40]'}`}>
                <span className={`absolute left-0 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${darkMode ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
              </span>
            </button>
          </div>
          <div className="mt-1.5 border-t border-brand-border pt-1.5">
            <button type="button" onClick={() => { setIsProfileMenuOpen(false); triggerConfirm(tr("ออกจากระบบ"), tr("คุณต้องการออกจากระบบจากแอปพลิเคชันหรือไม่?"), async () => { await handleSignOut(); }); }}
              className={`${profileMenuItem} !text-[#C43A3A] hover:!bg-[#FDEEEE] dark:!text-[#F19A9A] dark:hover:!bg-[#F19A9A]/10`}>
              <LogOut className="h-4 w-4" />{tr("ออกจากระบบ")}</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderNavButton = (item: typeof NAV_ITEMS[number], closeMobileOnClick: boolean, subsOpen?: boolean) => {
    const Icon = item.icon;
    const firstPathSegment = pathname.split('/').filter(Boolean)[0];
    const routeHasExplicitTab = isTabKey(firstPathSegment) || !!(firstPathSegment && RETIRED_TAB_ALIASES[firstPathSegment]);
    const navActiveTab = resolvePhaseOneTab(routeHasExplicitTab ? parseWorkspaceRoute(pathname).tab : activeTab, fullFeatureAccess, adminPageOpen);
    const isActive = navActiveTab === item.key || (item.key === 'jobs' && navActiveTab === 'calendar');
    return (
      <button
        key={item.key}
        aria-current={isActive ? 'page' : undefined}
        // Its name as a tooltip: the sidebar shows icons only while the chat is docked at the right (FloatingChat.tsx).
        title={item.key === 'feedback' ? (language === 'th' ? 'แจ้งปัญหา' : 'Report a problem') : t(navLabelKey(item))}
        onPointerEnter={() => prefetchFeature(item.key)}
        onFocus={() => prefetchFeature(item.key)}
        onTouchStart={() => prefetchFeature(item.key)}
        onClick={() => {
          navigateTab(item.key);
          if (closeMobileOnClick) setIsMobileMenuOpen(false);
        }}
        className={`w-full flex items-center gap-3 rounded-full font-semibold transition-all cursor-pointer ${item.group === 'sub' ? 'px-3 py-2 text-[12.5px]' : 'px-3 py-2.5 text-[13px]'} ${
          isActive
            ? 'bg-[var(--glass-active)] text-[#C24A16] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] [--nav-glyph-cut:#FBE6DB] dark:text-[#FFA473] dark:shadow-none dark:[--nav-glyph-cut:#3B2B23] font-bold'
            : 'text-brand-muted hover:bg-black/[0.04] hover:text-brand-text dark:hover:bg-white/[0.06]'
        }`}
      >
        <span className="inline-flex shrink-0">
          <NavGlyph tab={item.key} active={isActive} outline={Icon} className={item.group === 'sub' ? 'w-4 h-4' : 'w-[19px] h-[19px]'} />
        </span>
        <span className="app-nav-label">{item.key === 'feedback' ? (language === 'th' ? 'แจ้งปัญหา' : 'Report a problem') : t(navLabelKey(item))}</span>
        {subsOpen !== undefined && (
          <ChevronDown aria-hidden className={`ml-auto h-3.5 w-3.5 opacity-60 transition-transform duration-200 ${subsOpen ? 'rotate-180' : ''}`} />
        )}
        {item.key === 'adminDashboard' && !!feedbackWaiting && (
          <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E65F2B] px-1.5 text-[11px] font-bold leading-none text-white"
            aria-label={tr("ข้อความจากผู้ใช้รอตอบ {0} เรื่อง", feedbackWaiting)} title={tr("ข้อความจากผู้ใช้รอตอบ {0} เรื่อง", feedbackWaiting)}>{feedbackWaiting > 99 ? '99+' : feedbackWaiting}</span>
        )}
        {item.key === 'groups' && teamIsPreview && (
          <span className="ml-auto rounded-full bg-[#FFF1E8] px-1.5 py-px text-[10px] font-semibold text-[#C24A16] dark:bg-[#E65F2B]/15 dark:text-[#FF9A6B]">{tr("เร็วๆ นี้")}</span>
        )}
      </button>
    );
  };

  // Core items, each followed by its sub-items. Sub-items appear (indented on a guide line)
  // only while their parent or one of them is the open page.
  const renderNavGroup = (group: 'core' | 'more', closeMobileOnClick: boolean) => navItems.filter(item => item.group === group && item.key !== 'calendar').map(item => {
    const subs = navItems.filter(sub => sub.group === 'sub' && sub.parent === item.key);
    if (!subs.length) return renderNavButton(item, closeMobileOnClick);
    const open = activeTab === item.key || (item.key === 'jobs' && activeTab === 'calendar') || subs.some(sub => sub.key === activeTab);
    return (
      <React.Fragment key={item.key}>
        {renderNavButton(item, closeMobileOnClick, open)}
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="ml-[21px] mt-1 space-y-1 border-l border-brand-border pl-2">
                {subs.map(sub => renderNavButton(sub, closeMobileOnClick))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </React.Fragment>
    );
  });



  // Authentication State
  const lastTrackedUsageRef = useRef('');
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || session?.isGuest || loadingSession) return;

    let inFlight = false;
    const heartbeat = () => {
      // Off when this browser chose essential cookies only (services/cookieConsent.ts); checked on every beat.
      if (inFlight || document.visibilityState !== 'visible' || !usageStatsAllowed()) return;
      inFlight = true;
      void usageAnalyticsApi.presenceHeartbeat(userId)
        .catch(() => {})
        .finally(() => { inFlight = false; });
    };
    heartbeat();
    const interval = window.setInterval(heartbeat, 20_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') heartbeat();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [loadingSession, session?.isGuest, session?.user?.id]);

  // The cookie choice reaches the account once per app start, and again when it changes, so the admin page can tell
  // "chose no statistics" from "not using the app" (owner, 2026-11-03). Only the choice is sent.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || session?.isGuest || loadingSession) return;
    const send = () => {
      // No choice yet counts as statistics on, the same as usageStatsAllowed(): it clears an old "off" left by another browser.
      const stats = readCookieConsent()?.stats !== false;
      const key = `krarok.statsChoice.${userId}`;
      const value = stats ? 'on' : 'off';
      try { if (sessionStorage.getItem(key) === value) return; sessionStorage.setItem(key, value); } catch { /* storage blocked: sent each time */ }
      void usageAnalyticsApi.statsChoice(userId, stats).catch(() => { try { sessionStorage.removeItem(key); } catch { /* storage blocked */ } });
    };
    send();
    window.addEventListener(COOKIE_CHOICE_EVENT, send);
    return () => window.removeEventListener(COOKIE_CHOICE_EVENT, send);
  }, [loadingSession, session?.isGuest, session?.user?.id]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || session?.isGuest || loadingSession) {
      lastTrackedUsageRef.current = '';
      return;
    }
    const isWorkspaceRoot = pathname === '/' || pathname === '/app' || pathname === '/login';
    const tab = resolvePhaseOneTab(isWorkspaceRoot ? activeTab : parseWorkspaceRoute(pathname).tab, fullFeatureAccess, adminPageOpen);
    // The usage counters only know the original pages; the chat preview is not counted.
    if (tab === 'feedback' || tab === 'assistant') return;
    // The vault is counted as part of เอกสาร (the usage counters only know the original pages).
    const feature = tab === 'vault' || tab === 'wht50' ? 'invoice' : tab;
    const viewKey = `${userId}:${feature}`;
    // React StrictMode replays effects in development; count a tab transition only once.
    if (lastTrackedUsageRef.current === viewKey) return;
    lastTrackedUsageRef.current = viewKey;
    if (usageStatsAllowed()) void usageAnalyticsApi.recordFeatureView(userId, feature).catch(() => {
      // Usage metrics are optional and must never delay or interrupt navigation.
    });
  }, [activeTab, loadingSession, pathname, session?.isGuest, session?.user?.id, fullFeatureAccess, adminPageOpen]);
  const [financeSelection, setFinanceSelection] = useState<{account:string;groupId?:string;name?:string}>({account:''});
  const [switchingFinance, setSwitchingFinance] = useState(false);
  const financeGroupId = financeSelection.account === session?.user?.id ? financeSelection.groupId : undefined;
  const financeOwner = session?.user?.id ? financeKey(session.user.id, financeGroupId) : '';
  useEffect(() => { setAssistantFollowing(false); }, [financeOwner]);
  const assistantWorkspaceSlug = routeContext && routeContext.userId === session?.user?.id ? personalWorkspaceSlug(routeContext.profile) : undefined;
  const [calendarView, setCalendarView] = useState<{ view: string; n: number }>({ view: '', n: 0 });
  const navigateAssistant = (path: string, follow = false, carry?: ChatHandoff) => {
    if (financeGroupId || !session?.user?.id || (!session.isGuest && getCurrentAccount() !== session.user.id)) return;
    const safe = safeAssistantPath(path, { accountId: session.user.id, workspaceSlug: assistantWorkspaceSlug, fullFeatureAccess }, true);
    if (!safe || !assistantWorkspaceSlug) return;
    const url = new URL(safe, window.location.origin);
    const tab = parseWorkspaceRoute(url.pathname).tab;
    // A record เลขา saved, opened on a phone: the chat closes so the blinking record can be seen (the chat would cover
    // the page); on computers it stays beside the page.
    const savedRecord = ((tab === 'jobs' || tab === 'calendar') && url.searchParams.has('job')) || (tab === 'incomeExpense' && url.searchParams.has('expense'))
      || (tab === 'invoice' && url.searchParams.has('document'));
    if (isPhone && savedRecord) setAssistantFollowing(false);
    // Computers and iPads: the full chat's conversation goes on in the floating window (owner, 2026-10-28).
    else if (carry && !isPhone) { setAssistantFollowing(false); setBuddyCarry(carry); }
    else if (follow) setAssistantFollowing(true);
    setIsMobileMenuOpen(false);
    if (tab === 'settings') setSettingsEntry(entry => ({ view: (url.searchParams.get('view') || 'home') as SettingsView, n: entry.n + 1 }));
    // The work page may be open already, on another of its views.
    const view = tab === 'calendar' ? url.searchParams.get('view') : null;
    if (view) setCalendarView(ask => ({ view, n: ask.n + 1 }));
    const onBoard = tab === 'calendar' ? url.searchParams.get('job') : null;
    if (onBoard) {
      setCalendarJob({ id: onBoard, part: url.searchParams.get('part') });
      url.searchParams.delete('job');
      url.searchParams.delete('part');
      window.setTimeout(() => setCalendarJob(current => (current?.id === onBoard ? null : current)), 10000);
    }
    if (tab === 'invoice') setAssistantDocumentEntry(value => value + 1);
    // What เลขา saved is shown where it lives (owner, 2026-10-28: "กดไปดูหน้านั้นได้ ... กระพริบช้าๆ"): the job in the
    // list, scrolled to and blinking slowly; the document opened, marked as made by เลขา; the expense in its month. If
    // the list has not caught up yet, the page waits for it a moment.
    const jobId = tab === 'jobs' ? url.searchParams.get('job') : null;
    if (jobId) {
      url.searchParams.delete('job');
      setScrollToJobId(jobId);
      window.setTimeout(() => setScrollToJobId(current => (current === jobId ? null : current)), 10000);
    }
    const expenseId = tab === 'incomeExpense' ? url.searchParams.get('expense') : null;
    if (expenseId) {
      url.searchParams.delete('expense');
      if (url.searchParams.get('receipt') === '1') setReceiptForExpenseId(expenseId);
      url.searchParams.delete('receipt');
      setScrollToExpenseId(expenseId);
      window.setTimeout(() => setScrollToExpenseId(current => (current === expenseId ? null : current)), 10000);
    }
    if (tab === 'invoice' && url.searchParams.get('document')) url.searchParams.set('from', 'assistant');
    prefetchFeature(tab);
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setPathname(url.pathname);
    startTransition(() => setActiveTab(tab));
  };
  const financeOwnerRef = useRef(financeOwner);
  financeOwnerRef.current = financeOwner;
  setFinanceWorkspace(financeOwner || undefined);
  const loadedWorkspaceRef = useRef('');
  const loadRequestRef = useRef(0);
  const financeConflictRef = useRef(false);
  const [loadedFinanceOwner,setLoadedFinanceOwner]=useState('');
  const switchingFinanceRef=useRef(false);
  // Skip full-page loaders for fast operations. Keep auth loading steady, while workspace
  // switches can finish as soon as their data is ready without an extra long hold.
  const showSessionLoader = useDelayedLoader(loadingSession);
  useEffect(() => {
    if (loadingSession) return;
    try {
      if (session && !session.isGuest) localStorage.setItem(SIGNED_IN_HINT, '1');
      else localStorage.removeItem(SIGNED_IN_HINT);
    } catch { /* storage blocked: no hint, the plain loader shows */ }
  }, [loadingSession, session]);
  const showFinanceSwitchLoader = useDelayedLoader(switchingFinance, { minVisible: 120 });

  useEffect(() => {
    const onProfileUpdated = (event: Event) => {
      const profile = (event as CustomEvent<PublicProfile>).detail;
      if (!profile || !routeContext || routeContext.userId !== profile.userId) return;
      const next = { ...routeContext, profile };
      setRouteContext(next);
      const personalSlug = personalWorkspaceSlug(profile);
      const selectedGroup = financeGroupId ? routeContext.groups.find(group => group.id === financeGroupId) : undefined;
      const slug = selectedGroup ? groupWorkspaceSlug(selectedGroup, routeContext.groups, personalSlug) : personalSlug;
      navigatePath(workspaceRoutePath(activeTab, slug), true, true);
    };
    const onGroupRenamed = (event: Event) => {
      const detail = (event as CustomEvent<{ groupId: string; name: string }>).detail;
      if (!detail?.groupId || !detail.name || !routeContext || routeContext.userId !== session?.user?.id) return;
      const groups = routeContext.groups.map(group => group.id === detail.groupId ? { ...group, name: detail.name } : group);
      setRouteContext({ ...routeContext, groups });
      if (financeGroupId) {
        const selectedGroup = groups.find(group => group.id === financeGroupId);
        if (selectedGroup) {
          const personalSlug = personalWorkspaceSlug(routeContext.profile);
          navigatePath(workspaceRoutePath(activeTab, groupWorkspaceSlug(selectedGroup, groups, personalSlug)), true, true);
        }
      }
    };
    const onGroupsChanged = () => {
      const userId = session?.user?.id;
      if (!userId || session?.isGuest) return;
      const controller = new AbortController();
      void (async () => {
        try {
          const first = await groupApi.snapshot(userId, 'mine', 0, controller.signal);
          const groups = first.groups.filter(group => !!group.myRole);
          for (let page = 1; page < Math.min(10, Math.ceil(first.total / 20)); page++) {
            const result = await groupApi.snapshot(userId, 'mine', page, controller.signal);
            groups.push(...result.groups.filter(group => !!group.myRole));
          }
          if (controller.signal.aborted) return;
          setRouteContext(current => {
            if (!current || current.userId !== userId) return current;
            return {
              userId: current.userId,
              profile: current.profile,
              groups,
              groupsLoaded: true,
              systemRole: first.systemRole,
            };
          });
        } catch {
          // Keep the last known group routes if refresh fails; the normal picker reports its own errors.
        }
      })();
    };
    window.addEventListener('cash-squirrel:profile-updated', onProfileUpdated);
    window.addEventListener('cash-squirrel:group-renamed', onGroupRenamed);
    window.addEventListener('cash-squirrel:groups-changed', onGroupsChanged);
    return () => {
      window.removeEventListener('cash-squirrel:profile-updated', onProfileUpdated);
      window.removeEventListener('cash-squirrel:group-renamed', onGroupRenamed);
      window.removeEventListener('cash-squirrel:groups-changed', onGroupsChanged);
    };
  }, [activeTab, financeGroupId, routeContext, session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id || (!session.isGuest && loadedFinanceOwner !== financeOwner)) return;
    // Warm only the primary routes after the account is usable. Loading every feature at once
    // competes with the first dashboard render, especially on slower phones.
    const timer = window.setTimeout(() => {
      for (const tab of ['jobs', 'calendar', 'groups'] as const) {
        prefetchFeature(tab);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [session?.user?.id, session?.isGuest, loadedFinanceOwner, financeOwner]);

  useEffect(() => {
    if (session?.user?.id) void loadDashboardTab().catch(() => {});
  }, [session?.user?.id]);

  useEffect(() => {
    if (addingAccount && session?.user?.id && !session.isGuest && session.user.id !== addingAccount.from) window.location.assign('/');
  }, [addingAccount, session?.user?.id, session?.isGuest]);

  // Dark Mode reactive state & local storage synchronization
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('cashflow_dark_mode');
    return saved === 'true';
  });

  useEffect(() => {
    localStorage.setItem('cashflow_dark_mode', darkMode.toString());
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  // The clock that switches light and dark is set up below with the account's choice (themeSchedule).

  // Auth session listener
  useEffect(() => {
    // A private document link must show sign-in instead of silently restoring a previous
    // demo session. Keep the original URL so OAuth returns to the requested document.
    const savedGuestSession = () => safeDocumentReturnPath(`${window.location.pathname}${window.location.search}`)
      ? null : localStorage.getItem('cashflow_guest_session');
    let sessionAttempts = 0;
    const checkSession = async () => {
      let retrying = false;
      try {
        const { data: { session }, error } = await authClient.auth.getSession();
        // The server did not answer (a deploy switching over, a slow network): someone who was signed
        // in here is not sent to the sign-in page; keep the loading screen and ask again shortly.
        if (!session && error && hadSessionBefore() && sessionAttempts < 10) {
          sessionAttempts += 1;
          retrying = true;
          window.setTimeout(() => { void checkSession(); }, 2000);
          return;
        }
        if (session) {
          localStorage.removeItem('cashflow_guest_session');
          setSession(session);
        } else {
          const sg = savedGuestSession();
          if (sg) {
            setSession(JSON.parse(sg));
          } else {
            setSession(null);
          }
        }
      } catch (e) {
        console.error(e);
        const sg = savedGuestSession();
        setSession(sg ? JSON.parse(sg) : null);
      } finally {
        if (!retrying) setLoadingSession(false);
      }
    };

    checkSession();
    const recheck = () => { if(document.visibilityState==='visible')void authClient.auth.getSession(); };
    window.addEventListener('focus',recheck);document.addEventListener('visibilitychange',recheck);
    const sessionTimer=window.setInterval(recheck,60000);

    const { data: { subscription } } = authClient.auth.onAuthStateChange((event, session) => {
      if (session) {
        setSession(session);
        localStorage.removeItem('cashflow_guest_session');
      } else {
        const sg = savedGuestSession();
        if (sg) {
          setSession(JSON.parse(sg));
        } else {
          setSession(null);
        }
      }
      setLoadingSession(false);
    });

    return () => { subscription.unsubscribe();window.removeEventListener('focus',recheck);document.removeEventListener('visibilitychange',recheck);window.clearInterval(sessionTimer); };
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || session?.isGuest) {
      setRouteContext(null);
      return;
    }
    const controller = new AbortController();
    setRouteContext(null);
    void (async () => {
      const profileFallback: PublicProfile = {
        userId,
        publicId: String(session.user.user_metadata?.public_id || userId.slice(0, 8)),
        displayName: String(session.user.user_metadata?.display_name || session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email?.split('@')[0] || tr("บัญชีของฉัน")),
      };
      const [profileResult, groupsResult] = await Promise.allSettled([
        apiJson<PublicProfile>('/api/profile', { signal: controller.signal, headers: { 'X-Account-ID': userId } }),
        groupApi.snapshot(userId, 'mine', 0, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      let groups: GroupSummary[] = [];
      let groupsLoaded = groupsResult.status === 'fulfilled';
      if (groupsResult.status === 'fulfilled') {
        groups = groupsResult.value.groups.filter(group => !!group.myRole);
        const totalPages = Math.min(10, Math.ceil(groupsResult.value.total / 20));
        try {
          for (let page = 1; page < totalPages; page++) {
            const result = await groupApi.snapshot(userId, 'mine', page, controller.signal);
            groups.push(...result.groups.filter(group => !!group.myRole));
          }
        } catch {
          groupsLoaded = false;
        }
      }
      setRouteContext({
        userId,
        profile: profileResult.status === 'fulfilled' ? profileResult.value : profileFallback,
        groups,
        groupsLoaded,
        systemRole: groupsResult.status === 'fulfilled' ? groupsResult.value.systemRole : null,
      });
    })();
    return () => controller.abort();
  }, [session?.user?.id, session?.isGuest]);

  const handleGuestLogin = (guestEmail: string) => {
    const guestSessionObj = {
      user: {
        email: guestEmail,
        id: 'guest-' + Date.now()
      },
      isGuest: true
    };
    localStorage.setItem('cashflow_guest_session', JSON.stringify(guestSessionObj));
    setSession(guestSessionObj);
  };

  const handleSignOut = async () => {
    if (!session?.isGuest) {
      // This device stops getting the account's notifications; asked while the session still works.
      if (session?.user?.id) await releasePush(session.user.id).catch(() => undefined);
      const result = await authClient.auth.signOut();
      if (result.error) { triggerAlert(tr("ออกจากระบบไม่สำเร็จ"), result.error.message); return; }
    }
    clearCloud(); privateCache.clear(); cloudReadyRef.current = null;
    const ownerEmail = session?.user?.email;
    for (const storage of [localStorage, sessionStorage]) for (const key of Object.keys(storage)) if (key.startsWith('cashflow_') && (key.includes(ownerEmail || 'never-match') || key.includes(session?.user?.id || 'never-match'))) storage.removeItem(key);
    localStorage.removeItem('cashflow_guest_session');
    setSession(null);
    navigatePath('/login', true);
  };

  // Private report links resume after login with a real account.
  useEffect(() => {
    if(!session?.user?.id || session.isGuest || !fullFeatureAccess)return;
    const params=new URLSearchParams(window.location.search);
    const month=params.get('report');if(!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return;
    const download=new URLSearchParams({month});const account=params.get('account');
    if(account)download.set('account',account);
    params.delete('report');params.delete('account');
    window.history.replaceState(null,'',`${window.location.pathname}${params.size?'?'+params:''}`);
    window.location.assign(`/api/download-report?${download}`);
  },[session, fullFeatureAccess]);

  // Load working state from defaults, then the authenticated cloud snapshot.
  const [jobs, setJobsAsRead] = useState<Job[]>(cleanJobs(defaultJobs));
  // Whatever changes the list here keeps every job's picture (owner, 2026-12-23: "กูเซ็ตค่าไหนไว้ ควรเป็นแบบนั้นนะ"); what is read from the server goes in as it is.
  const setJobs = useCallback((change: React.SetStateAction<Job[]>) => setJobsAsRead(prev => keepPhotos(prev, typeof change === 'function' ? change(prev) : change)), []);

  const [goals, setGoals] = useState<Goal[]>(defaultGoals);

  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  // For the pages where work is done: a job set back to a status of the work, or paid with งานย่อย still to send, is in progress
  // (shared/jobStage.ts). What is saved, the sheet and the money read `jobs`.
  const workStages = useMemo(() => workStagesOf(settings), [settings]);
  const workJobs = useMemo(() => jobsAsWorkStands(jobs, workStages), [jobs, workStages]);

  // Persona-adjusted nav grouping -- everything stays reachable, this just decides what
  // shows up in the always-visible row by default (see PERSONA_CORE_KEYS above).
  const canViewAdminAnalytics = adminPageOpen;
  const feedbackWaiting = useFeedbackWaiting(canViewAdminAnalytics ? session?.user?.id : null);
  const navItems = React.useMemo(() => {
    const base = NAV_ITEMS.filter(item =>
      isPhaseOneFeatureAvailable(item.key, fullFeatureAccess, canViewAdminAnalytics) &&
      (settings.goalsFeatureEnabled !== false || item.key !== 'split') &&
      (item.key !== 'adminDashboard' || canViewAdminAnalytics)
    );
    // เลขากระรอก leads the sidebar for every account, the owner's included (owner, 2026-11-05: "ย้ายฟีเจอร์เลขากระรอกไปไว้
    // ด้านบนเหมือนแบบยูสเซอร์ทั่วไป"). Computers and iPads only: the phone's menu has its own layout.
    const assistantFirst = (items: typeof base) => [...items.filter(item => item.key === 'assistant'), ...items.filter(item => item.key !== 'assistant')];
    if (!fullFeatureAccess) {
      // Same order as the full sidebar (owner, 2026-10-20): เลขากระรอก · ภาพรวม · งาน · ปฏิทิน with เงินค้างรับ under it ·
      // รายจ่าย · รายงาน · เอกสาร · แจ้งปัญหา. Sub-items stay under their parent. รายงาน (open to everyone since 2026-11-20) sits
      // just before เอกสาร, as in the owner's sidebar (owner: "ย้ายตำแหน่งฟีเจอร์ รายงาน ไปตำแหน่งเดียวกันกับแอดมิน"); a key left
      // out of this list would sort to the very top.
      const order: TabKey[] = ['assistant', 'dashboard', 'adminDashboard', 'jobs', 'calendar', 'receivables', 'incomeExpense', 'split', 'report', 'tax', 'invoice', 'feedback', 'plans', 'settings'];
      return base.map(item => item.group === 'bottom' || item.group === 'sub' ? item : { ...item, group: 'core' as const })
        .sort((left, right) => order.indexOf(left.key) - order.indexOf(right.key));
    }
    const persona = settings.userPersona;
    if (!persona || persona === 'freelance') return assistantFirst(base);
    const coreKeys = PERSONA_CORE_KEYS[persona];
    return assistantFirst(base.map(item =>
      item.group === 'bottom' || item.group === 'sub' || item.key === 'assistant' || item.key === 'dashboard' || item.key === 'adminDashboard' || item.key === 'jobs' || item.key === 'incomeExpense' || item.key === 'groups'
        ? item
        : { ...item, group: coreKeys.includes(item.key) ? 'core' as const : 'more' as const }
    ));
  }, [settings.userPersona, settings.goalsFeatureEnabled, canViewAdminAnalytics, fullFeatureAccess]);
  const [notifSettings, setNotifSettings] = useState<NotifSettings>(() => {
    return {
      enabled: true,
      alertEmail: '',
      serviceType: 'mailto',
      emailjsServiceId: '',
      emailjsTemplateId: '',
      emailjsPublicKey: '',
      pendingQueue: []
    };
  });

  // Dynamic list of custom statuses
  const [statuses, setStatuses] = useState<StatusOption[]>(() => {
    return [
      { id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' },
      { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' },
      { id: 'installment', label: 'แบ่งชำระเป็นงวด', behavior: 'partial' },
      { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' },
    ];
  });

  // Dynamic list of custom job types
  const [jobTypes, setJobTypes] = useState<string[]>(() => {
    return DEFAULT_JOB_TYPES;
  });

  // Dynamic list of expenses
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // User profile avatar image (base64 data URL). Synced to a per-user document in
  // Supabase so it follows the account across devices; the working copy remains only in React memory.
  const [userAvatar, setUserAvatar] = useState<string>('');
  // The Team feature is not launched yet: everyone but system admins sees a preview of it.
  const teamIsPreview = !!session?.isGuest || routeContext?.systemRole !== 'admin';

  const handleUpdateUserAvatar = (newAvatar: string) => {
    if(financeGroupId){triggerAlert(tr("รูปบัญชีส่วนตัว"),tr("เลือกบัญชีการเงินส่วนตัวก่อนเปลี่ยนรูปบัญชี"));return;}
    setUserAvatar(newAvatar);
    const email = session?.user?.email;
    if (!email) return;
    const currentUser = session?.user;
    if (currentUser && !session?.isGuest) {
      saveCloud(currentUser.id, { avatar_data_url: newAvatar || null }).catch(error => triggerAlert(tr("บันทึกรูปไม่สำเร็จ"), error.message));
    }
  };

  // Track loaded state for the current logged-in user email
  const [isLoadedForUser, setIsLoadedForUser] = useState<string | null>(null);

  // Cloud Sync states
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'pending' | 'failed' | 'not_setup'>('not_setup');
  // A new build only opens once nothing is waiting to be saved (app/appUpdate.ts).
  const cloudSyncStatusRef = React.useRef(cloudSyncStatus);
  cloudSyncStatusRef.current = cloudSyncStatus;
  useEffect(() => { setUpdateGuard(() => cloudSyncStatusRef.current !== 'pending'); }, []);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);

  // Jobs/expenses this tab has explicitly deleted this session -- see saveCloudData's merge step
  // for why: a job/expense added from another channel (LINE chat-add, the LIFF form) while this
  // tab is open wouldn't be in its in-memory `jobs`/`expenses`, so a blind overwrite on the next
  // autosave would silently erase it. The merge step re-adds anything present server-side but
  // missing locally -- except ids in these sets, which really were deleted on purpose.
  const deletedJobIdsRef = useRef<Set<string>>(new Set());
  // The save that carries an import: the import window says "done" only once it has reached the server.
  const importSaveRef = useRef<{ batchId: string; resolve: (outcome: SaveOutcome) => void } | null>(null);
  const deletedExpenseIdsRef = useRef<Set<string>>(new Set());
  // Guards saveCloudData against overlapping calls -- see its own comment for why that matters.
  const cloudSaveInFlightRef = useRef(false);
  const cloudSavePendingRef = useRef<{ email: string; payload: any } | null>(null);
  const [isProPromoOpen, setIsProPromoOpen] = useState(false);
  // Why the upgrade dialog opened, when a feature asked for it (e.g. the month's free documents are used).
  const [proPromoNotice, setProPromoNotice] = useState<string | null>(null);
  const openProPromo = React.useCallback((notice: string) => {
    if (!fullFeatureAccess) { navigateTab('plans'); return; }
    setProPromoNotice(notice); setIsProPromoOpen(true);
  }, [fullFeatureAccess]);
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [checkoutReady, setCheckoutReady] = useState(false);
  // The plan buttons never stay on "กำลังเตรียมชำระ..." (owner, 2026-12-04, an account that had subscribed before): coming
  // back from Stripe with the browser's Back button restores the page as it was when it left, so free them again; and a
  // request that never answers lets go after 40 seconds (a late answer is ignored, as when the window is closed).
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) { qrAttempt.current++; setPreparingCard(null); setBillingBusy(false); } };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  useEffect(() => {
    if (!billingBusy) return;
    const timer = window.setTimeout(() => { qrAttempt.current++; setPreparingCard(null); setBillingBusy(false); }, 40_000);
    return () => window.clearTimeout(timer);
  }, [billingBusy]);
  useEffect(() => {
    if (billingBusy) return;
    setCheckoutReady(false);
    if (!session?.user || session.isGuest || activeTab !== 'plans') return;
    const controller = new AbortController();
    void apiJson<any>('/api/billing', { signal: controller.signal, headers: { 'X-Account-ID': session.user.id } })
      .then(result => { if (!controller.signal.aborted) {
        setCheckoutReady(result.checkout_ready === true);
        if (Number.isInteger(result.pro_month)) setProMonth(result.pro_month);
        if (typeof result.licence === 'boolean') setWebLicence(result.licence);
        setLicenceReady(result.licence_ready === true);
      } })
      .catch(() => { /* Checkout remains closed when readiness cannot be checked. */ });
    return () => controller.abort();
  }, [session?.user?.id, session?.isGuest, activeTab, billingBusy]);
  const [qrPayment, setQrPayment] = useState<{ period: CheckoutPeriod; tier: CheckoutTier; checkout: DirectQrPayment | null; status: 'loading' | 'pending' | 'paid' | 'expired'; error?: string } | null>(null);
  const qrAttempt = React.useRef(0);
  const [preparingCard, setPreparingCard] = useState<{ period: CheckoutPeriod; tier: CheckoutTier } | null>(null);
  // เลขา's free monthly allowance for accounts without a paid plan (FREE_MONTHLY_TOKENS on the server; 0 = off).
  const [freeMonthlyTokens, setFreeMonthlyTokens] = useState(0);
  // What a month of Pro is charged now, from the server (owner, 2027-01-03: ฿169 with nothing added; backend proMonthPrice.ts).
  const [proMonth, setProMonth] = useState<number>(() => proPricing().month.total);
  // This month's bills read by เลขา, on the plans page of an account whose plan counts them (owner, 2026-12-04: "ใช้ไป X จาก 10 ใบ").
  const [billUsage, setBillUsage] = useState<{ used: number; limit: number | null } | null>(null);
  // Paid once, for ซื้อขาด or any plan (shared/salesSystem.ts); null until the server has said, and then nobody is locked. The lock,
  // the week's notice and the buttons to pay wait for the server to say ซื้อขาด can be bought.
  const [webLicence, setWebLicence] = useState<boolean | null>(null);
  const [salesLock, setSalesLock] = useState(false);
  const [licenceReady, setLicenceReady] = useState(false);
  const [salesWindow, setSalesWindow] = useState<SalesWindowKind | null>(null);
  const [embeddedPayment, setEmbeddedPayment] = useState<EmbeddedPayment | null>(null);
  const [billingPollVersion, setBillingPollVersion] = useState(0);
  const billingUserId = session?.isGuest ? null : session?.user?.id || null;
  const billingUserRef = useRef<string | null>(billingUserId);
  const subscriptionOwnerRef = useRef<string | null>(null);
  const billingRequestRef = useRef(0);
  billingUserRef.current = billingUserId;

  // Billing belongs to the authenticated person, not the selected finance workspace. Clear it
  // before paint on an A -> B session switch so B never inherits A's plan or a disabled CTA.
  useLayoutEffect(() => {
    if (subscriptionOwnerRef.current === billingUserId) return;
    subscriptionOwnerRef.current = billingUserId;
    billingRequestRef.current += 1;
    setSubscription(null); setWebLicence(null); setSalesWindow(null);
    setBillingBusy(false);
    setEmbeddedPayment(null); setPreparingCard(null);
    setQrPayment(null); qrAttempt.current++;
    setIsProPromoOpen(false);
  }, [billingUserId]);

  // Facebook ads (shared/ads.ts): an account made in the last 30 minutes is told once, when ad cookies are allowed.
  React.useEffect(() => {
    const user = session?.user;
    if (!user?.id || session?.isGuest) return;
    trackNewAccount({ id: user.id, created_at: user.created_at });
    // The campaign that brought a new account (shared/signupSource.ts), for the team's sign-ups list.
    void reportSignupSource({ id: user.id, created_at: user.created_at });
  }, [session?.user?.id, session?.user?.created_at, session?.isGuest]);

  // The free trial after signup (shared/trial.ts: 3 days for accounts created from 25 Oct 2569, 14 before), based on
  // the account's real creation date from Supabase Auth (not something the client can fake). No Stripe needed.
  const trialEndsAt = React.useMemo(() => {
    const createdAt = session?.user?.created_at;
    if (!createdAt || session?.isGuest) return null;
    return trialEndsOn(createdAt);
  }, [session?.user?.created_at, session?.isGuest]);
  const isAdminProRevoked = ['admin_revoked', 'admin_removed'].includes(subscription?.plan || '');
  const isInFreeTrial = !isAdminProRevoked && !!trialEndsAt && trialEndsAt.getTime() > Date.now();

  // Stripe subscription access follows verified webhook state; an admin grant stays active until revoked.
  const isPaidActive = !isAdminProRevoked && !!subscription && ['active', 'trialing'].includes(subscription.status) && (
    subscription.plan === 'admin_grant' ||
    (!!subscription.currentPeriodEnd && new Date(subscription.currentPeriodEnd).getTime() > Date.now())
  );
  // A subscription left behind (not renewing, no paid time) sells like none: card and QR again, not Stripe's page.
  const hasOpenStripeSubscription = Boolean(
    subscription?.hasSubscription
    && !['canceled', 'incomplete_expired'].includes(subscription.stripeStatus ?? '')
    && !leftBehindSubscription({ paid: isPaidActive, stripeStatus: subscription.stripeStatus, cancelAtPeriodEnd: subscription.cancelAtPeriodEnd }),
  );

  // Guest mode previews local Pro tools with sample data. Server-side Pro access
  // still requires a real account and is checked independently by the API.
  const isGuestProPreview = session?.isGuest === true;
  // Free / Plus / Pro (shared/plans.ts, owner 2026-11-15). A trial, an owner's grant and guest preview count as Pro.
  const planTier: PlanTier = isGuestProPreview || isInFreeTrial ? 'pro'
    : isPaidActive ? (subscription!.plan === 'admin_grant' ? 'pro' : paidTierOfPlan(subscription!.plan)) : 'free';
  const isPro = planTier === 'pro';
  const isPlus = planTier === 'plus';
  /** Whose limits the website uses: ซื้อขาด without a plan has Plus's (services/licence.ts limitTierForUser). */
  const limitTier: PlanTier = planTier === 'free' && webLicence === true ? 'plus' : planTier;
  // Who may add records, and who has LINE and เลขา (owner, 2027-01-02: shared/salesSystem.ts): read again at the moment the lock
  // starts, which the sale's clock renders.
  const licenceSale = useLicenceSale();
  const access = salesAccess({ tier: planTier, createdAt: session?.user?.created_at, licence: webLicence !== false, lock: salesLock });
  const addLocked = Boolean(session) && !session?.isGuest && !access.add;
  const addLockedRef = useRef(addLocked);
  addLockedRef.current = addLocked;
  const addingRefused = () => { if (!addLockedRef.current) return false; setSalesWindow('locked'); return true; };
  useEffect(() => { setSalesGate(addingRefused); return () => setSalesGate(() => false); }, []);
  const openAddJob = () => { if (!addingRefused()) setIsAddJobOpen(true); };
  const openImport = () => { if (!addingRefused()) setIsImportOpen(true); };
  /** Plus or Pro: เลขา on a paid allowance and the 08:00 reminders. */
  const hasPaidPlan = planTier !== 'free';
  // เลขากระรอก dresses for the plan everywhere in the app: Pro's suit, Plus's white shirt, Free the plain squirrel.
  useEffect(() => { setAssistantOutfit(planTier === 'free' ? null : planTier); }, [planTier]);
  // The bookkeeping workbook made from here is headed บัญชีของ <ชื่อ> and has the plan's tax tabs (labs/workbookOwner.ts).
  const ownerName = session && !session.isGuest ? nameOf(session.user?.user_metadata) : undefined;
  useEffect(() => { setWorkbookOwner({ name: ownerName, tier: limitTier }); }, [ownerName, limitTier]);
  // Phones: every page's summary card is the member card of the plan, as on การเงิน (owner, 2026-12-06; mobile.css reads it).
  useEffect(() => { document.documentElement.dataset.plan = planTier; return () => { delete document.documentElement.dataset.plan; }; }, [planTier]);
  useEffect(() => () => setAssistantOutfit(null), []);
  /** Whether this account has LINE and เลขา. */
  const lineOpen = access.assistant;
  /** A reminder without LINE is a web notification, which no month's count holds back. */
  const reminderTier: PlanTier = lineOpen ? planTier : 'pro';
  const paidBadge = isPlus ? 'PLUS' : 'PRO';
  // The plans menu asks free and trial accounts to upgrade; paying members see the plan's name (owner, 2026-10-28).
  const navLabelKey = (item: { key: string; labelKey: string }) => (item.key === 'plans' && isPaidActive ? 'nav.plansMember' : item.labelKey);
  // The floating squirrel follows Pro accounts to every page but the chat itself (and steps aside for เมนู on phones).
  const [assistantTransport, setAssistantTransport] = useState<AssistantTransport | undefined>(undefined);
  // Pro that has ended keeps เลขา while tokens are left from its last month (owner, 2026-10-28): the server says so
  // (plan 'lapsed'); every other Pro feature stays off.
  const proEnded = !hasPaidPlan && !isAdminProRevoked && Boolean(subscription?.currentPeriodEnd) && subscription?.plan !== 'admin_grant'
    && new Date(subscription!.currentPeriodEnd!).getTime() <= Date.now();
  // Friends the owner gave trial tokens (2026-11-04) chat too, without Pro: the server says so (plan 'trial').
  const assistantLapsed = assistantTransport?.plan === 'lapsed' || assistantTransport?.plan === 'trial';
  // เลขากระรอก is open to this account on this screen: the arrival after a payment and the renewal card wait for this.
  const buddyAvailable = (hasPaidPlan || assistantLapsed) && !assistantFollowing && activeTab !== 'assistant' && isPhaseOneFeatureAvailable('assistant', fullFeatureAccess) && !(isPhone && isMobileMenuOpen);
  // The corner squirrel itself is not over หน้าแรก / การเงิน on phones (owner, 2026-12-06: "เอาออกได้เลย"); there เลขา is
  // the ask box in the header. The arrival still plays there.
  const showBuddy = buddyAvailable && !(isPhone && activeTab === 'dashboard');
  // The post-payment guide: every screen (phones since 2026-10-29), a paying (or trial) account of its own, not a team's
  // books or the guest view; it steps aside while the phone menu is open.
  const showProGuide = !(isPhone && isMobileMenuOpen) && isPro && !isGuestProPreview && Boolean(session) && !session?.isGuest && !financeGroupId && isPhaseOneFeatureAvailable('assistant', fullFeatureAccess);
  const issuerSaved = React.useCallback(() => {
    try {
      const profile = JSON.parse(privateCache.getItem(`cashflow_issuer_${financeOwner}`) || 'null') as { name?: unknown } | null;
      return Boolean(profile && typeof profile.name === 'string' && profile.name.trim());
    } catch { return false; }
  }, [financeOwner]);
  // "สรุปวันนี้" for เลขา's panel (pkg77): computers and iPads, the personal account, worked out on this device from the
  // data already loaded (documents from the documents page's own cache, when it has one). No request, no AI.
  const briefingDay = nowInBangkok().toISOString().slice(0, 10);
  const briefing = useMemo(() => {
    // The floating window, and the full chat on computers too (owner, 2026-10-27: the full chat like the window).
    if (isPhone || !(showBuddy || activeTab === 'assistant') || financeGroupId || !session || session.isGuest) return null;
    let invoices: Invoice[] | undefined;
    try { const saved = privateCache.getItem(`cashflow_invoices_${financeOwner}`); invoices = saved ? JSON.parse(saved) as Invoice[] : undefined; } catch { invoices = undefined; }
    const cashNow = settings.cashOpening ? currentCash(settings.cashOpening, jobs, expenses).balance : null;
    return buildBriefing({ jobs, expenses, invoices, monthlyExpense: settings.monthlyExpense, fixedExpenseItems: settings.fixedExpenseItems, cashNow });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPhone, showBuddy, activeTab, financeGroupId, session?.user?.id, session?.isGuest, financeOwner, jobs, expenses, settings.cashOpening, settings.monthlyExpense, settings.fixedExpenseItems, briefingDay]);
  // เลขากระรอก goes live once /api/assistant is switched on for this account (AI_ENABLED on the server); until then
  // the chat and the floating squirrel keep their labelled sample answers. Personal workspace only for now, and only
  // accounts that can see เลขา at all ask (no extra request for everyone else).
  const assistantUserId = session && !session.isGuest && (hasPaidPlan || proEnded) && isPhaseOneFeatureAvailable('assistant', fullFeatureAccess) ? session.user.id : null;
  // Every personal account asks once whether เลขา is on for it: the owner can give an account trial tokens without Pro
  // (backend/src/ai/testers.ts, 2026-11-04); everyone else gets plan 'none' and keeps the chat's try mode.
  const assistantCheckId = session && !session.isGuest && isPhaseOneFeatureAvailable('assistant', fullFeatureAccess) ? session.user.id : null;
  useEffect(() => {
    setBillUsage(null);
    if (activeTab !== 'plans' || !assistantCheckId || financeGroupId) return;
    const controller = new AbortController();
    void import('../features/assistant/assistantApi').then(({ readAssistantStatus }) => readAssistantStatus(assistantCheckId, controller.signal, true))
      .then(status => { if (!controller.signal.aborted) setBillUsage(status.bills ?? null); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [activeTab, assistantCheckId, financeGroupId]);
  // Why the real เลขา is not on for this account, shown to system admins under the chat (never to members).
  const [assistantNote, setAssistantNote] = useState<string | null>(null);
  // The real notifications thread, for every account that sees the chat (it does not need the AI).
  const [lineInbox, setLineInbox] = useState<LineInboxApi | undefined>(undefined);
  useEffect(() => {
    setLineInbox(undefined);
    if (!assistantUserId || financeGroupId) return;
    let live = true;
    import('../features/assistant/lineInbox').then(({ createLineInbox }) => {
      if (live) setLineInbox(createLineInbox({ account: assistantUserId, onChanged: () => assistantAppliedRef.current() }));
    }).catch(() => { /* the sample thread stays */ });
    return () => { live = false; };
  }, [assistantUserId, financeGroupId]);
  const assistantAppliedRef = useRef<() => void>(() => {});
  assistantAppliedRef.current = () => { void loadCloudData(session?.user?.email || ''); };
  // While the check below runs, เลขา waits instead of answering with sample data (owner, 2026-10-27: the window "ไม่รู้
  // เรื่อง" while the full chat answered; a slow check had left the window on the sample answers).
  const [assistantChecking, setAssistantChecking] = useState(false);
  useEffect(() => {
    setAssistantTransport(undefined);
    setAssistantNote(null);
    setAssistantChecking(false);
    if (!assistantCheckId) return;
    // An account without Pro asks quietly, once: no waiting state, no retries, no note; only trial tokens the owner gave
    // (plan 'trial') turn its chat on. Pro accounts keep the full check below.
    const quiet = !assistantUserId;
    if (financeGroupId) { if (!quiet) setAssistantNote(tr("กำลังดูบัญชีกลุ่ม เลขากระรอกใช้ได้กับบัญชีส่วนตัวเท่านั้น")); return; }
    const controller = new AbortController();
    let retry = 0;
    let connected = false;
    let lastQuiet = Date.now();
    if (!quiet) setAssistantChecking(true);
    // Loaded on demand so the sample data and the chat code stay out of the first page load.
    const check = (attempt: number) => import('../features/assistant/assistantApi').then(async ({ readAssistantStatus, createLiveTransport }) => {
      const status = await readAssistantStatus(assistantCheckId, controller.signal);
      if (controller.signal.aborted) return;
      setAssistantChecking(false);
      if (quiet && !(status.enabled && status.plan === 'trial')) return;
      connected = true;
      if (!status.enabled || status.plan === 'none') {
        setAssistantNote(status.plan === 'none' ? tr("บัญชีนี้ไม่มีสิทธิ์ Pro") : status.plan === 'admin' ? tr("เซิร์ฟเวอร์ยังปิด AI อยู่ (AI_ENABLED)") : tr("ตอนนี้เปิด AI ให้แอดมินระบบเท่านั้น"));
        return;
      }
      setAssistantTransport(createLiveTransport({ account: assistantCheckId, status, instant: false, onApplied: () => assistantAppliedRef.current() }));
    }).catch(error => {
      if (controller.signal.aborted || quiet) return;
      // A slow or failed check is tried again a few times; after that the sample chat stays, and admins see why.
      if (attempt < 3) { retry = window.setTimeout(() => { void check(attempt + 1); }, [3000, 10000, 30000][attempt]); return; }
      setAssistantChecking(false);
      setAssistantNote((error as Error)?.message || tr("เชื่อมต่อเลขากระรอกไม่ได้"));
    });
    void check(0);
    // Tokens the owner gives while this app is open (owner, 2026-11-04: "ทำไมคนที่กูโอนโทเค็นให้ถึงยังใช้ไม่ได้"): an account
    // without Pro asks again when it comes back to the app, at most once a minute, until เลขา is on for it.
    const askAgain = () => {
      if (!quiet || connected || document.hidden || controller.signal.aborted || Date.now() - lastQuiet < 60_000) return;
      lastQuiet = Date.now();
      void check(0);
    };
    document.addEventListener('visibilitychange', askAgain);
    window.addEventListener('focus', askAgain);
    return () => {
      controller.abort(); window.clearTimeout(retry);
      document.removeEventListener('visibilitychange', askAgain);
      window.removeEventListener('focus', askAgain);
    };
  }, [assistantCheckId, assistantUserId, financeGroupId]);
  const [birthOpen, setBirthOpen] = useState(false);
  // The member card any time (Settings) and an event round number not seen yet (owner, 2026-12-05; shared/memberRound.ts).
  const [memberScene, setMemberScene] = useState<{ mode: 'card' | 'round'; tier: 'plus' | 'pro'; info?: MemberInfo } | null>(null);
  const roundChecked = useRef<string | null>(null);
  // The arrival opened by a payment shows "ชำระเงินสำเร็จ" with its tick first; the team's preview does not.
  const [birthPaid, setBirthPaid] = useState(false);
  // Welcome Onboarding V1 (owner brief, 2026-10-28): the four questions after the first sign-in of a new account, once
  // its own settings have loaded (so an answered account never sees it flash); and from Settings to change the answers.
  const [onboardingEdit, setOnboardingEdit] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(false);

  // Light and dark by the clock or by hand (owner, 2026-10-30; shared/themeSchedule.ts). The account's own settings hold
  // the choice for every device; the device keeps a copy for a quick start and for a group workspace (whose settings are
  // the group's). Accounts from before keep 18:00 / 06:00; a new account stays light until it chooses and gets the
  // evening tip once. A change by the sun / moon button holds until the next switch (automatic) or becomes the choice.
  const personalSettings = Boolean(session?.user?.id && !session.isGuest && !financeGroupId);
  const accountLoaded = Boolean(session?.user?.id) && cloudSyncStatus === 'synced' && loadedFinanceOwner === financeOwner;
  const copyText = async (text: string, title: string) => {
    try { await navigator.clipboard.writeText(text); fireMascot({ mood: 'happy', title, message: text }); }
    catch { fireMascot({ mood: 'alert', tone: 'error', title: tr("คัดลอกไม่สำเร็จ"), message: text }); }
  };
  const accountThemePref = personalSettings && accountLoaded ? readThemePreference(settings.theme) : null;
  const [localThemePref, setLocalThemePref] = useState<ThemePreference | null>(() => {
    try { return readThemePreference(JSON.parse(localStorage.getItem(THEME_PREF_KEY) || 'null')); } catch { return null; }
  });
  const savedThemePref = accountThemePref ?? localThemePref;
  // Before the account is known, a device that has followed the clock before keeps doing so; a fresh one waits (a new
  // account signing up at night is not turned dark).
  const [deviceFollowedClock] = useState(() => { try { return localStorage.getItem(THEME_PERIOD_KEY) !== null; } catch { return false; } });
  const themeAccount = session?.user && !session.isGuest ? { createdAt: session.user.created_at } : null;
  const themePref = effectiveThemePreference(savedThemePref, themeAccount);
  const themeForced = savedThemePref && savedThemePref.mode !== 'auto' ? savedThemePref.mode : null;
  const themeFollowsClock = !themeForced && themePref.mode === 'auto' && (savedThemePref !== null || themeAccount !== null || deviceFollowedClock || session?.isGuest === true);
  useEffect(() => {
    if (themeForced) { setDarkMode(themeForced === 'dark'); return; }
    if (!themeFollowsClock) return;
    const clock = { darkFrom: themePref.darkFrom, lightFrom: themePref.lightFrom };
    const apply = () => {
      const now = new Date();
      const period = schedulePeriod(clock, now);
      let last: string | null = null;
      try { last = localStorage.getItem(THEME_PERIOD_KEY); } catch { /* storage blocked: follow the clock */ }
      if (last !== period) {
        try { localStorage.setItem(THEME_PERIOD_KEY, period); } catch { /* storage blocked */ }
        setDarkMode(scheduleIsDark(clock, now));
      }
    };
    apply();
    const interval = setInterval(apply, 60 * 1000);
    document.addEventListener('visibilitychange', apply);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', apply); };
  }, [themeForced, themeFollowsClock, themePref.darkFrom, themePref.lightFrom]);
  // The account's choice, kept on the device too.
  const accountThemeRaw = accountThemePref ? JSON.stringify(accountThemePref) : null;
  useEffect(() => {
    if (!accountThemeRaw) return;
    try { if (localStorage.getItem(THEME_PREF_KEY) !== accountThemeRaw) localStorage.setItem(THEME_PREF_KEY, accountThemeRaw); } catch { /* storage blocked */ }
    setLocalThemePref(current => (current && JSON.stringify(current) === accountThemeRaw ? current : readThemePreference(JSON.parse(accountThemeRaw))));
  }, [accountThemeRaw]);
  const saveThemePref = (next: ThemePreference) => {
    try { localStorage.setItem(THEME_PREF_KEY, JSON.stringify(next)); localStorage.removeItem(THEME_PERIOD_KEY); } catch { /* storage blocked */ }
    setLocalThemePref(next);
    if (personalSettings && accountLoaded) handleUpdateSettings({ ...settings, theme: next });
  };
  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    if (themeForced) saveThemePref({ ...themePref, mode: next ? 'dark' : 'light' });
  };
  const [buddyArrival, setBuddyArrival] = useState(0);
  // Which plan was just paid for: the arrival's tick says "เปิดสิทธิ์ Plus" or "เปิดสิทธิ์ Pro" (owner, 2026-12-05).
  const [birthTier, setBirthTier] = useState<PaidTier>('pro');
  const paidTierRef = useRef<PaidTier>('pro');
  // Only right after paying: set when the server confirms the payment, and played at once (owner, 2026-10-29: no
  // "สมัครสมาชิกสำเร็จ!" message in between). Ordinary visits, the trial and renewals never play it.
  const birthAfterPayRef = useRef(false);
  // The team's preview (เลขากระรอก ⋯ → ดูตอนน้องเกิดอีกครั้ง) and the tests open it with ?hello=krarok.
  const birthPreviewRef = useRef(false);
  // After the arrival that follows a payment (or the team's preview), the four-step "เริ่มใช้ Pro" guide opens beside
  // the corner squirrel (owner, 2026-10-29); ?guide=pro opens it on its own for the team and the tests.
  const birthGuideRef = useRef(false);
  // The admin preview from ตั้งค่า (owner, 2026-11-03): the paid arrival, then the guide as a practice run.
  const birthPracticeRef = useRef(false);
  const [proGuideStart, setProGuideStart] = useState(0);
  // The team's practice run of the same guide (เลขากระรอก ⋯ → ดูคู่มือเริ่มใช้ Pro อีกครั้ง; owner, 2026-11-03: "ใช้ซ้ำได้").
  const [proGuidePractice, setProGuidePractice] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('guide') !== 'pro') return;
    params.delete('guide');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
    setProGuideStart(value => value + 1);
  }, []);
  useEffect(() => {
    if (!buddyAvailable || birthOpen) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('hello') === 'krarok') {
      params.delete('hello');
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
      birthPreviewRef.current = true;
    }
    if (!birthPreviewRef.current) return;
    // On a fresh load the opening logo still shows (splash.ts); the squirrel waits until it has gone.
    let timer: number | undefined;
    const started = Date.now();
    const play = () => {
      if (document.getElementById('app-splash') && Date.now() - started < 5000) { timer = window.setTimeout(play, 120); return; }
      birthPreviewRef.current = false;
      birthGuideRef.current = true;
      setBirthOpen(true);
    };
    play();
    return () => window.clearTimeout(timer);
  }, [buddyAvailable, birthOpen]);
  const finishBirth = React.useCallback(() => {
    setBirthOpen(false);
    setBuddyArrival(value => value + 1);
    if (birthGuideRef.current) { birthGuideRef.current = false; setProGuideStart(value => value + 1); }
    if (birthPracticeRef.current) { birthPracticeRef.current = false; setProGuidePractice(value => value + 1); }
  }, []);

  // 🌰 Global Month Exploration (สำรวจฤดูกาลเก็บเกี่ยว)
  const currentMonthKey = React.useMemo(() => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0');
  }, []);

  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthKey);
  // The dashboard's own period (header picker). Kept apart from selectedMonthKey, which other
  // pages read without showing any month control of their own.
  const [dashboardMonthKey, setDashboardMonthKey] = useState<string>(currentMonthKey);

  const availableMonthKeys = React.useMemo(() => {
    const keys = new Set<string>();
    const today = new Date();
    for (let i = -12; i <= 6; i++) {
      const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      keys.add(`${y}-${m}`);
    }
    jobs.forEach(j => {
      const dateKey = j.payDate || j.postDate;
      if (dateKey) {
        keys.add(getMonthKey(dateKey));
      }
    });
    return Array.from(keys).sort();
  }, [jobs]);

  useEffect(() => {
    if (!availableMonthKeys.includes(selectedMonthKey)) {
      setSelectedMonthKey(currentMonthKey);
    }
  }, [availableMonthKeys, selectedMonthKey, currentMonthKey]);

  // เปิดการต่ออายุอีกครั้ง (owner, 2026-12-08): renewal turned off while paid time runs is turned back on; nothing is charged now.
  const handleResumeRenewal = async () => {
    if (billingBusy || !session?.user) return;
    const userId = session.user.id;
    setBillingBusy(true);
    try {
      await apiJson('/api/billing', { method: 'POST', headers: { 'X-Account-ID': userId }, body: JSON.stringify({ action: 'resume_auto_renewal' }) });
      const state = await apiJson<any>('/api/billing', { headers: { 'X-Account-ID': userId } });
      if (billingUserRef.current !== userId) return;
      setSubscription(billingSubscription(state.subscription, false));
      triggerAlert(tr("เปิดการต่ออายุแล้ว"), tr("ระบบจะต่ออายุและตัดเงินเมื่อครบรอบที่ชำระแล้ว"));
    } catch (error: any) { if (billingUserRef.current === userId) triggerAlert(tr("ยังเปิดการต่ออายุไม่สำเร็จ"), formatError(error)); }
    finally { if (billingUserRef.current === userId) setBillingBusy(false); }
  };

  // Format generic error helper
  const formatError = (err: any): string => {
    if (!err) return 'Unknown error';
    if (typeof err === 'string') return err;
    return err.message || JSON.stringify(err);
  };

  const handleStopRenewal = async () => {
    if (billingBusy || !session?.user) return;
    const userId = session.user.id;
    setBillingBusy(true);
    try {
      await apiJson('/api/billing', { method: 'POST', headers: { 'X-Account-ID': userId }, body: JSON.stringify({ action: 'stop_auto_renewal' }) });
      const state = await apiJson<any>('/api/billing', { headers: { 'X-Account-ID': userId } });
      if (billingUserRef.current !== userId) return;
      setSubscription(billingSubscription(state.subscription, false));
      // Only an account with paid time hears that its Pro runs on (owner, 2026-12-08: "ทั้งบัญชีนี้ไม่มีโปรเลย").
      triggerAlert(tr("ปิดการต่ออายุแล้ว"), isPaidActive ? tr("สิทธิ์ Pro ยังใช้ได้ถึงวันหมดอายุของรอบที่ชำระแล้ว") : tr("ระบบจะไม่ตัดเงินจากบัตรอัตโนมัติอีก"));
    } catch (error: any) { if (billingUserRef.current === userId) triggerAlert(tr("ยังปิดการต่ออายุไม่สำเร็จ"), formatError(error)); }
    finally { if (billingUserRef.current === userId) setBillingBusy(false); }
  };

  const handleUpgrade = async (requestedMethod?: unknown, period: CheckoutPeriod = 'month', options: Pick<CardOptions, 'autoRenew' | 'saveCard'> = { autoRenew: true, saveCard: true }, quietError = false, tier: CheckoutTier = 'pro') => {
    // ซื้อขาด is paid once: nothing renews and no card is kept (owner, 2027-01-02).
    if (tier === LICENCE_TIER) { period = LICENCE_PERIOD; options = { autoRenew: false, saveCard: false }; }
    const paymentMethod = requestedMethod === 'promptpay' ? 'promptpay' : 'card';
    const currentUser = session?.user;
    if (session?.isGuest) {
      void handleSignOut();
      return;
    }
    if (!currentUser) {
      triggerAlert(tr("ต้องสมัครสมาชิกก่อนครับ"), tr("กรุณาสมัครบัญชีจริงด้วยอีเมล (ไม่ใช่โหมดทดลองใช้งานฟรี) ก่อนอัปเกรดเป็นสมาชิกรายเดือนครับ"));
      return;
    }

    if (subscription?.plan === 'admin_grant') {
      triggerAlert(tr("บัญชีนี้เป็น Pro อยู่แล้ว"), tr("คุณได้รับสิทธิ์ Pro จากผู้ดูแล จึงยังไม่ต้องสมัคร"));
      return;
    }
    if (billingBusy) return;
    setBillingBusy(true);
    if (paymentMethod === 'card' && !hasOpenStripeSubscription) {
      if (!embeddedPayment) setPreparingCard({ period, tier });
      void import('@stripe/stripe-js').catch(() => { /* The form retries a failed SDK load. */ });
    }
    const attempt = ++qrAttempt.current;
    if (paymentMethod === 'promptpay' && !hasOpenStripeSubscription) setQrPayment({ period, tier, checkout: null, status: 'loading' });
    try {
      const userId = currentUser.id;
      const result = await apiJson<EmbeddedPayment & DirectQrPayment & { url?: string; destination: 'qr' | 'embedded' | 'paid_pending' | 'portal' }>('/api/billing', {
        method: 'POST',
        headers: { 'X-Account-ID': userId },
        // Delinquent/nonterminal subscribers must be able to reach Portal even
        // when app entitlement or Checkout catalog validation is unavailable.
        body: JSON.stringify({ action: hasOpenStripeSubscription
          ? 'portal'
          : paymentMethod === 'promptpay' ? 'promptpay_checkout' : 'checkout', ...(hasOpenStripeSubscription ? {} : { period, ...(tier === 'pro' ? {} : { tier }), ...(paymentMethod === 'card' ? { ...options, consentVersion: CARD_CONSENT_VERSION } : {}) }) }),
      });
      if (billingUserRef.current !== userId) return;
      if (qrAttempt.current !== attempt) { setBillingBusy(false); return false; }
      setPreparingCard(null);
      if (result.destination === 'qr') {
        const expected = checkoutParts(tier, period);
        const image = new URL(result.qrImage);
        // Either date's price for this period (a QR made just before 1 Dec 2569 keeps its amount).
        if (result.period !== period || result.months !== expected.months || (result.tier ?? 'pro') !== tier || !checkoutPartsForCharge(tier, expected.months, result.amount / 100)
          || !result.orderId || image.protocol !== 'https:' || !image.hostname.endsWith('.stripe.com')) throw new Error(tr("ข้อมูล QR ไม่ตรงกับแพ็กเกจที่เลือก"));
        markCheckoutPending(userId, tier); setBillingPollVersion(version => version + 1);
        if (qrAttempt.current === attempt) setQrPayment({ period, tier, checkout: result, status: 'pending' });
        setBillingBusy(false); return;
      }
      if (result.destination === 'paid_pending') {
        if (qrAttempt.current === attempt) setQrPayment(null);
        markCheckoutPending(userId, tier);
        setBillingPollVersion(version => version + 1);
        setBillingBusy(false);
        return;
      }
      if (result.destination === 'embedded') {
        if (qrAttempt.current === attempt) setQrPayment(null);
        if (!result.clientSecret || !result.publishableKey || !result.expiresAt || !result.amount)
          throw new Error(tr("ข้อมูลการชำระเงินไม่ครบถ้วน"));
        markCheckoutPending(userId, tier);
        setBillingPollVersion(version => version + 1);
        setEmbeddedPayment({ ...result, tier: result.tier ?? tier });
        setBillingBusy(false);
        return true;
      }
      const target = new URL(result.url || '');
      if (result.destination !== 'portal' || target.protocol !== 'https:' || !target.hostname.endsWith('.stripe.com'))
        throw new Error(tr("ปลายทางจัดการสมาชิกไม่ถูกต้อง"));
      window.location.assign(target.toString());
    } catch (error: any) {
      if (billingUserRef.current !== currentUser.id) return;
      if (qrAttempt.current === attempt) setPreparingCard(null);
      setBillingBusy(false);
      if (paymentMethod === 'promptpay') {
        if (qrAttempt.current === attempt) setQrPayment({ period, tier, checkout: null, status: 'loading', error: formatError(error) });
      } else if (!quietError && qrAttempt.current === attempt) triggerAlert(tr("เปิดหน้าชำระเงินไม่สำเร็จ"), formatError(error));
      return false;
    }
  };

  // The QR dialog never grants Pro. It polls this owner's canonical payment and
  // the existing subscription poller waits for the server's verified entitlement.
  const qrOrderId = qrPayment?.checkout?.orderId;
  useEffect(() => {
    if (!qrOrderId || !billingUserId) return;
    let canceled = false; let timer: number | undefined;
    const poll = async () => {
      try {
        const result = await apiJson<{paymentStatus: 'pending' | 'paid' | 'expired'}>(`/api/billing?order_id=${encodeURIComponent(qrOrderId)}`, { headers: { 'X-Account-ID': billingUserId } });
        if (canceled) return;
        setQrPayment(previous => previous?.checkout?.orderId === qrOrderId ? { ...previous, status: result.paymentStatus } : previous);
        if (result.paymentStatus === 'paid') { setBillingPollVersion(v => v + 1); return; }
        if (result.paymentStatus === 'expired') return;
      } catch { /* Temporary connection failures must not imply a successful payment. */ }
      if (!canceled) timer = window.setTimeout(poll, 5000);
    };
    void poll();
    return () => { canceled = true; window.clearTimeout(timer); };
  }, [qrOrderId, billingUserId]);

  const handleEmbeddedComplete = React.useCallback(() => {
    const userId = billingUserRef.current;
    if (!userId) return;
    markCheckoutPending(userId);
    setBillingPollVersion(version => version + 1);
  }, []);

  // Handle redirect back from Stripe Checkout
  useEffect(() => {
    const userId = billingUserId;
    if (!userId) return;
    const params = new URLSearchParams(window.location.search);
    const checkoutResult = params.get('checkout');
    const updateCheckoutQuery = (removeResult: boolean) => {
      const url = new URL(window.location.href);
      url.searchParams.delete('session_id');
      if (removeResult) url.searchParams.delete('checkout');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    };

    if (checkoutResult === 'cancel' || checkoutResult === 'promptpay-cancel') {
      clearCheckoutPending();
      updateCheckoutQuery(true);
      return;
    }
    if (checkoutResult && !['success', 'promptpay-success'].includes(checkoutResult)) {
      updateCheckoutQuery(true);
      return;
    }

    let pendingOwner = checkoutPendingOwner();
    if (checkoutResult === 'success' || checkoutResult === 'promptpay-success') {
      // Keep the harmless success marker until webhook-backed state is confirmed. The Stripe
      // session id itself is unnecessary in browser history after the redirect.
      updateCheckoutQuery(false);
      if (!pendingOwner) {
        // Backward-compatible fallback for a Checkout opened before this marker shipped.
        markCheckoutPending(userId);
        pendingOwner = userId;
      }
    }
    if (pendingOwner !== userId) return;

    setBillingBusy(false);
    const controller = new AbortController();
    let cancelled = false;
    let timeout: number | undefined;
    let finishWait: (() => void) | null = null;
    const wait = (delay: number) => new Promise<void>(resolve => {
      finishWait = resolve;
      timeout = window.setTimeout(() => {
        timeout = undefined;
        finishWait = null;
        resolve();
      }, delay);
    });

    void (async () => {
      let attempt = 0;
      let pendingAlertShown = false;
      while (!cancelled && billingUserRef.current === userId) {
        const request = ++billingRequestRef.current;
        try {
          const result = await apiJson<any>('/api/billing', {
            signal: controller.signal,
            headers: { 'X-Account-ID': userId },
          });
          if (cancelled || billingUserRef.current !== userId) return;
          if (request === billingRequestRef.current) {
            const nextSubscription = billingSubscription(result.subscription, true);
            setSubscription(nextSubscription);
            if (typeof result.licence === 'boolean') setWebLicence(result.licence);
            // ซื้อขาด: paid once the server says the account has it. No plan starts, so there is no arrival to play.
            if (waitingForLicence()) {
              if (result.licence === true) {
                clearCheckoutPending(userId);
                setEmbeddedPayment(null);
                setQrPayment(null); qrAttempt.current++;
                updateCheckoutQuery(true);
                setSalesWindow(null);
                triggerAlert(tr("ซื้อขาดเรียบร้อยแล้ว"), tr("บัญชีนี้ใช้ Krarok บนเว็บได้ตลอด ไม่ต้องชำระเพิ่ม"));
                return;
              }
            } else if (isConfirmedCheckoutSubscription(nextSubscription)) {
              clearCheckoutPending(userId);
              setEmbeddedPayment(null);
              setQrPayment(null); qrAttempt.current++;
              updateCheckoutQuery(true);
              // Owner, 2026-10-29: no "สมัครสมาชิกสำเร็จ!" message after paying; the squirrel walks out of its door at once
              // (the arrival effect below). A "still checking" note that is open closes first. Only when the arrival cannot
              // play here (an account or screen without the corner squirrel) does the message come, after a moment.
              birthAfterPayRef.current = true;
              paidTierRef.current = nextSubscription.plan === 'admin_grant' ? 'pro' : paidTierOfPlan(nextSubscription.plan);
              // Facebook ads (shared/ads.ts): a plan paid here, once ad cookies are allowed; the server checks it is paid.
              if (nextSubscription.plan !== 'admin_grant') void trackAdEvent('Subscribe', userId, paidTierRef.current);
              if (pendingAlertShown) setDialog(prev => ({ ...prev, isOpen: false }));
              window.setTimeout(() => {
                if (birthAfterPayRef.current && billingUserRef.current === userId) triggerAlert(tr("สมัครสมาชิกสำเร็จ!"), paidTierRef.current === 'plus' ? tr("เปิดสิทธิ์ Plus ให้บัญชีนี้แล้ว ขอบคุณที่สนับสนุน Krarok นะครับ!") : tr("เปิดสิทธิ์ Pro ให้บัญชีนี้แล้ว ขอบคุณที่สนับสนุน Krarok นะครับ!"));
              }, 2500);
              return;
            }
          }
        } catch (error: any) {
          if (cancelled || error?.name === 'AbortError' || billingUserRef.current !== userId) return;
          // Stripe retries failed webhook deliveries; keep polling at the bounded cadence below.
        }

        if (!pendingAlertShown && ['success', 'promptpay-success'].includes(checkoutResult || '')
          && attempt >= 5 && billingUserRef.current === userId) {
          pendingAlertShown = true;
          triggerAlert(tr("รับข้อมูลการชำระเงินแล้ว"), tr("กำลังตรวจสอบยอดชำระ ระบบจะเปิดสิทธิ์ให้อัตโนมัติเมื่อยืนยันสำเร็จ"));
        }
        const delay = attempt < 9 ? 1000 : attempt < 19 ? 5000 : 15000;
        attempt += 1;
        await wait(delay);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (timeout !== undefined) window.clearTimeout(timeout);
      finishWait?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billingUserId, billingPollVersion]);

  // Domain state stays in the UI; persistence is handled by the cloud service.
  const cloudReadyRef = useRef<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  // The account's records as the server has them, into the screens (the first load, and each live refresh).
  const applyCloudRecords = (data: any, user: { email?: string | null; created_at?: string }) => {
    setJobsAsRead(cleanJobs(data.jobs || [])); setGoals(data.goals || []); setExpenses(data.expenses || []);
    const loadedSettings = data.settings || defaultSettings;
    setSettings(financeGroupId
      ? { ...loadedSettings, profileSetupCompleted: true }
      : normalizeProfileSetupSettings(loadedSettings, user.created_at));
    setStatuses(data.statuses ? cleanStatuses(data.statuses) : [{id:'done',label:'จ่ายเงินครบแล้ว',behavior:'done'},{id:'partial',label:'มัดจำแล้ว',behavior:'partial'},{id:'installment',label:'แบ่งชำระเป็นงวด',behavior:'partial'},{id:'pending',label:'ยังไม่จ่าย',behavior:'pending'}]);
    setJobTypes(data.job_types ? cleanJobTypes(data.job_types) : DEFAULT_JOB_TYPES);
    setNotifSettings({ enabled: true, alertEmail: user.email || '', serviceType: 'mailto', emailjsServiceId: '', emailjsTemplateId: '', emailjsPublicKey: '', pendingQueue: [], ...data.notif_settings });
    if(!financeGroupId)setUserAvatar(data.avatar_data_url || '');
  };
  const loadCloudData = async (_email: string) => {
    const user = sessionRef.current?.user;
    if (!user || sessionRef.current?.isGuest) return false;
    const owner=financeOwnerRef.current;
    const request=++loadRequestRef.current;
    const billingRequest=++billingRequestRef.current;
    cloudReadyRef.current = null;
    setCloudSyncStatus('pending');
    try {
      const result = await readCloud(owner);
      if (sessionRef.current?.user?.id !== user.id || financeOwnerRef.current!==owner || request!==loadRequestRef.current) return false;
      applyCloudRecords(result.snapshot, user);
      const data = result.snapshot;
      if (billingUserRef.current === user.id && billingRequest === billingRequestRef.current) {
        setSubscription(billingSubscription(result.subscription, true));
      }
      // The server's plan switches, whatever a billing poll is doing meanwhile.
      if (billingUserRef.current === user.id) {
        setFreeMonthlyTokens(Number.isInteger(result.free_monthly_tokens) && result.free_monthly_tokens > 0 ? result.free_monthly_tokens : 0);
        if (typeof result.web_licence === 'boolean') setWebLicence(result.web_licence);
        setSalesLock(result.sales_lock === true);
        setLicenceReady(result.licence_ready === true);
      }
      cloudReadyRef.current = owner;
      financeConflictRef.current=false;setLoadedFinanceOwner(owner);
      setLastCloudError(null); setCloudSyncStatus('synced'); return true;
    } catch (error: any) {
      if (sessionRef.current?.user?.id === user.id && financeOwnerRef.current===owner && request===loadRequestRef.current) { setLastCloudError(formatError(error)); setCloudSyncStatus('failed'); }
      return false;
    }
  };
  const saveCloudData = async (email: string, payload: any) => {
    const user = sessionRef.current?.user;
    const owner=financeOwner;
    const pendingImport = importSaveRef.current;
    const settleImport = (outcome: SaveOutcome) => {
      if (!pendingImport || importSaveRef.current !== pendingImport || !carriesBatch(payload, pendingImport.batchId)) return;
      importSaveRef.current = null;
      pendingImport.resolve(outcome);
    };
    if (!user || sessionRef.current?.isGuest || user.email !== email || financeOwnerRef.current!==owner || cloudReadyRef.current !== owner) {
      settleImport(sessionRef.current?.isGuest ? { state: 'local' } : { state: 'failed', error: tr("ยังบันทึกขึ้นระบบไม่ได้ กรุณาโหลดข้อมูลล่าสุดแล้วลองอีกครั้ง") });
      return;
    }
    try {
      await saveAppCloud(owner, payload);
      settleImport({ state: 'saved' });
      if (sessionRef.current?.user?.id === user.id && financeOwnerRef.current===owner) { setLastCloudError(null); setCloudSyncStatus('synced'); }
    } catch (error: any) {
      settleImport({ state: 'failed', error: formatError(error) });
      if (sessionRef.current?.user?.id !== user.id || financeOwnerRef.current!==owner) return;
      if (error.status === 409) {cloudReadyRef.current = null;financeConflictRef.current=true;}
      // The server's word on the lock, when this page still believed the account could add.
      if (error.code === LOCKED_CODE) { setWebLicence(false); setSalesWindow('locked'); }
      setLastCloudError(formatError(error)); setCloudSyncStatus('failed');
      fireMascot({ mood: 'alert', tone: 'error', title: tr("บันทึกข้อมูลไม่สำเร็จ"), message: tr("{0} ข้อมูลยังอยู่ในหน้านี้ กรุณาสำรองข้อมูลก่อนโหลดหน้าใหม่หรือปิดหน้าเว็บ", formatError(error)), duration: 9000 });
    }
  };

  const switchFinance = async (groupId?:string,name?:string,updateUrl = true) => {
    if (groupId && !fullFeatureAccess) return;
    if(switchingFinanceRef.current || groupId===financeGroupId || !session?.user?.id)return;
    switchingFinanceRef.current=true;
    setSwitchingFinance(true);
    try {
      if(cloudReadyRef.current===financeOwner) {
        await flushCloud(financeOwner);
        await saveAppCloud(financeOwner,{jobs,expenses,goals,settings,statuses,jobTypes,notifSettings});
      } else if(financeConflictRef.current) {
        throw new Error(tr("กรุณาสำรองข้อมูลและโหลดข้อมูลล่าสุดก่อนเปลี่ยนบัญชี"));
      }
      assertFinanceWorkspace(financeOwner);
      cloudReadyRef.current=null;
      clearCloud();privateCache.clear();
      const next=financeKey(session.user.id,groupId);
      financeOwnerRef.current=next;setFinanceWorkspace(next);
      setFinanceSelection({account:session.user.id,groupId,name});
      const currentRouteContext = routeContext;
      if (updateUrl && currentRouteContext && currentRouteContext.userId === session.user.id) {
        const personalSlug = personalWorkspaceSlug(currentRouteContext.profile);
        let selectedGroup = groupId ? currentRouteContext.groups.find(group => group.id === groupId) : undefined;
        let routeGroups = currentRouteContext.groups;
        if (groupId && !selectedGroup && name) {
          selectedGroup = { id: groupId, name, description: '', createdAt: '', myRole: 'member', memberCount: 1, leaderCount: 0 };
          routeGroups = [...currentRouteContext.groups, selectedGroup];
          setRouteContext({ ...currentRouteContext, groups: routeGroups });
        }
        const nextSlug = selectedGroup
          ? groupWorkspaceSlug(selectedGroup, routeGroups, personalSlug)
          : personalSlug;
        navigatePath(workspaceRoutePath(activeTab, nextSlug));
      }
      setIsLoadedForUser(null);setCloudSyncStatus('pending');
      setLoadedFinanceOwner('');financeConflictRef.current=false;
      setJobsAsRead([]);setExpenses([]);setGoals([]);
      setSettings({...defaultSettings,profileSetupCompleted:!!groupId});
      setIsAddJobOpen(false);setInitialSelectedGoalId(null);setScrollToJobId(null);setScrollToExpenseId(null);setAutoOpenAddExpense(false);
    } catch(error:any) {triggerAlert(tr("เปลี่ยนบัญชีการเงินไม่สำเร็จ"),error.message);}
    finally {switchingFinanceRef.current=false;setSwitchingFinance(false);}
  };

  useEffect(() => {
    if (!loadingSession && !session && pathname === '/app') navigatePath('/login', true, true);
  }, [loadingSession, session, pathname]);

  // The root segment names the active personal or group workspace. Resolving it here makes
  // pasted links and browser back/forward restore the same finance workspace after a refresh.
  useEffect(() => {
    if (!session?.user?.id) return;
    // Signing up in LINE (and its preview) stays put even when this browser is already signed in to an account.
    if (pathname === '/line-start' || pathname === '/connect-sheets' || pathname.startsWith('/q/')) return;
    // LINE's document inbox is a focused personal-account screen, outside the app navigation.
    if (pathname === '/line-documents') {
      // Open to every account since the vault opened to all (2026-10-31); until 2026-11-04 this still sent everyone but
      // admins to the overview, so the 50 ทวิ card's links did not reach the page for customers.
      if (!isPhaseOneFeatureAvailable('vault', fullFeatureAccess)) {
        if (session.isGuest) navigatePath(workspaceRoutePath('dashboard', 'demo'), true);
        else if (routeContext && routeContext.userId === session.user.id) navigatePath(workspaceRoutePath('dashboard', personalWorkspaceSlug(routeContext.profile)), true);
        return;
      }
      if (!session.isGuest && financeGroupId && routeContext?.userId === session.user.id) void switchFinance(undefined, undefined, false);
      return;
    }
    if (session.isGuest) {
      const requestedRoute = parseWorkspaceRoute(pathname);
      const safeTab = resolvePhaseOneTab(requestedRoute.tab, false);
      if (requestedActiveTab !== safeTab) setActiveTab(safeTab);
      const demoPath = workspaceRoutePath(safeTab, 'demo');
      if (pathname !== demoPath) navigatePath(demoPath, true, safeTab === requestedRoute.tab);
      return;
    }
    if (!routeContext || routeContext.userId !== session.user.id) return;

    const personalSlug = personalWorkspaceSlug(routeContext.profile);
    const requestedRoute = parseWorkspaceRoute(pathname);
    const isWorkspaceRoot = pathname === '/' || pathname === '/app' || pathname === '/login';
    const rawRequestedTab = isWorkspaceRoot ? requestedActiveTab : requestedRoute.tab;
    const requestedTab = resolvePhaseOneTab(rawRequestedTab, fullFeatureAccess, adminPageOpen);
    const requestedSlug = requestedRoute.workspaceSlug;
    if (requestedActiveTab !== requestedTab) setActiveTab(requestedTab);
    const defaultRoute = isWorkspaceRoot || !requestedSlug;

    if (!fullFeatureAccess || defaultRoute || requestedSlug === personalSlug) {
      if (financeGroupId) void switchFinance(undefined, undefined, false);
      const personalPath = workspaceRoutePath(requestedTab, personalSlug);
      if (pathname !== personalPath) navigatePath(personalPath, true, requestedTab === rawRequestedTab);
      return;
    }

    const group = routeContext.groups.find(candidate => groupWorkspaceSlug(candidate, routeContext.groups, personalSlug) === requestedSlug);
    if (group) {
      if (financeGroupId !== group.id) void switchFinance(group.id, group.name, false);
      const groupPath = workspaceRoutePath(requestedTab, groupWorkspaceSlug(group, routeContext.groups, personalSlug));
      if (pathname !== groupPath) navigatePath(groupPath, true, true);
      return;
    }

    const selectedGroup = financeGroupId ? routeContext.groups.find(candidate => candidate.id === financeGroupId) : undefined;
    if (selectedGroup) {
      const selectedPath = workspaceRoutePath(requestedTab, groupWorkspaceSlug(selectedGroup, routeContext.groups, personalSlug));
      if (pathname !== selectedPath) navigatePath(selectedPath, true, true);
      return;
    }

    // If membership lookup failed, keep an unrecognized deep link intact so a transient API
    // error does not silently change the URL. Once the group list is available, typos fall back
    // to the user's own workspace.
    if (routeContext.groupsLoaded) {
      if (financeGroupId) void switchFinance(undefined, undefined, false);
      navigatePath(workspaceRoutePath(requestedTab, personalSlug), true, true);
    }
  }, [pathname, session?.user?.id, session?.isGuest, routeContext, financeGroupId, activeTab, requestedActiveTab, fullFeatureAccess, adminPageOpen]);

  // Load user data whenever session changes
  useLayoutEffect(() => {
    if (session?.user?.email) {
      const email = session.user.email;
      if (isLoadedForUser === email && loadedWorkspaceRef.current===financeOwner) return;
      loadedWorkspaceRef.current=financeOwner;
      setLoadedFinanceOwner('');

      if (session.isGuest) {
        // "ทดลองใช้งานระบบฟรี" -- always seeds the same fresh sample scenario, never whatever a
        // previous demo visit left behind. Nothing from a guest session is read from or written
        // to browser storage, so there is no previous financial cache to load.
        const sample = buildSampleData();
        setJobsAsRead(cleanJobs(sample.jobs));
        setGoals(sample.goals);
        setSettings(sample.settings);
        setExpenses(sample.expenses);
        setNotifSettings({
          enabled: true,
          alertEmail: email,
          serviceType: 'mailto',
          emailjsServiceId: '',
          emailjsTemplateId: '',
          emailjsPublicKey: '',
          pendingQueue: []
        });
        setStatuses([
          { id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' },
          { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' },
          { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' },
        ]);
        setJobTypes(DEFAULT_JOB_TYPES);
        setUserAvatar('');
        setIsLoadedForUser(email);
        return;
      }

      setJobsAsRead(cleanJobs(defaultJobs));
      setGoals(defaultGoals);
      setSettings(defaultSettings);
      setExpenses([]);
      setNotifSettings({ enabled: true, alertEmail: email, serviceType: 'mailto', emailjsServiceId: '', emailjsTemplateId: '', emailjsPublicKey: '', pendingQueue: [] });
      setStatuses([{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }]);
      setJobTypes(DEFAULT_JOB_TYPES);
      setUserAvatar('');

      setIsLoadedForUser(email);
      // Trigger Cloud sync loading
      loadCloudData(email);
    } else {
      loadedWorkspaceRef.current='';setLoadedFinanceOwner('');financeConflictRef.current=false;
      setIsLoadedForUser(null);
      setUserAvatar('');
      setSubscription(null);
      setJobsAsRead(cleanJobs(defaultJobs));
      setGoals(defaultGoals);
      setSettings(defaultSettings);
      setExpenses([]);
      setStatuses([
        { id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' },
        { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' },
        { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' },
      ]);
      setJobTypes(DEFAULT_JOB_TYPES);
      setNotifSettings({
        enabled: true,
        alertEmail: '',
        serviceType: 'mailto',
        emailjsServiceId: '',
        emailjsTemplateId: '',
        emailjsPublicKey: '',
        pendingQueue: []
      });
      setCloudSyncStatus('not_setup');
    }
  }, [session, isLoadedForUser, financeOwner]);

  // The automatic Pro promo popups (once a day, and once every 7 days, for non-Pro accounts) were
  // removed on 2026-10-23 (owner: "เอาป้ายโฆษณาคนที่ยังไม่เติมออก"). The same dialog still opens when a
  // feature needs Pro, e.g. the 11th free document of the month (openProPromo).

  // Safety net regardless of the above: if isPro ever flips true while the promo is open (this
  // race condition or any other), close it immediately rather than leaving a Pro user stuck
  // looking at an upgrade prompt for a plan they already have.
  useEffect(() => {
    if ((!fullFeatureAccess || isPro) && isProPromoOpen) setIsProPromoOpen(false);
  }, [isPro, isProPromoOpen, fullFeatureAccess]);

  // Modal Control States
  const [isAddJobOpen, setIsAddJobOpen] = useState(false);
  // The calendar day a new job was opened from (its + button, owner 2026-12-12), else none.
  const [addJobDate, setAddJobDate] = useState<string | null>(null);
  // The job ตารางงาน opens as a page on arrival (/calendar?job=, from LINE's ดูไฟล์งาน and เปิดบอร์ด), on one of its งานย่อย (&part=).
  const [calendarJob, setCalendarJob] = useState<{ id: string; part: string | null } | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  // A file the เลขากระรอก chat checked, opened in the import window by its "บันทึกทั้งหมด" (2026-11-04).
  const [importFile, setImportFile] = useState<File | null>(null);
  useEffect(() => {
    const onFile = (event: Event) => {
      const file = (event as CustomEvent<{ file?: unknown }>).detail?.file;
      if (!(file instanceof File)) return;
      setImportFile(file);
      openImport();
    };
    window.addEventListener(IMPORT_FILE_EVENT, onFile);
    return () => window.removeEventListener(IMPORT_FILE_EVENT, onFile);
  }, []);
  const [isAddGoalOpen, setIsAddGoalOpen] = useState(false);
  const [isPwaModalOpen, setIsPwaModalOpen] = useState(false);
  const [initialSelectedGoalId, setInitialSelectedGoalId] = useState<string | null>(null);
  // Deep-link that scrolls the Jobs tab list to a specific job and briefly highlights it --
  // used by clickable summary figures/lists across other tabs (Dashboard's hero card, the
  // credit-term board, the LINE bot's "เปิดแอป" button on a saved-job card) so clicking/tapping
  // a job jumps straight to its "ได้เงินครบแล้ว/ได้มัดจำ" quick-action row in the real list,
  // instead of opening a separate read-only popup or leaving the user to scroll through however
  // many jobs they've recorded to find it themselves.
  const [scrollToJobId, setScrollToJobId] = useState<string | null>(null);
  const [editJobRequest, setEditJobRequest] = useState<string | null>(null);
  const [scrollToExpenseId, setScrollToExpenseId] = useState<string | null>(null);
  // LINE's ทำใบรับรองแทนใบเสร็จ (?expense=<id>&receipt=1): the expense's substitute receipt form opens on arrival.
  // Kept on this tab for two minutes until it opens, so a reload on the way (a newer build, a file of the old one gone)
  // still lands on the receipt (owner, 2026-12-06: "กดปุ๊บใบขึ้นปั๊บ"), not on the list alone.
  const [receiptForExpenseId, setReceiptForExpenseIdState] = useState<string | null>(() => pendingReceipt.read());
  const setReceiptForExpenseId = React.useCallback((id: string | null) => { pendingReceipt.write(id); setReceiptForExpenseIdState(id); }, []);
  // The name on substitute receipts: the business profile's (owner, 2026-12-06: "ชื่อจริงดีกว่า"), not the display name.
  const issuerName = useIssuerName(session && !session.isGuest ? financeOwner : '', loadedFinanceOwner === financeOwner, activeTab);
  const receiptKeeperName = issuerName === null ? ''
    : issuerName || (financeGroupId || routeContext?.userId !== session?.user?.id ? '' : routeContext?.profile.displayName || '');
  const [autoOpenAddExpense, setAutoOpenAddExpense] = useState(false);

  // Deep links from the LINE assistant's Quick Reply buttons: once this user's data has loaded,
  // jump straight to the relevant spot in the Jobs tab and strip the param from the URL.
  // ?job=<id> / ?expense=<id> opens that record; ?openAddJob=1 / ?openAddExpense=1 pop the real
  // add-job/add-expense form straight open (reusing the actual in-app modal, not a separate
  // bare-bones page).
  useEffect(() => {
    if (!(session?.user?.email && isLoadedForUser === session.user.email)) return;
    const params = new URLSearchParams(window.location.search);
    const jobId = params.get('job');
    const expenseId = params.get('expense');
    const addJobAsked = params.get('openAddJob');
    const openAddExpense = params.get('openAddExpense');
    if (!jobId && !expenseId && !addJobAsked && !openAddExpense) return;

    const onSchedule = Boolean(jobId) && /\/calendar\/?$/.test(window.location.pathname);
    if (jobId && onSchedule) setCalendarJob({ id: jobId, part: params.get('part') });
    else if (jobId) setScrollToJobId(jobId);
    if (expenseId) setScrollToExpenseId(expenseId);
    if (expenseId && params.get('receipt') === '1') setReceiptForExpenseId(expenseId);
    if (addJobAsked) openAddJob();
    if (openAddExpense && !addingRefused()) setAutoOpenAddExpense(true);
    // Expenses are managed on the การเงิน page; jobs on the Jobs page.
    navigateTab(expenseId || openAddExpense ? 'incomeExpense' : onSchedule ? 'calendar' : 'jobs', true);

    params.delete('job');
    params.delete('part');
    params.delete('expense');
    params.delete('receipt');
    params.delete('openAddJob');
    params.delete('openAddExpense');
    const newSearch = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${newSearch ? `?${newSearch}` : ''}`);
  }, [session, isLoadedForUser]);

  // Custom Dialog state for elegant, non-blocking prompts/alerts
  const [dialog, setDialog] = useState<CustomDialogState>({
    isOpen: false,
    type: 'alert',
    title: '',
    message: '',
    onConfirm: () => {}
  });
  // Paid: the squirrel walks out of its door straight away (once the corner squirrel can show and no other message is
  // open), for Pro and Plus alike (owner, 2026-12-05: "ชอบอันเดินอันเก่า"). The 4-step guide no longer follows: เลขา and
  // LINE are free for everyone now ("ไม่จำเป็นไม่ต้องสอนก็ได้").
  useEffect(() => {
    if (!birthAfterPayRef.current || dialog.isOpen || !buddyAvailable || birthOpen) return;
    birthAfterPayRef.current = false;
    setBirthTier(paidTierRef.current);
    setBirthPaid(true);
    setBirthOpen(true);
  }, [dialog.isOpen, buddyAvailable, birthOpen]);

  // A paid member (not a trial or an owner's grant) whose plan renewed by card in an event round sees the round number on
  // the next opening, once (owner, 2026-12-05). Asked once per opening, after the page has settled; seen numbers are kept
  // on this device per account and round.
  const memberAccount = session?.user?.id && !session.isGuest && isPaidActive && subscription?.plan !== 'admin_grant' && planTier !== 'free' ? session.user.id : null;
  const roundSeenKey = (uid: string) => `krarok.roundSeen.${uid}`;
  const roundSeen = (uid: string, mark: string) => { try { return (JSON.parse(localStorage.getItem(roundSeenKey(uid)) || '[]') as string[]).includes(mark); } catch { return false; } };
  const markRoundSeen = React.useCallback((info: MemberInfo, tier: 'plus' | 'pro') => {
    const uid = session?.user?.id; if (!uid || !info.round) return;
    try {
      const list = (JSON.parse(localStorage.getItem(roundSeenKey(uid)) || '[]') as string[]).filter(item => typeof item === 'string').slice(-20);
      const mark = `${info.round.id}:${tier}`;
      if (!list.includes(mark)) localStorage.setItem(roundSeenKey(uid), JSON.stringify([...list, mark]));
    } catch { /* private mode: it may show again */ }
  }, [session?.user?.id]);
  useEffect(() => {
    if (!memberAccount || planTier === 'free' || roundChecked.current === memberAccount || birthOpen || birthAfterPayRef.current || !buddyAvailable) return;
    roundChecked.current = memberAccount;
    const tier = planTier;
    const timer = window.setTimeout(() => {
      void apiJson<MemberInfo>(`/api/billing?member=${tier}`, { headers: { 'X-Account-ID': memberAccount } }).then(info => {
        if (!info?.round || roundSeen(memberAccount, `${info.round.id}:${tier}`)) return;
        if (getCurrentAccount() !== memberAccount) return;
        setMemberScene(prev => prev ?? { mode: 'round', tier, info });
      }).catch(() => { /* no round shown */ });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [memberAccount, planTier, birthOpen, buddyAvailable]);

  // Confirmation text and callbacks belong to the account that opened them.
  useEffect(() => {
    setDialog({ isOpen: false, type: 'alert', title: '', message: '', onConfirm: () => {} });
  }, [session?.user?.id, financeOwner]);

  const triggerAlert = (title: string, message: string, onConfirm?: () => void) => {
    setDialog({
      isOpen: true,
      type: 'alert',
      title,
      message,
      onConfirm: () => {
        if (onConfirm) onConfirm();
      }
    });
  };

  const triggerConfirm = (title: string, message: string, onConfirm: () => void, onCancel?: () => void) => {
    setDialog({
      isOpen: true,
      type: 'confirm',
      title,
      message,
      onConfirm: () => {
        onConfirm();
      },
      onCancel
    });
  };

  const triggerPrompt = (
    title: string,
    message: string,
    defaultValue: string,
    placeholder: string,
    inputType: 'text' | 'number',
    onConfirm: (val: string) => void,
    onCancel?: () => void
  ) => {
    setDialog({
      isOpen: true,
      type: 'prompt',
      title,
      message,
      placeholder,
      defaultValue,
      inputType,
      onConfirm: (val) => {
        onConfirm(val || '');
      },
      onCancel
    });
  };






  // Live across devices (owner, 2026-11-16: "กูลบในคอมไปแล้วใน iPad ไม่หาย ในโทรศัพท์ไม่หาย ... ให้มันขึ้นแบบเรียลไทม์"):
  // the records are fetched again every few seconds while the app is on screen, and at once when it comes back to the
  // screen or back online. Never over this device's own edits: anything not yet saved, or on its way, goes first
  // (services/cloud.ts refreshCloud), and the screens only change when another device changed something.
  const appStateRef = useRef<CloudState>({ jobs, expenses, goals, settings, statuses, job_types: jobTypes });
  appStateRef.current = { jobs, expenses, goals, settings, statuses, job_types: jobTypes };
  const refreshingRef = useRef(false);
  const retryRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    const user = session?.user;
    if (!user?.email || session?.isGuest || isLoadedForUser !== user.email || !liveRefreshOn()) return;
    const owner = financeOwner;
    const tick = async () => {
      if (document.visibilityState !== 'visible' || refreshingRef.current) return;
      if (cloudReadyRef.current !== owner || financeOwnerRef.current !== owner || cloudSyncStatusRef.current !== 'synced' || importSaveRef.current) return;
      refreshingRef.current = true;
      let busy = false;
      try {
        const outcome = await refreshCloud(owner, () => appStateRef.current);
        busy = outcome === 'busy';
        if (typeof outcome === 'object' && sessionRef.current?.user?.id === user.id && financeOwnerRef.current === owner && cloudReadyRef.current === owner) applyCloudRecords(outcome.result.snapshot, user);
      } catch { /* a missed refresh: the next one tries again */ }
      finally { refreshingRef.current = false; }
      // This device's own save went first: try again as soon as it has landed, not at the next round.
      if (busy) { window.clearTimeout(retryRef.current); retryRef.current = window.setTimeout(() => { void tick(); }, 2_500); }
    };
    const timer = window.setInterval(() => { void tick(); }, LIVE_REFRESH_MS);
    const onBack = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    window.addEventListener('online', onBack);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(retryRef.current);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
      window.removeEventListener('online', onBack);
    };
  }, [session, isLoadedForUser, financeOwner]);

  // Debounced save to Supabase Cloud DB on changes
  useEffect(() => {
    // Also retry from 'failed', not just 'synced' -- gating strictly on 'synced' meant that once
    // any single save failed (a transient network blip, anything), every autosave effect below
    // stopped firing for the rest of the session (cloudSyncStatus only leaves 'failed' on a save
    // actually succeeding again, which this same gate was preventing from ever being attempted) --
    // edits, including deletes, would silently stop reaching the server at all until the next
    // full reload gave loadCloudData a fresh chance to set 'synced'.
    if (session?.user?.email && isLoadedForUser === session.user.email && (cloudSyncStatus === 'synced' || cloudSyncStatus === 'failed')) {
      const email = session.user.email;
      const timer = setTimeout(() => {
        saveCloudData(email, {
          jobs,
          goals,
          statuses,
          jobTypes,
          settings,
          notifSettings,
          expenses
        });
      }, 1500); // 1.5s debounce to bundle fast consecutive changes
      return () => clearTimeout(timer);
    }
  }, [jobs, goals, statuses, jobTypes, settings, notifSettings, expenses, session, isLoadedForUser, cloudSyncStatus, financeOwner]);

  // The debounce above has a real data-loss window: if the user closes the tab, backgrounds
  // the app, or navigates away within that 1.5s, the pending setTimeout never fires and the
  // edit (e.g. a newly-added job) never reaches Supabase — the next load then overwrites it
  // with the stale cloud copy. Flush immediately (no debounce) the moment the page starts
  // hiding, using both visibilitychange and pagehide since neither fires reliably alone across
  // every browser (pagehide is the one that actually fires on iOS Safari tab close). The request
  // itself has to outlive the page (services/cloud.ts sends it with keepalive): until 2026-12-23 a
  // reload dropped it, and a board cover chosen a moment before came back as the older one.
  useEffect(() => {
    if (!(session?.user?.email && isLoadedForUser === session.user.email && (cloudSyncStatus === 'synced' || cloudSyncStatus === 'failed'))) return;
    const email = session.user.email;
    const flush = () => {
      saveCloudData(email, {
        jobs,
        goals,
        statuses,
        jobTypes,
        settings,
        notifSettings,
        expenses
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flush);
    };
  }, [jobs, goals, statuses, jobTypes, settings, notifSettings, expenses, session, isLoadedForUser, cloudSyncStatus, financeOwner]);

  // Check for overdue credit terms on login/data load
  useEffect(() => {
    if (!notificationsAccess) return;
    if (session?.user?.email && isLoadedForUser === session.user.email && jobs.length > 0) {
      const email = session.user.email;
      const todayStr = new Date().toISOString().split('T')[0];
      
      // Prevent multiple prompts in a single session for today
      const sessionKey = `cashflow_queue_checked_${email}_${todayStr}`;
      if (sessionStorage.getItem(sessionKey)) return;

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Filter jobs that are unpaid and overdue by 1+ days
      const overdueJobs = jobs.filter(j => {
        // Unpaid check: status behavior is not 'done' and pending is > 0 (or paymentStatus !== 'paid')
        const statusOpt = statuses.find(s => s.id === j.status);
        const behavior = statusOpt ? statusOpt.behavior : 'pending';
        const isUnpaid = behavior !== 'done' && j.pending > 0 && j.paymentStatus !== 'paid';
        
        const targetDateStr = j.dueDate || j.payDate;
        if (!isUnpaid || !targetDateStr) return false;
        
        const targetDate = new Date(targetDateStr + 'T00:00:00');
        const diffTime = targetDate.getTime() - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        // At least 1 day overdue (diffDays <= -1)
        return diffDays <= -1;
      });

      if (overdueJobs.length > 0 && notifSettings.enabled) {
        // Mark session as checked first
        sessionStorage.setItem(sessionKey, 'true');

        const currentQueue = notifSettings.pendingQueue || [];
        let queueUpdated = false;
        const updatedQueue = [...currentQueue];

        overdueJobs.forEach(j => {
          const alreadyInQueueToday = currentQueue.some(
            r => r.jobId === j.id && r.detectedDate === todayStr
          );

          if (!alreadyInQueueToday) {
            const targetDateStr = j.dueDate || j.payDate || '';
            updatedQueue.push({
              id: `rem-${j.id}-${todayStr}`,
              jobId: j.id,
              jobName: j.name,
              client: j.client || tr("ไม่ระบุ"),
              pendingAmount: j.pending,
              dueDate: targetDateStr,
              detectedDate: todayStr,
              status: 'pending'
            });
            queueUpdated = true;
          }
        });

        if (queueUpdated) {
          setNotifSettings(prev => ({
            ...prev,
            pendingQueue: updatedQueue
          }));

          const newCount = updatedQueue.filter(r => r.detectedDate === todayStr && r.status === 'pending').length;
          
          setTimeout(() => {
            triggerConfirm(
              tr("ตรวจพบดีลค้างชำระเลยกำหนด!"),
              tr("ระบบตรวจพบดีลงานเลยกำหนดเครดิตเทอมใหม่วันนี้ (จำนวน {0} รายการ)\n\nต้องการไปที่หน้าเงินรอรับ เพื่อตั้งเตือนหรือบันทึกรับเงินเลยไหมครับ?", newCount),
              () => {
                navigateTab('receivables');
              }
            );
          }, 1500);
        }
      }
    }
  }, [session, isLoadedForUser, jobs, statuses, notifSettings.enabled, notificationsAccess]);

  // Self-reminders set from the receivables "เตือนฉัน" button: nudge once per day when opened.
  const dueReminderJobs = useMemo(() => jobs.filter(j => isReminderDue(j)), [jobs]);
  // หน้าแรก on phones (owner, 2026-12-06): banners and the menu grid. Only pages this account may open are listed, as in
  // the menu; a new banner (an advertisement later) is one more entry in `banners`.
  const startHas = (key: TabKey) => navItems.some(item => item.key === key);
  const phoneFeedbackChat = isPhone && activeTab === 'feedback' && !session?.isGuest && !isMobileMenuOpen;
  const startOpen = (tab: TabKey, before?: () => void) => () => { before?.(); setIsMobileMenuOpen(false); navigateTab(tab); };
  // In its first week an account is offered no plan by itself (owner, 2026-12-27; shared/firstWeek.ts).
  const newcomer = !session?.isGuest && inFirstWeek(session?.user?.created_at);
  const homeBanners: StartBanner[] = activeTab === 'dashboard' ? (() => {
    const has = startHas, open = startOpen;
    const lineReady = lineOpen && isPhaseOneFeatureAvailable('line', fullFeatureAccess) && has('settings') && !session?.isGuest;
    const openLine = open('settings', () => setSettingsEntry(entry => ({ view: 'line', n: entry.n + 1 })));
    // The ฤดูตุน story banners (owner, 2026-12-09): three finished pictures that slide, first in line. The LINE picture
    // opens the same LINE settings the LINE banners opened (connect when not linked yet), so it stands in for them.
    // The pictures are drawn in Thai: in English the same entries show as worded cards.
    const season = (n: 1 | 2 | 3) => language === 'th' ? { phone: `/banners/ruedutun-v2-${n}.jpg`, desk: `/banners/ruedutun-v2-${n}.jpg` } : undefined;
    const banners: StartBanner[] = [
      // The week of ซื้อขาด's ฿69 (owner, 2027-01-03), first in line for an account that has not paid; it goes by itself when the price ends.
      ...(webLicence === false && licenceReady && !isPaidActive && licenceSale && has('plans') && !session?.isGuest ? [{ key: 'licence-sale', tone: 'pro' as const, chip: tr('จ่ายครั้งเดียว'),
        title: tr('ซื้อขาดครั้งเดียว {0}', formatBaht(LICENCE_PRICES.sale.price)), text: tr('ใช้บนเว็บได้ตลอด'), action: tr('ดูแบบซื้อขาด'), art: '/plans/squirrel-plus-v2.png',
        picture: language === 'th' ? { phone: '/banners/board-69-v1.jpg', desk: '/banners/board-69-v1.jpg' } : undefined, onOpen: open('plans') }] : []),
      ...(has('vault') || has('wht50') ? [{ key: 'season-hoard', tone: 'pro' as const, chip: tr("ฤดูตุน"), title: tr("ฤดูตุน ตุนเอกสารไว้ก่อนหน้าภาษี"),
        text: tr("เก็บสลิป ใบเสร็จ และใบ 50 ทวิ ไว้ให้ครบทั้งปี"), action: has('vault') ? tr("เปิดคลังเอกสาร") : tr("ดูใบ 50 ทวิ"), art: '/line/mascot-v6-document.png',
        picture: season(1), onOpen: open(has('vault') ? 'vault' : 'wht50') }] : []),
      ...(lineReady ? [{ key: 'season-line', tone: 'line' as const, chip: tr("ฤดูตุน"), title: tr("ส่งสลิปเข้าแชท LINE จดให้ทันที"),
        text: tr("เลขาจดรายจ่ายให้จากรูปสลิป"), action: notifSettings.lineUserId ? tr("ดูการเชื่อม LINE") : tr("เชื่อม LINE"), art: '/line/mascot-v6-guide.png',
        picture: season(2), onOpen: openLine }] : []),
      ...(has('wht50') ? [{ key: 'season-wht50', tone: 'pro' as const, chip: tr("ฤดูตุน"), title: tr("ตุนใบ 50 ทวิ ให้ครบก่อนยื่นภาษี"),
        text: tr("ลูกค้าเจ้าไหนยังไม่ส่ง เห็นทันที"), action: tr("ดูใบ 50 ทวิ"), art: '/line/mascot-v6-review.png', picture: season(3), onOpen: open('wht50') }] : []),
      // Not in an account's first week (owner, 2026-12-27; shared/firstWeek.ts): the banners before it are there already.
      ...(!isPro && !newcomer && has('plans') ? [{ key: 'pro', tone: 'pro' as const, chip: tr("แพ็กเกจ Pro"), title: tr("ให้เลขาช่วยทำงานแทน"),
        text: tr("ออกเอกสาร สรุปภาษี ถามเรื่องเงินได้"), action: tr("ดูแพ็กเกจ"), art: '/plans/squirrel-pro-v2.png', onOpen: open('plans') }] : []),
      // Owner, 2026-12-06: the banner place is never empty. Accounts that already have Pro get a banner for what they
      // can use now.
      ...(isPro && has('assistant') ? [{ key: 'pro-docs', tone: 'pro' as const, chip: tr("สำหรับสมาชิก Pro"), title: tr("ให้เลขาทำเอกสาร"),
        text: tr("บอกยอด เลขาร่างให้ทันที"), action: tr("ลองเลย"), art: '/plans/squirrel-pro-v2.png', onOpen: open('assistant') }] : []),
    ];
    return banners;
  })() : [];
  // One menu disc: shown only when this account may open the page, as in the menu.
  const startTile = (key: TabKey, label: string, glyph: StartGlyph, badge?: string): StartTile[] => (startHas(key) ? [{ key, label, glyph, badge, onOpen: startOpen(key) }] : []);
  const receivablesTile = () => startTile('receivables', tr("เงินรอรับ"), 'wallet', dueReminderJobs.length ? String(Math.min(dueReminderJobs.length, 99)) : undefined);
  const taxTile = () => startTile('tax', tr("ภาษี"), 'tax', PLAN_LIMITS[planTier].taxPage ? undefined : 'Pro');
  // การเงิน on phones (owner, 2026-12-15: "ทำเป็นปุ่มไอคอนในการกดก็ได้ ... แบบหนึ่งก็สวย"): the money pages as หน้าแรก's discs,
  // in place of the เงินรอรับ and รายจ่าย cards.
  const phoneFinanceMenu: StartTile[] | undefined = isPhone && phoneFinance ? [
    ...receivablesTile(),
    ...startTile('incomeExpense', tr("รายจ่าย"), 'expense'),
    ...startTile('report', tr("รายงาน"), 'report'),
    ...taxTile(),
  ] : undefined;
  const phoneStart = isPhone && !phoneFinance ? (() => {
    const banners = homeBanners, tile = startTile;
    // หน้าแรก's menu sits in the rust header (owner's pick, 2026-12-22, design ก: "หน้าแรกควรมีปุ่มเมนูที่เยอะกว่านี้"): the
    // money pages are back beside the documents, งาน and ตารางงาน stay in the bottom bar only, and เลขากระรอก (the ask box)
    // and เชื่อม LINE are left out ("ไอเมนูเลขากระรอกเอาออกแล้วก็เมนูเชื่อมกับไลน์เอาออก").
    const tiles: StartTile[] = [
      ...receivablesTile(),
      ...tile('incomeExpense', tr("รายจ่าย"), 'expense'),
      ...tile('report', tr("รายงาน"), 'report'),
      ...taxTile(),
      ...tile('invoice', tr("เอกสาร"), 'document'),
      ...tile('wht50', tr("50 ทวิ"), 'certificate'),
      ...tile('vault', tr("คลังเอกสาร"), 'vault'),
      ...tile('feedback', tr("แจ้งปัญหา"), 'feedback'),
      ...tile('settings', tr("ตั้งค่า"), 'settings'),
      { key: 'all', label: tr("ทั้งหมด"), glyph: 'all', onOpen: () => setIsMobileMenuOpen(true) },
    ];
    const onReport = startHas('report') ? startOpen('report', () => setReportEntry('categories')) : undefined;
    return { install: session?.isGuest ? undefined : <InstallStrip />, banners, tiles, onFinance: () => setPhoneFinance(true), onReport };
  })() : undefined;
  useEffect(() => {
    if (!notificationsAccess || !(session?.user?.email && isLoadedForUser === session.user.email) || dueReminderJobs.length === 0) return;
    const shownKey = `cs_reminders_shown_${session.user.email}_${toLocalDateKey()}`;
    try {
      if (localStorage.getItem(shownKey)) return;
      localStorage.setItem(shownKey, '1');
    } catch {
      // Without storage the nudge may repeat on reload; the badge and card still show it.
    }
    const [first, ...rest] = dueReminderJobs;
    fireMascot({
      mood: 'alert',
      tone: 'warning',
      title: tr("ถึงกำหนดติดตามการชำระเงิน"),
      message: tr("{0} {1}{2} ตรวจสอบได้ที่หน้าเงินรอรับ", first.client || first.name, formatCurrency(first.pending), rest.length ? tr(" และอีก {0} รายการ", rest.length) : ''),
      duration: 9000,
    });
  }, [session, isLoadedForUser, dueReminderJobs, notificationsAccess]);

  // Web edits acknowledge locally. LINE receipts are sent only by the LINE chat/LIFF flows.
  // Core functions
  /** Returns the new job's id so the Jobs list can light up the row just saved. `quiet`: typed on ตารางงาน, where it is already seen. */
  const handleAddJob = (newJob: Omit<Job, 'id'> & { id?: string }, quiet = false): string => {
    if (addingRefused()) return '';
    const jobWithId: Job = {
      ...newJob,
      id: newJob.id ?? crypto.randomUUID(),
      lastActivityAt: new Date().toISOString(),
    };
    setJobs(prev => (prev.some(held => held.id === jobWithId.id) ? prev : [jobWithId, ...prev]));
    writeToSheet('job', jobWithId, null);
    if (quiet) return jobWithId.id;
    fireMascot({
      mood: 'happy',
      title: tr("เพิ่มงานแล้ว"),
      message: newJob.name,
    });
    // Trigger a celebratory green leaves shower!
    leafBus.trigger({ count: 16, type: 'green', durationMs: 3500 });
    return jobWithId.id;
  };

  // Jumps to the Jobs tab and scrolls straight to one job's card, briefly highlighted --
  // shared by every clickable job reference outside the Jobs tab itself (Dashboard's hero
  // card breakdown, the credit-term board) so they all land on the same quick-action row.
  // Job types are plain labels on each job, so renaming a type relabels the jobs that use it.
  // One state update (not an onEditJob per job) so no per-job toasts or notifications fire.
  const handleRenameJobType = (from: string, to: string) => {
    setJobs(prev => prev.map(j => (j.type === from ? { ...j, type: to } : j)));
  };

  // Day picked in the dashboard's mini calendar; CalendarTab opens on it, then clears it.
  const [calendarFocusDate, setCalendarFocusDate] = useState<string | null>(null);
  // The retired /timeline page is now the calendar's Timeline view: an old link opens it there.
  const [calendarLinkView] = useState<'timeline' | null>(() =>
    window.location.pathname.split('/').filter(Boolean)[0] === 'timeline' ? 'timeline' : null);

  const clearEditJobRequest = React.useCallback(() => setEditJobRequest(null), []);
  const handleViewJob = (id: string) => {
    setScrollToJobId(id);
    navigateTab('jobs');
  };

  // A notification tapped while the app is open (frontend/public/sw.js): show that job, or that page, and say so.
  const openFromNotification = useRef<(path: string) => void>(() => {});
  openFromNotification.current = (path: string) => {
    const url = new URL(path, window.location.origin);
    const job = url.searchParams.get('job');
    setIsMobileMenuOpen(false);
    if (job) handleViewJob(job);
    else navigateTab(url.pathname === '/jobs' ? 'jobs' : 'dashboard');
  };
  const canOpenNotifications = Boolean(session?.user?.id) && !session?.isGuest;
  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!canOpenNotifications || !worker?.addEventListener) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type !== 'krarok.open' || typeof data.url !== 'string') return;
      event.ports[0]?.postMessage('ok');
      openFromNotification.current(data.url);
    };
    worker.addEventListener('message', onMessage);
    // Messages sent before the listener was added are delivered once reading starts.
    worker.startMessages?.();
    return () => worker.removeEventListener('message', onMessage);
  }, [canOpenNotifications]);

  /** `notice` replaces the generic "saved" toast when the caller knows better what happened
   * (e.g. a reminder was set), so one toast says it instead of a toast plus a dialog. */
  const handleEditJob = (id: string, updated: Partial<Job>, notice?: { title: string; message: string; quiet?: boolean; plain?: boolean; action?: { label: string; onClick: () => void } }) => {
    // Use the latest state for local save feedback and preserve the existing payment transitions.
    let oldJob: Job | undefined;
    const stamped = { ...updated, lastActivityAt: new Date().toISOString() };
    const sheetBefore = jobs.find(job => job.id === id);
    if (sheetBefore?.sheetLink && sheetFieldsChanged(sheetBefore, updated, JOB_SHEET_FIELDS)) {
      if (Object.keys(updated).join() === 'note') writeNoteToSheet(id);
      else { window.clearTimeout(noteToSheet.current.get(id)); noteToSheet.current.delete(id); writeToSheet('job', { ...sheetBefore, ...stamped }, sheetBefore); }
    }
    setJobs(prev => {
      oldJob = prev.find(j => j.id === id);
      return prev.map(j => j.id === id ? { ...asWorkStands(j, workStages), ...stamped } : j);
    });

    // `plain`: put back, or a price worked out again (คิดเงินเพิ่ม). Paid or part paid by that, no money came in.
    const wasCompleted = !notice?.plain && ((updated.status === 'done' && oldJob?.status !== 'done') ||
                         (updated.paymentStatus === 'paid' && oldJob?.paymentStatus !== 'paid') ||
                         (updated.pending === 0 && (oldJob?.pending ?? 0) > 0));

    // Keep in-app feedback distinct for delivery, deposits and full payment.
    const wasDelivered = !notice?.plain && !wasCompleted && updated.isPosted === true && oldJob?.isPosted === false;

    const wasPartialPayment = !notice?.plain && !wasCompleted && !wasDelivered && updated.status === 'partial'
      && (oldJob?.status !== 'partial' || (updated.received ?? 0) > (oldJob?.received ?? 0));

    if (wasCompleted) {
      fireMascot({
        mood: 'celebrate',
        title: tr("บันทึกการรับเงินแล้ว"),
        message: oldJob && asWorkStands({ ...oldJob, ...updated }, workStages).isPosted === false
          ? tr("ได้รับเงินครบถ้วนแล้ว งานยังอยู่ในสถานะกำลังทำ")
          : tr("ได้รับเงินครบถ้วน งานนี้ปิดเรียบร้อยแล้ว"),
        amount: oldJob?.pending || undefined,
        duration: notice?.action ? 6000 : undefined,
        action: notice?.action,
      });
      leafBus.trigger({ count: 28, type: 'mixed', durationMs: 5000 });
      // A job with withholding tax: offer to attach its 50 ทวิ right away (the vault decides
      // whether the workspace can keep files).
      if (oldJob) window.dispatchEvent(new CustomEvent('cash-squirrel:wht-paid', { detail: { ...oldJob, ...updated } }));
    } else if (wasDelivered) {
      fireMascot({
        mood: 'happy',
        title: tr("บันทึกการส่งงานแล้ว"),
        message: (updated.pending ?? oldJob?.pending ?? 0) > 0 ? tr("งานอยู่ในสถานะรอรับเงิน") : tr("งานนี้รับเงินครบและปิดงานแล้ว"),
        duration: notice?.action ? 6000 : undefined,
        action: notice?.action,
      });
    } else if (wasPartialPayment) {
      fireMascot({
        mood: 'happy',
        title: tr("บันทึกเงินมัดจำแล้ว"),
        message: tr("ยอดคงเหลือยังอยู่ในรายการเงินรอรับ"),
      });
      leafBus.trigger({ count: 14, type: 'mixed', durationMs: 3000 });
    } else if (!notice?.quiet) {
      fireMascot({
        mood: 'happy',
        title: notice?.title ?? tr("บันทึกการแก้ไขแล้ว"),
        message: notice?.message ?? tr("ข้อมูลงานได้รับการปรับปรุงเรียบร้อย"),
        duration: notice ? 6000 : undefined,
        action: notice?.action,
      });

    }
  };

  // Deleted in the app, deleted in the connected sheet too (owner, 2026-11-17: "ถ้ากูลบโปรเจกต์นั้นออกแล้วใน Google Sheet
  // ก็ต้องลบออกด้วยดิ"): the server finds the record's row, checked by name and amount, and deletes it. When it cannot,
  // the person is told to delete the row themselves; the delete in the app stands either way.
  const deleteFromSheet = (record: { sheetLink?: Job['sheetLink']; name: string }, kind: 'job' | 'expense', amount: number) => {
    const link = record.sheetLink;
    const account = getCurrentAccount();
    if (!link || link.missing || !account) return;
    const failed = (message: string) => fireMascot({ mood: 'alert', tone: 'warning', title: tr("ลบแถวในชีตไม่สำเร็จ"), message, duration: 9000 });
    void googleApi.deleteRows(account, [{ kind, fileId: link.fileId, tab: link.tab, row: link.row, name: record.name, amount }])
      .then(result => {
        if (!result || (!result.error && result.deleted > 0)) return;
        failed(result.error ? tr("{0} รายการถูกลบจากแอปแล้ว กรุณาลบแถวนั้นในชีตเอง", result.error) : tr("ไม่พบแถวที่ตรงกับรายการนี้ในชีต กรุณาตรวจและลบในชีตเอง"));
      })
      .catch(error => failed(tr("{0} รายการถูกลบจากแอปแล้ว กรุณาลบแถวนั้นในชีตเอง", formatError(error))));
  };

  const handleDeleteJob = (id: string) => {
    const target = jobs.find(job => job.id === id);
    const link = target?.sheetLink && !target.sheetLink.missing ? target.sheetLink : null;
    triggerConfirm(
      tr("ยืนยันการลบงาน"),
      link ? tr("ต้องการลบงานนี้ใช่หรือไม่ ข้อมูลรายรับและไฟล์ที่แนบกับงานนี้จะถูกลบไปด้วย และแถวของงานนี้ในชีต (แท็บ {0} แถว {1}) จะถูกลบด้วย", link.tab, link.row)
        : tr("ต้องการลบงานนี้ใช่หรือไม่ ข้อมูลรายรับและไฟล์ที่แนบกับงานนี้จะถูกลบไปด้วย"),
      () => {
        if (target) deleteFromSheet(target, 'job', Number(target.value) || 0);
        deletedJobIdsRef.current.add(id);
        window.dispatchEvent(new CustomEvent(JOB_DELETED_EVENT, { detail: [id] }));
        if (session?.user?.email) {
          markRecentlyDeleted(`cashflow_deleted_job_ids_${session.user.email}`, id);
        }
        let freshJobs: Job[] = jobs;
        setJobs(prev => {
          freshJobs = keepPhotos(prev, prev.filter(j => j.id !== id));
          return freshJobs;
        });
        fireMascot({
          mood: 'happy',
          tone: 'info',
          title: tr("ลบงานแล้ว"),
          message: tr("รายการงานถูกนำออกจากระบบเรียบร้อย"),
        });
        // Don't wait for the 1.5s debounced autosave -- a job the user just confirmed deleting
        // reappearing in the stock list (a real report) is exactly what happens if the tab closes
        // or the app backgrounds inside that window before the debounced save fires: the delete
        // never reaches Supabase, so the next load pulls the "deleted" job right back in from the
        // server. Push it immediately instead; the debounced effect firing again 1.5s later with
        // the same jobs array is a harmless no-op.
        if (session?.user?.email && isLoadedForUser === session.user.email && !session?.isGuest) {
          saveCloudData(session.user.email, {
            jobs: freshJobs,
            goals,
            statuses,
            jobTypes,
            settings,
            notifSettings,
            expenses
          });
        }
      }
    );
  };

  const handleAddGoal = (newGoal: Omit<Goal, 'id'>) => {
    if (addingRefused()) return;
    const goalWithId: Goal = {
      ...newGoal,
      id: crypto.randomUUID(),
    };
    setGoals(prev => [...prev, goalWithId]);
    leafBus.trigger({ count: 12, type: 'mixed', durationMs: 3000 });
  };

  const handleDeleteGoal = (id: string) => {
    if (hasLinkedGoalTransactions(goals, id)) {
      triggerAlert(
        tr("ยังลบเป้าหมายไม่ได้"),
        tr("เป้าหมายนี้ยังมีประวัติการโอนเชื่อมกับเป้าหมายอื่น กรุณาลบรายการโอนแบบทั้งสองขาก่อน เพื่อไม่ให้บัญชีเงินออมเหลือรายการข้างเดียว"),
      );
      return false;
    }
    setGoals(prev => prev.filter(g => g.id !== id));
    return true;
  };

  const handleUpdateGoalProgress = (id: string, amount: number, reason?: string, date?: string, deductFromCash?: boolean) => {
    const g = goals.find(x => x.id === id);
    if (!g) return false;

    const todayStr = date || new Date().toISOString().split('T')[0];
    const defaultReason = amount >= 0 ? 'โอนเงินเข้าฝากออมเพิ่ม' : 'ดึงเงินออก / หักค่าใช้จ่าย';
    // Never cap at g.target -- a deposit that overshoots the goal is still real money that
    // landed in it (the UI already shows that as >100% progress, e.g. "1014.0% สำเร็จแล้ว").
    // Capping here silently discarded the excess, and then made handleDeleteGoalTransaction's
    // revert math wrong too: reverting a capped deposit subtracted the FULL original amount from
    // the capped current, which could wipe out money that was already in the goal before it.
    const requestedTx: GoalTransaction = {
      id: crypto.randomUUID(),
      type: (amount >= 0 ? 'deposit' : 'withdraw') as 'deposit' | 'withdraw',
      amount: Math.abs(amount),
      date: todayStr,
      reason: reason?.trim() || defaultReason,
      createdAt: new Date().toISOString(),
      // A savings transfer is not an Expense -- it must never land in the `expenses` array,
      // since tax reports, monthly summaries, and CSV exports all sum that array and would
      // wrongly treat money moved into savings as a deductible business expense. Cash-on-hand
      // totals read this flag directly off the goal's own history instead.
      ...(amount > 0 && deductFromCash ? { deductedFromCash: true } : {}),
    };
    // SplitTab rejects an overdraw before it gets here. Keep the state transition defensive too:
    // stale UI or another caller is clamped to the actual balance and the history stores exactly
    // that applied amount, so deleting the entry can never add money that was not withdrawn.
    const result = applyGoalTransaction(goals, id, requestedTx);
    if (!result.ok) return false;
    const nextVal = result.goalAfter.current;

    // Ticking "หักออกจากยอดรายรับ" (deductedFromCash, set on the transaction above) is what makes this
    // deposit count toward SplitTab's "กำไรสุทธิคงเหลือเพื่อจัดสรร" -- that figure derives live
    // from deductedFromCash deposit history, so setting the flag on the transaction is all that's needed;
    // no separate settings bookkeeping here, and nothing to reverse on delete either.

    if (nextVal >= g.target && g.current < g.target) {
      // Goal completed! Massive leaf party!
      fireMascot({
        mood: 'celebrate',
        title: tr("บรรลุเป้าหมายการออม"),
        message: tr("เป้าหมาย \"{0}\" ครบ 100% แล้ว", g.name),
      });
      leafBus.trigger({ count: 32, type: 'mixed', durationMs: 6500 });
    } else if (amount > 0) {
      // Saving money, drop some green leaves!
      leafBus.trigger({ count: 10, type: 'green', durationMs: 2500 });
    }

    setGoals(result.goals);
    return true;
  };

  const handleDeleteGoalTransaction = (goalId: string, txId: string, revertBalance: boolean = true) => {
    const g = goals.find(x => x.id === goalId);
    if (!g || !g.history) return;
    const targetTx = g.history.find(t => t.id === txId);
    if (!targetTx) return;

    const result = undoGoalTransaction(goals, goalId, txId, revertBalance);
    if (!result.ok) {
      const isTransfer = Boolean(targetTx.relatedGoalId || targetTx.transferId);
      const message = result.reason === 'history-only-not-allowed'
        ? tr("รายการนี้มีผลกับยอดเงินจริง จึงลบเฉพาะประวัติไม่ได้ กรุณาใช้ \"ลบรายการและคืนยอด\" เพื่อให้ยอดเงินและประวัติตรงกัน")
        : result.reason === 'ambiguous-legacy-withdrawal'
        ? tr("รายการถอนจากระบบรุ่นเก่าไม่มียอดที่ถูกตัดจริง ระบบจึงไม่คืนเงินอัตโนมัติ หากยอดปัจจุบันถูกต้องแล้ว ให้เลือก \"ลบเฉพาะประวัติ\"")
        : result.reason === 'insufficient-balance'
          ? isTransfer
            ? tr("เป้าหมายปลายทางมียอดคงเหลือไม่พอสำหรับย้อนรายการโอน กรุณาคืนเงินเข้าเป้าหมายนั้นก่อน")
            : tr("ยอดคงเหลือปัจจุบันน้อยกว่ายอดฝากที่จะย้อน จึงยังไม่ได้เปลี่ยนยอดเงิน")
          : tr("ไม่พบรายการโอนอีกขาที่ตรงกัน จึงยังไม่ได้เปลี่ยนยอดเงิน หากยอดปัจจุบันถูกต้องแล้ว ให้เลือก \"ลบเฉพาะประวัติ\"");
      triggerAlert(tr("ยังย้อนรายการไม่ได้"), message);
      return;
    }
    setGoals(result.goals);

    // No settings bookkeeping needed here -- SplitTab's "กำไรสุทธิคงเหลือเพื่อจัดสรร" derives
    // live from deductedFromCash deposits still present in goal history, so removing the
    // transaction above (when revertBalance is true) already un-counts it automatically.
  };

  const handleTransferBetweenGoals = (fromGoalId: string, toGoalId: string, amount: number, reason?: string, date?: string) => {
    if (fromGoalId === toGoalId || amount <= 0) return false;
    const todayStr = date || new Date().toISOString().split('T')[0];
    const createdAt = new Date().toISOString();
    const finalReason = reason?.trim();
    const result = applyGoalTransfer(goals, {
      fromGoalId,
      toGoalId,
      amount,
      date: todayStr,
      createdAt,
      transferId: crypto.randomUUID(),
      withdrawTransactionId: crypto.randomUUID(),
      depositTransactionId: crypto.randomUUID(),
      reason: finalReason,
    });
    if (!result.ok) return false;
    setGoals(result.goals);

    leafBus.trigger({ count: 14, type: 'mixed', durationMs: 3000 });
    triggerAlert(
      tr("โอนย้ายเงินสำเร็จ!"),
      tr("โอนย้ายเงินจำนวน {0} ฿ จากเป้าหมาย \"{1}\" ไปยัง \"{2}\" เรียบร้อยแล้ว", result.amount.toLocaleString(), result.fromGoal.name, result.toGoal.name)
    );
    return true;
  };

  const handleUpdateGoal = (id: string, updatedFields: Partial<Goal>) => {
    setGoals(prev => prev.map(g => {
      if (g.id === id) {
        return { ...g, ...updatedFields };
      }
      return g;
    }));
  };

  // Goal pictures saved before uploads were resized can weigh a megabyte each, and the account downloads
  // them on every visit (owner, 2026-10-21, approved shrinking them). Once the person's own data has
  // loaded, any picture over 100 kB is re-encoded to 256px (shown at 60px at most, so it looks the same)
  // and saved through the normal sync. Group workspaces are left alone.
  const shrunkGoalImages = useRef(new Set<string>());
  useEffect(() => {
    if (!session?.user?.id || session.isGuest || financeGroupId || loadedFinanceOwner !== financeOwner) return;
    for (const goal of goals) {
      const picture = goal.imageUrl;
      if (!picture || picture.length <= 100 * 1024 || shrunkGoalImages.current.has(`${financeOwner}:${goal.id}`)) continue;
      shrunkGoalImages.current.add(`${financeOwner}:${goal.id}`);
      void shrinkImageDataUrl(picture, 256).then(smaller => {
        if (!smaller || financeOwnerRef.current !== financeOwner) return;
        setGoals(prev => prev.map(g => (g.id === goal.id && g.imageUrl === picture ? { ...g, imageUrl: smaller } : g)));
      }).catch(() => { /* Keep the original picture if it cannot be read. */ });
    }
  }, [goals, session?.user?.id, session?.isGuest, financeGroupId, loadedFinanceOwner, financeOwner]);

  // Dedicated Allocate Saving money from the Split Pool to any Target Goal
  const handleAllocateSavingsToGoal = (goalId: string, amount: number, reason?: string) => {
    let goalName = '';
    const todayStr = new Date().toISOString().split('T')[0];
    setGoals(prev => prev.map(g => {
      if (g.id === goalId) {
        goalName = g.name;
        // No target cap -- see the comment on handleUpdateGoalProgress's nextVal.
        const nextVal = g.current + amount;
        const newTx = {
          id: crypto.randomUUID(),
          type: 'deposit' as const,
          amount,
          date: todayStr,
          reason: reason || 'จัดสรรกำไรสุทธิประจำเดือน',
          createdAt: new Date().toISOString()
        };
        return {
          ...g,
          current: nextVal,
          history: [newTx, ...(g.history || [])]
        };
      }
      return g;
    }));
    if (goalName) {
      triggerAlert(
        tr("ฝากเงินสำเร็จ!"),
        tr("โอนเงิน {0} ฿ เข้าสู่เป้าหมาย \"{1}\" เรียบร้อยแล้ว", amount.toLocaleString(), goalName)
      );
    }
  };

  const handleAllocateMultipleSavings = (allocations: Record<string, number>, settingsUpdate?: Partial<AppSettings>) => {
    const todayStr = new Date().toISOString().split('T')[0];
    setGoals(prev => prev.map(g => {
      const amount = allocations[g.id];
      if (amount && amount > 0) {
        // No target cap -- see the comment on handleUpdateGoalProgress's nextVal.
        const nextVal = g.current + amount;
        const newTx = {
          id: crypto.randomUUID(),
          type: 'deposit' as const,
          amount,
          date: todayStr,
          reason: 'จัดสรรกำไรสุทธิประจำเดือน',
          createdAt: new Date().toISOString(),
          // This money is, by definition, this month's net profit -- SplitTab's
          // "กำไรสุทธิคงเหลือเพื่อจัดสรร" derives live from deductedFromCash deposits, so this has
          // to be marked the same way a manual deposit would be for that figure to account for it.
          deductedFromCash: true,
        };
        return {
          ...g,
          current: nextVal,
          history: [newTx, ...(g.history || [])]
        };
      }
      return g;
    }));
    if (settingsUpdate) {
      setSettings(prev => ({ ...prev, ...settingsUpdate }));
    }
  };

  const handleAddExpense = (newExp: Omit<Expense, 'id'> & { id?: string }) => {
    if (addingRefused()) return;
    const expWithId: Expense = {
      ...newExp,
      id: newExp.id || crypto.randomUUID()
    };
    setExpenses(prev => [expWithId, ...prev]);
    writeToSheet('expense', expWithId, null);
  };

  const handleEditExpense = (id: string, updated: Partial<Expense>) => {
    const sheetBefore = expenses.find(expense => expense.id === id);
    if (sheetBefore?.sheetLink && sheetFieldsChanged(sheetBefore, updated, EXPENSE_SHEET_FIELDS)) writeToSheet('expense', { ...sheetBefore, ...updated }, sheetBefore);
    setExpenses(prev => prev.map(e => e.id === id ? { ...e, ...updated } : e));
  };

  const handleDeleteExpense = (id: string) => {
    const target = expenses.find(expense => expense.id === id);
    if (target) deleteFromSheet(target, 'expense', Number(target.amount) || 0);
    deletedExpenseIdsRef.current.add(id);
    window.dispatchEvent(new CustomEvent(EXPENSE_DELETED_EVENT, { detail: [id] }));
    if (session?.user?.email) {
      markRecentlyDeleted(`cashflow_deleted_expense_ids_${session.user.email}`, id);
    }
    let freshExpenses: Expense[] = expenses;
    setExpenses(prev => {
      freshExpenses = prev.filter(e => e.id !== id);
      return freshExpenses;
    });
    // Same immediate-flush reasoning as handleDeleteJob -- don't leave a delete sitting in the
    // 1.5s debounce window where closing/backgrounding the app can lose it and bring the
    // "deleted" expense right back on the next load.
    if (session?.user?.email && isLoadedForUser === session.user.email && !session?.isGuest) {
      saveCloudData(session.user.email, {
        jobs,
        goals,
        statuses,
        jobTypes,
        settings,
        notifSettings,
        expenses: freshExpenses
      });
    }
  };

  const onboardingFirst = Boolean(session?.user?.id) && cloudSyncStatus === 'synced' && loadedFinanceOwner === financeOwner && !onboardingDone && !birthOpen && !termsWaiting
    && shouldShowOnboarding({ createdAt: session?.user?.created_at, onboarding: settings.onboarding, guest: session?.isGuest === true, groupWorkspace: Boolean(financeGroupId) });
  /** Keeps the answers in the account's settings (and the name as the account's name, the one เลขา uses), and lets
   *  them do what the old setup did: the work type sets the menu's default grouping, the occupations add job types. */
  const saveOnboarding = async (result: OnboardingResult, status: OnboardingStatus) => {
    const userId = session?.user?.id;
    if (!userId || session?.isGuest) return;
    if (result.name && result.name !== routeContext?.profile.displayName) {
      const profile = await apiJson<PublicProfile>('/api/profile', { method: 'POST', headers: { 'X-Account-ID': userId }, body: JSON.stringify({ displayName: result.name }) });
      window.dispatchEvent(new CustomEvent('cash-squirrel:profile-updated', { detail: profile }));
    }
    const previous = settings.onboarding;
    // A skipped questionnaire finished later from Settings becomes COMPLETED; a completed one stays completed.
    const kept: OnboardingStatus = status === 'SKIPPED' && previous?.status === 'COMPLETED' ? 'COMPLETED' : status;
    const record = onboardingRecord(result.answers, kept, new Date(), previous, result.skippedAtStep);
    const persona = personaForWorkType(result.answers.workType);
    handleUpdateSettings({ ...settings, onboarding: record, profileSetupCompleted: true, ...(persona ? { userPersona: persona } : {}) });
    const extra = jobTypesForOccupations(result.answers.occupations, jobTypes);
    if (extra.length) setJobTypes(prev => [...prev, ...extra.filter(type => !prev.includes(type))]);
    setOnboardingDone(true);
    setOnboardingEdit(false);
    // The last first-run question (owner, 2026-11-04): มี opens the import at once. It is asked only there (owner,
    // 2026-11-05: "มันควรถามตั้งแต่ตอนที่เราเพิ่งสมัครบัญชีใหม่"); the overview has no card for it, and the Jobs page and
    // Settings keep the import.
  };

  // นัดหมาย on the calendar (owner, 2026-12-12), kept in settings.appointments: each change works on the latest list, so a
  // เลิกทำ pressed after another change still undoes only its own.
  const updateAppointments = (change: (list: Appointment[]) => Appointment[], notice?: { title: string; message: string; action?: { label: string; onClick: () => void } }) => {
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    setSettings(prev => ({ ...prev, appointments: tidyAppointments(change(appointmentsOf(prev)), today) }));
    if (notice) fireMascot({ mood: 'happy', title: notice.title, message: notice.message, action: notice.action, duration: notice.action ? 6000 : undefined });
  };

  // สถานะงาน on ตารางงาน (owner, 2026-12-18), the account's own list, kept in settings.workStages.
  const updateWorkStages = (stages: WorkStage[], quiet = false, order?: string[]) => {
    setSettings(prev => ({ ...prev, workStages: tidyStages(stages), ...(order ? { stageOrder: order } : {}) }));
    if (!quiet) fireMascot({ mood: 'happy', title: tr("บันทึกสถานะงานแล้ว"), message: tr("บอร์ดและตารางใช้สถานะชุดใหม่แล้ว") });
  };

  // The person's own columns on their jobs (owner, 2026-12-19), kept in settings.jobColumns.
  const saveColumns = (change: Partial<AppSettings>, notice?: ColumnNotice) => {
    setSettings(prev => ({ ...prev, ...change }));
    if (notice) fireMascot({ mood: 'happy', title: notice.title, message: notice.message, action: notice.action, duration: notice.action ? 6000 : undefined });
  };
  const updateJobColumns = (columns: JobColumn[], notice?: ColumnNotice) => saveColumns({ jobColumns: tidyColumns(columns) }, notice);
  const updatePartColumns = (columns: JobColumn[], notice?: ColumnNotice) => saveColumns({ partColumns: tidyPartColumns(columns) }, notice);
  // บอร์ดตามสายงาน (owner, 2026-12-26): put on in one press and seen at once; เลิกทำ puts back what was there.
  const takeTradeBoard = (made: TradePatch, label: string) => {
    openWorkView('board');
    saveColumns(made.patch, {
      title: tr("ใช้เทมเพลต{0}แล้ว", label),
      message: made.left.length ? tr("รายการเต็มแล้ว จึงไม่ได้เพิ่ม {0}", made.left.join(', ')) : tr("เพิ่ม {0} สถานะ {1} ช่องข้อมูล และ {2} ชุดงานย่อย แก้ไขได้ทุกรายการ", made.added.stages, made.added.columns, made.added.sets),
      action: { label: tr("เลิกทำ"), onClick: () => saveColumns(made.before, { title: tr("นำเทมเพลต{0}ออกแล้ว", label), message: tr("สถานะ ช่องข้อมูล และชุดงานย่อยกลับเป็นแบบเดิม") }) },
    });
  };
  const closeTradeTip = () => setSettings(prev => ({ ...prev, tradeTipClosed: true }));
  const handleUpdateSettings = (newSettings: AppSettings) => {
    // Older snapshots may carry accumulatedRemainder, but that value mirrors money already
    // included in the live net-profit calculation. Retire it on the next ordinary settings write
    // so it can never become a second spendable balance again.
    setSettings({ ...newSettings, accumulatedRemainder: 0 });
    // A fixed monthly cost taken out of the list: its slips go too (owner, 2026-12-05; VaultProvider).
    const after = newSettings.fixedExpenseItems ?? [];
    if ((settings.fixedExpenseItems ?? []).some(item => !after.some(next => next.id === item.id))) {
      window.dispatchEvent(new CustomEvent(FIXED_COST_REMOVED_EVENT, { detail: after.map(item => ({ id: item.id, name: item.name })) }));
    }
  };


  // Backup and Restore Management
  const handleExportData = async () => {
    let cloud: any = { invoices: JSON.parse(privateCache.getItem('cashflow_invoices_guest') || '[]'), issuer_profile: JSON.parse(privateCache.getItem('cashflow_issuer_guest') || 'null') };
    try { if (session?.user?.id && !session.isGuest) cloud = await exportCloud(financeOwner); }
    catch (error: any) { triggerAlert(tr("ส่งออกข้อมูลไม่สำเร็จ"), error.message); return; }
    const data = { 
      jobs, 
      goals, 
      settings, 
      statuses, 
      jobTypes, 
      notifSettings, 
      expenses,
      invoices: cloud.invoices || [],
      issuerProfile: cloud.issuer_profile || null,
      schemaVersion: 3,
      workspace: {kind:financeGroupId?'group':'personal',groupId:financeGroupId || null,name:financeSelection.name || tr("ส่วนตัว")}
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cashflow-backup-${financeGroupId ? 'group-'+financeGroupId : 'personal'}-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    fireMascot({
      mood: 'celebrate',
      title: tr("ส่งออกข้อมูลแล้ว"),
      message: tr("ดาวน์โหลดไฟล์สำรองเรียบร้อย กรุณาเก็บรักษาไฟล์นี้ไว้"),
    });
  };

  // Import from Excel (owner, 2026-10-22, free for every account). Each new row carries the batch it
  // came in with and where in the file it came from; a row the import updated keeps what it was before.
  // So the whole import can be undone for 7 days (Settings > สำรอง & นำเข้าข้อมูล).
  const handleImportRows = (commit: ImportCommit): ImportResult => {
    // ตั้งค่าให้ครบ: old records are in.
    if (session?.user?.id && !session.isGuest) markSetup(session.user.id, 'records');
    const batchId = crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const jobRows = commit.jobs.map(job => ({ ...job, id: crypto.randomUUID(), lastActivityAt: importedAt, importBatchId: batchId, importedAt }) as Job);
    const expenseRows = commit.expenses.map(expense => ({ ...expense, id: crypto.randomUUID(), importBatchId: batchId, importedAt }) as Expense);
    const updatesFor = (table: 'jobs' | 'expenses') => new Map(commit.updates.filter(update => update.table === table).map(update => [update.id, update]));
    const jobUpdates = updatesFor('jobs'), expenseUpdates = updatesFor('expenses');
    const applyUpdate = <T extends { id: string }>(row: T, updates: Map<string, ImportCommit['updates'][number]>): T => {
      const update = updates.get(row.id);
      return update ? { ...applyFields(row, update.after), importUpdate: { batchId, at: importedAt, before: update.before } } : row;
    };
    const saved = new Promise<SaveOutcome>(resolve => {
      if (!sessionRef.current?.user || sessionRef.current.isGuest) { resolve({ state: 'local' }); return; }
      importSaveRef.current = { batchId, resolve };
    });
    if (jobRows.length || jobUpdates.size) setJobs(prev => [...jobRows, ...prev.map(job => applyUpdate(job, jobUpdates))]);
    if (expenseRows.length || expenseUpdates.size) setExpenses(prev => [...expenseRows, ...prev.map(expense => applyUpdate(expense, expenseUpdates))]);
    if (commit.newJobTypes.length) setJobTypes(prev => [...prev, ...commit.newJobTypes.filter(type => !prev.includes(type))]);
    // The file's records go into the connected sheet too, once they are saved in the app (owner, 2026-11-18).
    void saved.then(outcome => {
      if (outcome.state !== 'saved') return;
      sendRecordsToSheet('job', jobRows, false);
      sendRecordsToSheet('expense', expenseRows, false);
    });
    return { batchId, jobs: jobRows.length, expenses: expenseRows.length, updates: jobUpdates.size + expenseUpdates.size, saved };
  };

  // หน้างานจากชีต (ฟีเจอร์ทดลอง sheetJobs): the jobs page read the connected sheet; its new rows and changes land in one state
  // update, without the per-job toasts (the sheet is the master; this is the app keeping its copy in step).
  // What the app took from the sheet is kept in the settings (owner, 2026-11-17), so a job or an expense deleted in the
  // app is not taken again from its row, on any device (features/labs/sheetSync.ts).
  const rememberSheetSeen = (fileId: string, kind: 'jobs' | 'expenses', seen: Record<string, number> | null) => {
    if (!seen) return;
    setSettings(prev => ({ ...prev, sheetSeen: { ...(prev.sheetSeen?.fileId === fileId ? prev.sheetSeen : { fileId }), [kind]: seen } }));
  };

  // Rows deleted in the sheet took their records out of the app (owner, 2026-11-18): said once, as information.
  const toldSheetGone = (count: number) => fireMascot({ mood: 'happy', tone: 'info', title: tr("อัปเดตตามชีตแล้ว"), message: tr("นำ {0} รายการที่ถูกลบในชีตออกจากแอปแล้ว", count) });

  // Added or changed in the app, the same in the connected sheet (owner, 2026-11-18: "ค่าใน Google Sheet กับค่าในโปรแกรม
  // กูมันทำไมไม่เหมือนกัน ... กูอยากทำให้มันแบบเหมือนกัน"): a job or an expense saved from the app's forms is written into the
  // sheet (services/sheetWrite.ts saveAppRecord) and linked to its row. A changed record is written only when it came from
  // the sheet and something the sheet keeps changed. While a write is on its way, and for 30 seconds after, readings of the
  // sheet are not applied: one that started before the write landed would bring the old row back as a new record.
  const sheetWritingRef = useRef(new Map<string, number>());
  // A row is written only once the record's save has landed (owner, 2026-11-24): another device that reads the sheet and
  // finds the new values then finds them in the server too (sheetFresh), instead of saving them over this device's save
  // and making this device's save fail with บันทึกไม่สำเร็จ. Waits at most 20 seconds; a save that never lands still writes.
  const untilSaved = (kind: 'job' | 'expense', records: (Job | Expense)[]) => new Promise<void>(resolve => {
    const table = kind === 'job' ? 'cashflow_jobs' : 'cashflow_expenses';
    const started = Date.now();
    const check = () => {
      const owner = financeOwnerRef.current;
      const saved = records.every(record => { const data = savedRecord(owner, table, record.id); return data !== undefined && writtenSig(kind, data as object) === writtenSig(kind, record); });
      if (saved || Date.now() - started > 20_000) resolve(); else window.setTimeout(check, 250);
    };
    check();
  });
  // Before a reading of the sheet is used: this device's records are the server's latest, and nothing of its own is unsaved.
  const sheetFresh = async (): Promise<boolean> => {
    const user = sessionRef.current?.user;
    const owner = financeOwnerRef.current;
    if (!user || cloudReadyRef.current !== owner || cloudSyncStatusRef.current !== 'synced') return false;
    const outcome = await refreshCloud(owner, () => appStateRef.current).catch(() => 'busy' as const);
    if (outcome === 'same') return true;
    if (typeof outcome === 'object' && sessionRef.current?.user?.id === user.id && financeOwnerRef.current === owner && cloudReadyRef.current === owner) applyCloudRecords(outcome.result.snapshot, user);
    return false;
  };
  const sheetWriting = () => [...sheetWritingRef.current.values()].some(until => until > Date.now());
  const sheetBusy = (id: string) => sheetWritingRef.current.get(id) === Infinity;
  // `row`: where the record's row is now, as the sheet's reading found it (a change the reading saw in the app only, see
  // sheetSync.ts directionOf); written quietly, since the person did not just press anything.
  const writeToSheet = (kind: 'job' | 'expense', record: Job | Expense, before: Job | Expense | null, row?: DeletedRecordRow) => {
    const account = getCurrentAccount();
    if (!account || session?.isGuest || financeGroupId || account !== session?.user?.id) return;
    const beforeRow = row ?? (before ? deletedRowOf(kind, before) : null);
    if (before && !beforeRow) return;
    const quiet = Boolean(row);
    // Marked at once, so the "not in the sheet yet" offer does not flash for a record on its way there.
    sheetWritingRef.current.set(record.id, Infinity);
    void Promise.all([sheetReadyFor(account), untilSaved(kind, [record])]).then(([fileId]) => {
      if (!fileId || (beforeRow && beforeRow.fileId !== fileId)) { sheetWritingRef.current.delete(record.id); return; }
      const failed = (message: string) => { if (!quiet) fireMascot({ mood: 'alert', tone: 'warning', title: tr("บันทึกลงชีตไม่สำเร็จ"), message, duration: 9000 }); };
      return googleApi.saveRow(account, kind, record, beforeRow).then(result => {
        if (!result) return;
        if (result.status === 'written') {
          const link = { fileId: result.fileId, tab: result.tab, row: result.row, ...(result.gid === undefined ? {} : { gid: result.gid }), wrote: writtenSig(kind, record) };
          if (kind === 'job') setJobs(prev => prev.map(job => (job.id === record.id ? { ...job, sheetLink: link } : job)));
          else setExpenses(prev => prev.map(expense => (expense.id === record.id ? { ...expense, sheetLink: link } : expense)));
          return;
        }
        failed(result.status === 'notFound' ? tr("ไม่พบแถวของรายการนี้ในชีต จึงยังไม่ได้แก้ในชีต รายการในแอปบันทึกแล้ว") : tr("{0} รายการถูกบันทึกในแอปแล้ว", result.error));
      }).catch(error => failed(tr("{0} รายการถูกบันทึกในแอปแล้ว", formatError(error))))
        .finally(() => sheetWritingRef.current.set(record.id, Date.now() + 30_000));
    });
  };
  // A brief is kept as it is typed (JobWorkArea.tsx), many times in a minute: its row is written once, when the typing is over. A page
  // closed before that loses nothing: the next reading of the sheet finds the app's words newer and writes them.
  const jobsLatest = useRef(jobs);
  jobsLatest.current = jobs;
  const noteToSheet = useRef(new Map<string, number>());
  const writeNoteToSheet = (id: string) => {
    window.clearTimeout(noteToSheet.current.get(id));
    if (!sheetBusy(id)) sheetWritingRef.current.set(id, Date.now() + 8000);
    noteToSheet.current.set(id, window.setTimeout(() => {
      noteToSheet.current.delete(id);
      const job = jobsLatest.current.find(item => item.id === id);
      if (job?.sheetLink) writeToSheet('job', job, job);
    }, 5000));
  };
  // Many at once (older records made before the sheet was connected, an Excel import): in chunks of 100, each chunk one
  // request, linked to their rows as they land; the oldest first, so the sheet stays in date order.
  // Sent by the sheet's reading itself (owner, 2026-11-18: "ทำไมรายจ่ายไม่เห็นขึ้น" — the app and the sheet are to match without
  // a tap); a failure stops that for the session, so it is said once, and the line over the list still offers the button.
  const sheetAutoStopped = useRef(false);
  const sendRecordsToSheet = (kind: 'job' | 'expense', records: (Job | Expense)[], ask: boolean) => {
    const account = getCurrentAccount();
    if (!account || session?.isGuest || financeGroupId || account !== session?.user?.id || !records.length) return;
    const dateOf = (record: Job | Expense) => kind === 'job' ? String((record as Job).postDate || (record as Job).startDate || (record as Job).payDate || '') : String((record as Expense).date || '');
    const ordered = [...records].sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
    const go = () => void sheetReadyFor(account).then(async fileId => {
      if (!fileId) return;
      for (const record of ordered) sheetWritingRef.current.set(record.id, Infinity);
      let done = 0, tabName = '', problem = '';
      try {
        for (let start = 0; start < ordered.length; start += 100) {
          const chunk = ordered.slice(start, start + 100);
          await untilSaved(kind, chunk);
          const result = await googleApi.saveRows(account, kind, chunk);
          if (!result) break;
          if (result.status !== 'written') { problem = result.error; break; }
          tabName = result.tab;
          const links = new Map(chunk.map((record, index) => [record.id, { fileId: result.fileId, tab: result.tab, row: result.rows[index], ...(result.gid === undefined ? {} : { gid: result.gid }), wrote: writtenSig(kind, record) }]));
          if (kind === 'job') setJobs(prev => prev.map(job => (links.has(job.id) ? { ...job, sheetLink: links.get(job.id)! } : job)));
          else setExpenses(prev => prev.map(expense => (links.has(expense.id) ? { ...expense, sheetLink: links.get(expense.id)! } : expense)));
          done += chunk.length;
        }
      } catch (error) { problem = formatError(error); }
      finally { const until = Date.now() + 30_000; for (const record of ordered) sheetWritingRef.current.set(record.id, until); }
      if (done) fireMascot({ mood: 'happy', tone: 'info', title: tr("ส่งลงชีตแล้ว"), message: tr("เพิ่ม {0} รายการต่อท้ายแท็บ {1}", done, tabName) });
      if (problem) {
        if (!ask) sheetAutoStopped.current = true;
        fireMascot({ mood: 'alert', tone: 'warning', title: tr("บันทึกลงชีตไม่สำเร็จ"), message: tr("ส่งได้ {0} จาก {1} รายการ {2}", done, ordered.length, problem), duration: 9000 });
      }
    });
    if (ask) triggerConfirm(tr("ส่งรายการลงชีต"), tr("รายการในแอปที่ยังไม่อยู่ในชีต {0} รายการ จะถูกเพิ่มต่อท้ายชีต เรียงจากเก่าไปใหม่ ต้องการดำเนินการต่อหรือไม่", ordered.length), go);
    else go();
  };
  const sheetFieldsChanged = <T extends object>(before: T, updated: Partial<T>, fields: (keyof T)[]) =>
    fields.some(field => field in updated && JSON.stringify(updated[field] ?? null) !== JSON.stringify(before[field] ?? null));

  // A locked account's sheet still brings its changes; rows that would be new records wait, unseen, until it can add again.
  const handleSheetSync = (changes: SheetSyncChanges) => {
    if (sheetWriting() && !changes.asked) return;
    const at = new Date().toISOString();
    const waiting = addLockedRef.current && changes.add.length > 0;
    const added = (waiting ? [] : changes.add).map(job => ({ ...job, id: crypto.randomUUID(), lastActivityAt: at }) as Job);
    const updates = new Map(changes.update.map(update => [update.id, update.fields]));
    // Jobs taken from the template's example rows before go, like a delete.
    const removed = new Set(changes.remove);
    const email = sessionRef.current?.user?.email;
    for (const id of removed) { deletedJobIdsRef.current.add(id); if (email) markRecentlyDeleted(`cashflow_deleted_job_ids_${email}`, id); }
    if (added.length || updates.size || removed.size) {
      setJobs(prev => [...added, ...prev.filter(job => !removed.has(job.id)).map(job => { const fields = updates.get(job.id); return fields ? { ...job, ...fields } : job; })]);
    }
    if (!waiting) rememberSheetSeen(changes.fileId, 'jobs', changes.seen);
    if (changes.gone > 0) toldSheetGone(changes.gone);
    // Changed in the app (in LINE, by เลขา, on another device) since the sheet last agreed: written over their rows.
    for (const { id, before } of changes.push ?? []) { const job = jobs.find(item => item.id === id); if (job) writeToSheet('job', job, job, before); }
  };

  // รายจ่ายจากชีต (ฟีเจอร์ทดลอง): the expenses page read the connected sheet; the same one state update, no toasts.
  const handleSheetExpenseSync = (changes: SheetExpenseChanges) => {
    if (sheetWriting() && !changes.asked) return;
    const waiting = addLockedRef.current && changes.add.length > 0;
    const added = (waiting ? [] : changes.add).map(expense => ({ ...expense, id: crypto.randomUUID() }) as Expense);
    const updates = new Map(changes.update.map(update => [update.id, update.fields]));
    const removed = new Set(changes.remove);
    const email = sessionRef.current?.user?.email;
    for (const id of removed) { deletedExpenseIdsRef.current.add(id); if (email) markRecentlyDeleted(`cashflow_deleted_expense_ids_${email}`, id); }
    if (added.length || updates.size || removed.size) {
      setExpenses(prev => [...added, ...prev.filter(expense => !removed.has(expense.id)).map(expense => { const fields = updates.get(expense.id); return fields ? { ...expense, ...fields } : expense; })]);
    }
    if (!waiting) rememberSheetSeen(changes.fileId, 'expenses', changes.seen);
    if (changes.gone > 0) toldSheetGone(changes.gone);
    for (const { id, before } of changes.push ?? []) { const expense = expenses.find(item => item.id === id); if (expense) writeToSheet('expense', expense, expense, before); }
  };

  // The connected sheet, read for the whole app (features/labs/SheetSource.tsx useSheetEngine), not only on the two pages.
  useSheetEngine({
    enabled: Boolean(session?.user?.id) && !session?.isGuest && !financeGroupId,
    jobs, expenses, statuses, jobTypes, seen: settings.sheetSeen,
    onJobs: handleSheetSync, onExpenses: handleSheetExpenseSync,
    onSendJobs: records => sendRecordsToSheet('job', records, false),
    onSendExpenses: records => sendRecordsToSheet('expense', records, false),
    canSend: () => !sheetAutoStopped.current && !sheetWriting(),
    busy: sheetBusy,
    fresh: sheetFresh,
  });

  // รายจ่ายประจำลงชีตทุกเดือน (owner, 2026-11-18): with a connected sheet, this month's fixed items become this month's
  // expenses once (shared/recurringExpenses.ts), and the sheet's reading sends them as rows like any expense.
  const recurringTried = useRef(new Set<string>());
  useEffect(() => {
    const account = getCurrentAccount();
    const items = settings.fixedExpenseItems ?? [];
    if (!accountLoaded || !account || account !== session?.user?.id || session?.isGuest || financeGroupId || !items.length) return;
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const key = `${account}|${month}|${items.map(item => `${item.id}:${item.amount}`).join(',')}`;
    if (addLocked || recurringTried.current.has(key)) return;
    const { create, made } = recurringExpensesDue({ items, expenses, month, made: settings.recurringMade });
    const sameMade = JSON.stringify(made) === JSON.stringify(settings.recurringMade ?? null);
    recurringTried.current.add(key);
    if (!create.length && sameMade) return;
    void sheetReadyFor(account).then(fileId => {
      if (!fileId) { recurringTried.current.delete(key); return; }
      const rows = create.map(item => ({ ...item, id: crypto.randomUUID() }) as Expense);
      if (rows.length) setExpenses(prev => [...rows, ...prev]);
      setSettings(prev => ({ ...prev, recurringMade: made }));
    });
  }, [accountLoaded, session?.user?.id, session?.isGuest, financeGroupId, settings.fixedExpenseItems, settings.recurringMade, expenses, addLocked]);

  // Tries the save again after it failed; the import window waits on it the same way.
  const retryImportSave = (batchId: string) => new Promise<SaveOutcome>(resolve => {
    const email = sessionRef.current?.user?.email;
    if (!email) { resolve({ state: 'failed', error: tr("กรุณาเข้าสู่ระบบอีกครั้ง") }); return; }
    importSaveRef.current = { batchId, resolve };
    void saveCloudData(email, { jobs, goals, statuses, jobTypes, settings, notifSettings, expenses });
  });

  const handleUndoImport = (batchId: string) => {
    const inBatch = (row: object) => (row as { importBatchId?: string }).importBatchId === batchId;
    const email = session?.user?.email;
    // Like a delete: remembered so a reload before the save lands does not bring the rows back.
    setJobs(prev => {
      for (const job of prev.filter(inBatch)) { deletedJobIdsRef.current.add(job.id); if (email) markRecentlyDeleted(`cashflow_deleted_job_ids_${email}`, job.id); }
      return prev.filter(job => !inBatch(job)).map(job => undoUpdate(job, batchId));
    });
    setExpenses(prev => {
      for (const expense of prev.filter(inBatch)) { deletedExpenseIdsRef.current.add(expense.id); if (email) markRecentlyDeleted(`cashflow_deleted_expense_ids_${email}`, expense.id); }
      return prev.filter(expense => !inBatch(expense)).map(expense => undoUpdate(expense, batchId));
    });
    fireMascot({ mood: 'happy', tone: 'info', title: tr("ยกเลิกการนำเข้าแล้ว"), message: tr("รายการจากไฟล์นี้ถูกนำออกจากแอปแล้ว") });
  };

  // The file review in the เลขากระรอก chat saves through these, as the import window does (2026-11-04).
  const importActionsRef = useRef<ImportActions | null>(null);
  importActionsRef.current = { jobs, expenses, statuses, jobTypes, onImport: handleImportRows, onRetrySave: retryImportSave, onUndo: handleUndoImport, onViewJobs: () => navigateTab('jobs') };
  useEffect(() => { registerImportActions(() => importActionsRef.current); return () => registerImportActions(null); }, []);
  useEffect(() => { importActionsChanged(); }, [jobs, expenses, statuses, jobTypes]);

  const handleImportData = async (jsonData: string) => {
    if (addingRefused()) return;
    try {
      if (jsonData.length > 8 * 1024 * 1024) throw new Error(tr("ไฟล์มีขนาดใหญ่เกินไป"));
      const parsed = JSON.parse(jsonData);
      const validations: any[] = [];
      for (const field of ['jobs','expenses','goals','invoices']) if (parsed[field]) {
        if (!Array.isArray(parsed[field])) throw new Error(tr("รูปแบบไฟล์ไม่ถูกต้อง"));
        validations.push(...parsed[field].map((row: any) => ({table:`cashflow_${field}`,id:row.id,op:'set',version:null,data:row})));
      }
      for (const [field, id] of Object.entries({settings:'settings',statuses:'statuses',jobTypes:'job_types',notifSettings:'notif_settings',issuerProfile:'issuer_profile'})) if (parsed[field]) validations.push({table:'cashflow_documents',id,op:'set',version:null,data:parsed[field]});
      validateChanges(validations);
      if (session?.user?.id && !session.isGuest && (parsed.invoices || parsed.issuerProfile)) await saveCloud(financeOwner,{invoices:parsed.invoices,issuer_profile:parsed.issuerProfile || undefined});
      if (session?.isGuest) { if(parsed.invoices)privateCache.setItem('cashflow_invoices_guest',JSON.stringify(parsed.invoices)); if(parsed.issuerProfile)privateCache.setItem('cashflow_issuer_guest',JSON.stringify(parsed.issuerProfile)); }
      if (parsed.jobs) setJobs(cleanJobs(parsed.jobs));
      if (parsed.goals) setGoals(parsed.goals);
      if (parsed.settings) setSettings(parsed.settings);
      if (parsed.statuses) setStatuses(cleanStatuses(parsed.statuses));
      if (parsed.jobTypes) {
        setJobTypes(cleanJobTypes(parsed.jobTypes));
      }
      if (parsed.notifSettings) setNotifSettings(prev => ({...prev,...notificationPreferences.parse(parsed.notifSettings)}));
      if (parsed.expenses) setExpenses(parsed.expenses);
      
      fireMascot({
        mood: 'celebrate',
        title: tr("นำเข้าข้อมูลแล้ว"),
        message: tr("ข้อมูลจากไฟล์สำรองถูกกู้คืนเรียบร้อย"),
      });
    } catch (err) {
      fireMascot({
        mood: 'alert',
        tone: 'error',
        title: tr("นำเข้าข้อมูลไม่สำเร็จ"),
        message: tr("ไฟล์อาจเสียหายหรือมีรูปแบบไม่ถูกต้อง กรุณาตรวจสอบแล้วลองอีกครั้ง"),
      });
    }
  };


  const handleClearAllData = () => {
    setJobs([]);
    setGoals([]);
    setExpenses([]);
    setSettings(defaultSettings);
    
    if (session?.user?.email) {
      const email = session.user.email;
      localStorage.removeItem(`cashflow_jobs_${email}`);
      localStorage.removeItem(`cashflow_goals_${email}`);
      localStorage.removeItem(`cashflow_settings_${email}`);
      localStorage.removeItem(`cashflow_expenses_${email}`);
      localStorage.removeItem(`cashflow_statuses_${email}`);
      localStorage.removeItem(`cashflow_job_types_${email}`);
      localStorage.removeItem(`cashflow_notif_settings_${email}`);
    } else {
      localStorage.removeItem('cashflow_jobs');
      localStorage.removeItem('cashflow_goals');
      localStorage.removeItem('cashflow_settings');
      localStorage.removeItem('cashflow_expenses');
    }
  };

  // The opening logo (boot-skeleton.js, every device) hands over once the page under it is ready: the session
  // is known and a signed-in account's data has loaded, failed, or is not needed for the page.
  const pageReady = !loadingSession && (!session?.user?.id || session.isGuest || session.user.accountPaused
    || loadedFinanceOwner === financeOwner || cloudSyncStatus === 'failed' || pathname === '/recover'
    || ['groups', 'plans', 'adminDashboard', 'feedback'].includes(activeTab));
  React.useEffect(() => { if (pageReady) hideSplash(); }, [pageReady]);

  // The weekly Pro invitation (owner, 2026-10-29: "ขึ้นทุกอาทิตย์", design B with the character clip): accounts of their
  // own not on Pro, on the overview once it has settled and nothing else is open; once per load of the app (✕ closes it until the
  // next refresh). Automated browsers never get it unless ?kv=auto (the weekly rule) or ?kv=pro (now) asks.
  const [proKvOpen, setProKvOpen] = useState(false);
  // แบนเนอร์/โฆษณา the owner made (features/popups, owner 2026-12-11): open, so nothing else opens over it.
  const [popupOpen, setPopupOpen] = useState(false);
  // The New Year card (features/popups/newYear.ts) goes before the LINE poster, the banners and the team's message.
  const [newYearCard, setNewYearCard] = useState(() => newYearCardDue());
  const newYearCardDone = useCallback(() => setNewYearCard(false), []);
  const kvParamRef = useRef<string | null | undefined>(undefined);
  // Owner, 2026-12-06: "แบนเนอร์เวลากด refresh ทุกครั้งสำหรับคนที่ยังไม่ได้เชื่อม LINE มันก็จะขึ้นมาทุกครั้ง": no weekly wait any
  // more. Every load of the app (a refresh, a new visit) shows it once to an account with no LINE; ✕ closes it until the next load.
  const kvShownRef = useRef(false);
  if (kvParamRef.current === undefined) kvParamRef.current = new URLSearchParams(window.location.search).get('kv');
  // Since 2026-12-06 the weekly poster invites an account with no LINE connected to connect it, whatever its plan (owner:
  // "ชวนทุกคนเชื่อมไลน์ก่อน"); the Pro poster with its old price is gone (LineKvBanner.tsx). The names below are kept.
  // The week's notice that Krarok will cost something (owner, 2027-01-02), before the banners: once a day to an account that has
  // neither paid nor Pro, and from a new account's second day.
  const noticeFor = accountLoaded && webLicence === false && salesLock && licenceReady && !isPaidActive && !financeGroupId && session?.user?.id && !session.isGuest
    && salesNoticeDue(session.user.id, session.user.created_at) ? session.user.id as string : null;
  const noticeReady = Boolean(noticeFor) && activeTab !== 'plans' && !termsWaiting && !onboardingFirst && !onboardingEdit && !birthOpen && !dialog.isOpen && !isImportOpen && !isAddJobOpen
    && !isProPromoOpen && !accountSwitcherOpen && !isMobileMenuOpen && !newYearCard && !popupOpen && !proKvOpen && !salesWindow;
  useEffect(() => {
    if (!noticeReady || !noticeFor) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== 'visible' || document.querySelector('[aria-modal="true"]')) return;
      markSalesNotice(noticeFor); setSalesWindow('notice');
    }, 900);
    return () => window.clearTimeout(timer);
  }, [noticeReady, noticeFor, activeTab]);
  const salesTurn = Boolean(noticeFor || salesWindow);
  // Only an account that has LINE is invited to connect it (shared/salesSystem.ts).
  const proKvEligible = Boolean(session?.user?.id) && lineOpen && !salesTurn && !session?.isGuest && !notifSettings.lineUserId && isPhaseOneFeatureAvailable('line', fullFeatureAccess) && !financeGroupId && cloudSyncStatus === 'synced'
    && loadedFinanceOwner === financeOwner && !termsWaiting && !onboardingFirst && !onboardingEdit && !birthOpen && !dialog.isOpen && !isProPromoOpen && !isImportOpen && activeTab === 'dashboard'
    && !popupOpen && !newYearCard;
  useEffect(() => {
    if (!proKvEligible || proKvOpen || !session?.user?.id) return;
    const param = kvParamRef.current;
    if (navigator.webdriver && param !== 'auto' && param !== 'pro') return;
    if (kvShownRef.current) return;
    const timer = window.setTimeout(() => {
      kvParamRef.current = null;
      const params = new URLSearchParams(window.location.search);
      if (params.has('kv')) { params.delete('kv'); window.history.replaceState(window.history.state, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`); }
      kvShownRef.current = true;
      setProKvOpen(true);
    }, param === 'pro' ? 300 : 2500);
    return () => window.clearTimeout(timer);
  }, [proKvEligible, proKvOpen, session?.user?.id]);
  useEffect(() => { if (notifSettings.lineUserId && proKvOpen) setProKvOpen(false); }, [notifSettings.lineUserId, proKvOpen]);
  // The LINE poster keeps its turn: an owner's banner waits until it has been shown and closed on this load.
  const kvWaiting = proKvEligible && !kvShownRef.current && !(navigator.webdriver && kvParamRef.current !== 'auto' && kvParamRef.current !== 'pro');
  // The eye covers amounts in the signed-in app only, never on the front page or a client's page (moneyPrivacy.ts).
  const moneyInApp = Boolean(session) && !loadingSession && !/^\/(q|founder|guides|line-start|connect-sheets)(\/|$)/.test(pathname);
  useLayoutEffect(() => { setMoneyInApp(moneyInApp); }, [moneyInApp]);
  const popupViewer: PopupViewer | null = session?.user?.id && !session.isGuest ? {
    plan: popupPlanOf({ trial: isInFreeTrial, paidTier: isPaidActive ? (subscription!.plan === 'admin_grant' ? 'pro' : paidTierOfPlan(subscription!.plan)) : null }),
    lineLinked: Boolean(notifSettings.lineUserId), createdAt: session.user.created_at ?? null,
  } : null;

  if (MotionStudy && pathname === '/motion-study') return <Suspense fallback={null}><MotionStudy /></Suspense>;
  if (pathname === '/connect-sheets') return loadingSession
    ? <div style={{ minHeight: '100svh', background: '#F3F2F0' }} />
    : <Suspense fallback={<div style={{ minHeight: '100svh', background: '#F3F2F0' }} />}><ConnectSheetsPage account={session && !session.isGuest ? session.user.id : null} /></Suspense>;
  if (pathname === '/line-start') return <Suspense fallback={<div style={{ minHeight: '100svh', background: '#FFFFFF' }} />}><LineStartPage /></Suspense>;
  // A client confirming a quotation from its link: no account, no app chrome (owner, 2026-11-22).
  if (pathname.startsWith('/q/')) return <Suspense fallback={<div style={{ minHeight: '100svh', background: '#F6F3EF' }} />}><QuoteApprovalPage token={decodeURIComponent(pathname.slice(3))} /></Suspense>;
  if (pathname === '/founder') return <Suspense fallback={<div style={{ minHeight: '100svh', background: '#FFFFFF' }} />}><FounderStory /></Suspense>;
  if (pathname === '/guides' || pathname.startsWith('/guides/')) return <Suspense fallback={<div style={{ minHeight: '100svh', background: '#FFFFFF' }} />}><Guides /></Suspense>;
  if (loadingSession) {
    // A refresh by someone who was signed in: lay out the app's skeleton straight away (the page
    // they are on, with the sidebar) instead of a blank screen. First visits keep the loader.
    if (hadSessionBefore()) return <AppShellSkeleton page={activeTab === 'feedback' || activeTab === 'assistant' ? 'settings' : activeTab} />;
    return showSessionLoader ? <FullPageLoader /> : null;
  }

  // Let legacy one-hour recovery links reach Login so it can immediately
  // remove their secret query parameter, even when a session already exists.
  const legacyRecoveryParams = pathname === '/login' ? new URLSearchParams(window.location.search) : null;
  if (pathname === '/recover' || legacyRecoveryParams?.has('r') || legacyRecoveryParams?.has('recover')) {
    return <Login darkMode={darkMode} setDarkMode={setDarkMode} onGuestLogin={handleGuestLogin} />;
  }

  if (session?.user?.accountPaused) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-bg px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-white p-8 text-center shadow-xl">
          <Mascot mood="wave" size={72} />
          <h1 className="mt-4 font-display text-2xl font-black text-brand-text">{session.user.accountClosureKind === 'deletion' ? tr("บัญชีอยู่ระหว่างรอลบ") : tr("บัญชีพักใช้งานอยู่")}</h1>
          <p className="mt-3 text-sm leading-relaxed text-brand-muted">
            {session.user.accountClosureKind === 'deletion' ? tr("บัญชีใช้งานไม่ได้แล้ว ข้อมูลยังอยู่ 30 วัน หากต้องการกู้คืน โปรดขอลิงก์และรหัสจากผู้ดูแลระบบ แล้วใช้อีเมลสำรองที่ยืนยันไว้ก่อนครบกำหนด หลังจากนั้นข้อมูลจะถูกลบถาวร") : tr("ข้อมูลของคุณยังอยู่ครบ หากไม่เปิดใช้งานภายใน 30 วัน บัญชีและข้อมูลส่วนตัวจะถูกลบถาวรในรอบประมวลผลถัดไป เราจะส่งอีเมลเตือนวันละครั้งใน 3 วันสุดท้าย")}
            {session.user.accountDeleteAfter && tr(" เหลือ {0} วัน (ครบกำหนด {1} น.)", Math.max(0, Math.ceil((new Date(session.user.accountDeleteAfter).getTime() - Date.now()) / 86_400_000)), new Date(session.user.accountDeleteAfter).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' }))}
          </p>
          {session.user.accountClosureKind !== 'deletion' && (!session.user.accountDeleteAfter || new Date(session.user.accountDeleteAfter).getTime() > Date.now()) && (
            <button type="button" onClick={async () => {
              const result = await authClient.auth.reactivateAccount();
              if (result.error) triggerAlert(tr("เปิดใช้บัญชีไม่สำเร็จ"), result.error.message);
            }} className="mt-6 w-full rounded-xl bg-[#E65F2B] px-4 py-3 font-bold text-white hover:bg-[#D8551F]">{tr("เปิดใช้บัญชีอีกครั้ง")}</button>
          )}
          <button type="button" onClick={() => void handleSignOut()} className="mt-3 w-full rounded-xl border border-brand-border px-4 py-3 font-bold text-brand-text hover:bg-brand-faint">{tr("ออกจากระบบ")}</button>
        </div>
        <CustomDialog dialog={dialog} onClose={() => setDialog(prev => ({ ...prev, isOpen: false }))} />
      </main>
    );
  }

  if (switchingFinance && session) {
    return showFinanceSwitchLoader ? <FullPageLoader title={tr("กำลังย้ายไปพื้นที่ทำงานใหม่…")} messages={[tr("กำลังโหลดข้อมูลของพื้นที่ใหม่")]} /> : null;
  }

  if (!session) {
    const rootSegments = pathname.split('/').filter(Boolean);
    if (rootSegments.length === 0) {
      return <><LandingPage onNavigate={(path) => navigatePath(path)} /><LandingPopups onNavigate={path => { window.location.assign(path); }} /></>;
    }
    return (
      <>
        <Login darkMode={darkMode} setDarkMode={setDarkMode} onGuestLogin={handleGuestLogin} />
      </>
    );
  }

  if (addingAccount && !session.isGuest) {
    return <Login darkMode={darkMode} setDarkMode={setDarkMode} onGuestLogin={handleGuestLogin}
      addAccount={{ email: addingAccount.email, onCancel: () => setAddingAccount(null) }} />;
  }

  if (pathname === '/line-documents') {
    // LINE's แนบเอกสาร tile opens this page; every account has it since the vault opened to all (2026-10-31).
    if (!isPhaseOneFeatureAvailable('vault', fullFeatureAccess)) return <ContentLoadingSkeleton page="dashboard" />;
    if (session.isGuest) return <Login darkMode={darkMode} setDarkMode={setDarkMode} onGuestLogin={handleGuestLogin} />;
    if (financeOwner !== session.user.id || loadedFinanceOwner !== financeOwner) {
      return cloudSyncStatus === 'failed'
        ? <main className="flex h-dvh items-center justify-center bg-brand-bg p-6 text-brand-text"><div className="text-center"><p>{tr("เปิดเอกสารไม่สำเร็จ กรุณาลองอีกครั้ง")}</p><button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-xl bg-[#E65F2B] px-5 py-3 font-semibold text-white">{tr("ลองอีกครั้ง")}</button></div></main>
        : <FullPageLoader title={tr("กำลังเปิดเอกสารของคุณ…")} />;
    }
    return <VaultProvider key={financeOwner} financeKey={financeOwner} available tier={isGuestProPreview ? 'free' : limitTier}
      jobs={jobs} expenses={expenses} onUpgrade={() => navigatePath('/plans')} triggerConfirm={triggerConfirm} triggerAlert={triggerAlert}>
      <Suspense fallback={<FullPageLoader title={tr("กำลังเปิดเอกสารของคุณ…")} />}><LineDocumentsPage financeKey={financeOwner} jobs={jobs} expenses={expenses} /></Suspense>
      <CustomDialog dialog={dialog} onClose={() => setDialog(prev => ({ ...prev, isOpen: false }))} />
    </VaultProvider>;
  }

  return (
    // Phones take the height that is really visible (app/visibleHeight.ts): a browser toolbar drawn over the page hid the tab bar.
    <div className={`app-shell ${isPhone ? '' : 'h-screen '}bg-brand-bg flex lg:flex-row flex-col overflow-hidden`} style={isPhone ? PHONE_HEIGHT : undefined}>
      <DocumentLock phone={isPhone} />
      <button type="button" onClick={() => { const main = document.getElementById('main-content'); main?.focus(); main?.scrollIntoView({ behavior: 'smooth' }); }} className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-100 focus:rounded-xl focus:bg-white focus:p-3 focus:text-stone-900">{tr("ข้ามไปเนื้อหา")}</button>

      {/* 💻 iPad / MacBook / PC Desktop Sidebar (Hidden on mobile devices) -- own scroll region so
          it stays put while the main content (e.g. a 100-job list) scrolls independently */}
      <aside className={`app-sidebar lg-glass hidden lg:flex flex-col w-60 shrink-0 select-none my-3 ml-3 rounded-[28px] px-3 pt-5 pb-3 relative overflow-y-auto no-scrollbar${chatFocus ? ' is-folded' : ''}`} aria-hidden={chatFocus || undefined} inert={chatFocus || undefined}>
        <ChristmasSidebar />
        <div className="app-sidebar-top mb-7 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateTab('dashboard')}
            className="flex items-center gap-2.5 px-2 cursor-pointer text-left hover:opacity-80 transition-opacity"
            title={t("nav.backToDashboard")}
          >
            <BrandLockup size={27} />
          </button>
          {/* On every page: covers every amount in the app (owner, 2026-12-23). */}
          <MoneyEye className="-my-1.5 mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-brand-muted transition-colors hover:bg-brand-faint hover:text-brand-text cursor-pointer" />
        </div>

        {/* Desktop Sidebar Navigation List */}
        <nav className="space-y-1 flex-1">
          {renderNavGroup('core', false)}

          {renderNavGroup('more', false)}

        </nav>

        {isDesktop && setupWheel('sidebar')}

        <div className="mt-3 border-t border-black/[0.08] pt-3 dark:border-white/10">
          <nav className="space-y-1" aria-label={tr("อัปเกรดและตั้งค่า")}>
            {navItems.filter(item => item.group === 'bottom').map(item => renderNavButton(item, false))}
          </nav>
          {isDesktop && (
            // One account card: which finance account is open, then who is signed in.
            <div className="app-account-card mt-3 rounded-[18px] border border-white/90 bg-white/70 p-1 dark:border-white/10 dark:bg-white/[0.05]">
              {fullFeatureAccess && !session.isGuest && (<div className="app-account-picker">
                <FinanceWorkspacePicker variant="row" account={session.user.id} groupId={financeGroupId} busy={switchingFinance} onChange={switchFinance}/>
                <div className="mx-2 my-1 border-t border-brand-border" />
              </div>)}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsProfileMenuOpen(open => !open)}
                  aria-label={tr("เปิดเมนูโปรไฟล์")}
                  aria-expanded={isProfileMenuOpen}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-brand-faint cursor-pointer"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-faint text-brand-muted">
                    {userAvatar ? <img src={userAvatar} className="h-full w-full object-cover" alt="" /> : <User className="h-4 w-4" />}
                  </span>
                  <span className="app-account-name min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold leading-tight text-brand-text">
                      {routeContext?.profile.displayName || session.user.email?.split('@')[0] || tr("บัญชีของฉัน")}
                    </span>
                  </span>
                  <MoreHorizontal className="app-account-more h-4 w-4 shrink-0 text-brand-muted" />
                </button>
                {renderProfileMenu('bottom-full inset-x-0 mb-2')}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Tablets: the slide-out drawer, as before. Phones use the mobile design's tools screen instead. */}
      <AnimatePresence>
        {isMobileMenuOpen && !isPhone && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[999] lg:hidden"
            />

            {/* Sidebar content */}
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 220 }}
              className="fixed inset-y-0 left-0 w-72 bg-brand-white dark:bg-stone-900 border-r border-brand-border/40 dark:border-neutral-800 z-[1000] p-6 flex flex-col justify-between shadow-2xl lg:hidden select-none"
            >
              <div className="space-y-6">
                {/* Drawer Header */}
                <div className="flex items-center justify-between pb-4 border-b border-brand-border/20">
                  <button
                    type="button"
                    onClick={() => {
                      navigateTab('dashboard');
                      setIsMobileMenuOpen(false);
                    }}
                    className="flex items-center gap-2.5 cursor-pointer text-left"
                    title={t("nav.backToDashboard")}
                  >
                    <BrandLockup size={27} />
                  </button>
                  <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-1.5 rounded-xl bg-brand-faint hover:bg-brand-border/30 text-brand-muted hover:text-brand-text transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Navigation Links inside Drawer */}
                <nav className="space-y-1.5">
                  {renderNavGroup('core', true)}

                  {renderNavGroup('more', true)}

                  {navItems.filter(item => item.group === 'bottom').map(item => renderNavButton(item, true))}
                </nav>
              </div>

              <div className="space-y-4">
                {/* User profile inside Drawer */}
                <div className="p-3 rounded-2xl bg-brand-faint/40 dark:bg-neutral-800/20 border border-brand-border/20 dark:border-neutral-800/40 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-blue-acc/15 dark:bg-[#FFA473]/15 flex items-center justify-center text-[#E65F2B] dark:text-[#FFA473] font-extrabold text-xs shrink-0 overflow-hidden">
                      {userAvatar ? (
                        <img src={userAvatar} className="w-full h-full object-cover" alt="User Avatar" />
                      ) : (
                        <User className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-brand-muted truncate font-extrabold">
                        {session?.user?.email}
                      </p>
                    </div>
                  </div>

                  {session && (
                    <button
                      type="button"
                      onClick={() => { navigateTab('plans'); setIsMobileMenuOpen(false); }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold flex items-center gap-1.5 bg-brand-bg border border-brand-border/40 hover:border-brand-border transition-colors cursor-pointer"
                    >
                      {isGuestProPreview ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                          <span className="font-display font-black text-indigo-600 dark:text-indigo-400">{t('plans.guestPreviewBadge')}</span>
                        </>
                      ) : isPaidActive ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                          <span className="text-emerald-600 dark:text-emerald-400 font-display font-black inline-flex items-center gap-1">{paidBadge}</span>
                          {subscription?.currentPeriodEnd && (
                            <span className="text-[9px] text-brand-muted ml-auto font-mono">
                              {t('sidebar.until', { date: new Date(subscription.currentPeriodEnd).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }) })}
                            </span>
                          )}
                        </>
                      ) : isInFreeTrial ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse shrink-0" />
                          <span className="text-indigo-600 dark:text-indigo-400 font-display font-black inline-flex items-center gap-1">{t('plans.freeTrialBadge')}</span>
                          {trialEndsAt && (
                            <span className="text-[9px] text-brand-muted ml-auto font-mono">
                              {t('sidebar.until', { date: trialEndsAt.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }) })}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="w-2 h-2 rounded-full bg-[#E65F2B] shrink-0" />
                          <span className="text-brand-muted">FREE</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      triggerConfirm(
                        tr("ออกจากระบบ"),
                        tr("คุณต้องการออกจากระบบจากแอปพลิเคชันหรือไม่?"),
                        async () => {
                          await handleSignOut();
                        }
                      );
                    }}
                    className="w-full py-1.5 px-3 bg-pink-bg hover:bg-pink-bg/80 text-pink-acc border border-pink-acc/10 rounded-xl text-[10px] font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>{tr("ออกจากระบบ")}</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* 📱 / 💻 Main Section: Handles responsive paddings & maximum constraints */}
      <div className={`asx-panel-host flex-1 flex flex-col min-h-0 min-w-0 relative overflow-hidden bg-brand-bg ${isPhone ? '' : chatFocus ? 'h-screen pb-3' : 'h-screen pb-6 lg:pb-6'}${chatFocus ? ' is-chat-focus' : ''}`} style={isPhone ? PHONE_HEIGHT : undefined}>
        
        <ChristmasShell />
        {/* Floating menu + account controls for screens without the sidebar. */}
        {!isDesktop && !isPhone && (
        <div className={`pointer-events-none absolute inset-x-0 top-0 flex select-none items-start justify-between p-3 ${isProfileMenuOpen ? 'z-[110]' : 'z-40'}`}>
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="app-menu-float pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-brand-border/60 bg-brand-white/90 text-brand-muted shadow-sm backdrop-blur-md transition-all hover:text-brand-text lg:hidden"
            title={t('header.openMenu')}
          >
            <Menu className="h-4.5 w-4.5 text-[#E65F2B] dark:text-[#FFA473]" />
          </button>

          <div className="group pointer-events-auto flex items-center justify-end gap-2">
            {fullFeatureAccess && !session.isGuest && (
              <div className={`overflow-hidden transition-all duration-300 ease-out ${isProfileMenuOpen ? 'max-w-[220px] translate-x-0 opacity-100' : 'max-w-0 translate-x-3 opacity-0 group-hover:max-w-[220px] group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:max-w-[220px] group-focus-within:translate-x-0 group-focus-within:opacity-100'}`}>
                <FinanceWorkspacePicker account={session.user.id} groupId={financeGroupId} busy={switchingFinance} onChange={switchFinance}/>
              </div>
            )}
            {setupWheel('bar')}
            <MoneyEye className="app-menu-float flex h-10 w-10 items-center justify-center rounded-full border border-brand-border/60 bg-brand-white/90 text-brand-muted shadow-sm backdrop-blur-md transition-all hover:text-brand-text" />
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen(open => !open)}
                className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-[#E65F2B]/15 bg-[#E65F2B] text-white shadow-sm transition-all hover:shadow-md active:scale-95"
                aria-label={tr("เปิดเมนูโปรไฟล์")}
                aria-expanded={isProfileMenuOpen}
              >
                {userAvatar ? <img src={userAvatar} className="h-full w-full object-cover" alt="User Avatar" /> : <User className="h-4.5 w-4.5" />}
              </button>
              {renderProfileMenu('right-0 top-12 w-64')}
            </div>
          </div>
        </div>
        )}

        {/* Phones: the top bar from the mobile design. Account and workspace controls live on the tools screen. */}
        {/* แจ้งปัญหา on a phone is the chat alone, no top bar or tab bar (owner, 2026-12-07: "เหลือแค่แชท"). */}
        {isPhone && !phoneFeedbackChat && (
          <MobileHeader
            setup={setupWheel('phone')}
            alertsAccess={notificationsAccess}
            dark={darkMode}
            onToggleTheme={toggleDarkMode}
            alerts={dueReminderJobs.length}
            onOpenAlerts={() => { setIsMobileMenuOpen(false); navigateTab('receivables'); }}
            onHome={() => { setIsMobileMenuOpen(false); setPhoneFinance(false); navigateTab('dashboard'); }}
            // On the overview the bar joins the hero below it: greeting and avatar instead of the logo.
            greeting={activeTab === 'dashboard' && !isMobileMenuOpen ? {
              name: routeContext?.profile.displayName || session?.user?.email?.split('@')[0] || tr("บัญชีของฉัน"),
              avatarUrl: userAvatar || undefined,
              onOpen: () => (navItems.some(item => item.key === 'settings') ? navigateTab('settings') : setIsMobileMenuOpen(true)),
            } : undefined}
            // Every phone page has a terracotta header under the bar, like the overview (owner, 2026-10-20: one mood).
            hero
            over={boardCrowned && (activeTab === 'calendar' || activeTab === 'jobs') && !isMobileMenuOpen}
            eye={activeTab !== 'dashboard' || Boolean(phoneStart) || isMobileMenuOpen}
            // หน้าแรก: เลขากระรอก's ask box in the header, the squirrel in the plan's outfit (owner's pick, 2026-12-06).
            ask={activeTab === 'dashboard' && phoneStart && startHas('assistant') && !isMobileMenuOpen
              ? <AskBox outfit={planTier === 'free' ? 'none' : planTier} onOpen={startOpen('assistant')} onIdle={() => prefetchFeature('assistant')} /> : undefined}
          />
        )}

        {/* Scrollable Container with responsive max widths */}
        <div id="main-content" tabIndex={-1} role="main" inert={switchingFinance} className={`app-content-panel min-h-0 min-w-0 flex-1 overflow-y-auto ${chatFocus ? 'px-3 pt-3 pb-0' : `px-4 sm:px-6 lg:px-8 xl:px-10 ${isPhone ? 'pt-[10px]' : 'pt-16'} pb-6 lg:pb-8`} no-scrollbar bg-brand-bg text-brand-text w-full max-w-none ${chatFocus ? '' : activeTab === 'dashboard' ? 'lg:pt-6' : 'lg:pt-8'}${isPhone ? ' ksm-home-scroller' : ''}${showBuddy && !isPhone ? ' has-buddy' : ''}`}>
          {(activeTab === 'assistant' || assistantFollowing) && <Suspense fallback={null}>
            <div className={activeTab !== 'assistant' ? 'asx-follow-panel' : isPhone ? 'asx-page-enter' : undefined}>
              <AssistantChat key={financeOwner} mobile={isPhone} isPro={hasPaidPlan} newcomer={newcomer} accountId={!financeGroupId ? session.user.id : undefined}
                workspaceSlug={assistantWorkspaceSlug} fullFeatureAccess={fullFeatureAccess} floating={activeTab !== 'assistant'}
                onExpand={() => navigateTab('assistant')} onBack={() => { setIsMobileMenuOpen(false); navigateTab(chatReturnTab.current); }}
                onExit={() => { setAssistantFollowing(false); if (activeTab === 'assistant') navigateTab(chatReturnTab.current); }} focus={chatFocus} previewTools={fullFeatureAccess}
                onPreviewBirth={fullFeatureAccess && isPro ? () => { setAssistantFollowing(false); navigateTab('dashboard'); window.setTimeout(() => setBirthOpen(true), 500); } : undefined}
                onPreviewGuide={fullFeatureAccess && showProGuide ? () => { setAssistantFollowing(false); navigateTab('dashboard'); window.setTimeout(() => setProGuidePractice(value => value + 1), 300); } : undefined}
                onOpenNotifications={() => { setAssistantFollowing(false); setSettingsEntry(entry => ({ view: 'notif', n: entry.n + 1 })); navigateTab('settings'); }}
                onUpgrade={() => { setAssistantFollowing(false); navigateTab('plans'); }}
                onNavigate={(path, carry) => navigateAssistant(path, true, carry)} onAutoNavigate={path => navigateAssistant(path, true)} transport={assistantTransport}
                liveNote={fullFeatureAccess ? assistantNote ?? undefined : undefined} lineInbox={lineInbox}
                handoff={activeTab === 'assistant' ? chatHandoff : null} onHandoff={() => setChatHandoff(null)} connecting={assistantChecking} briefing={briefing} />
            </div>
          </Suspense>}
          {/* Document vault for the open finance workspace, shared by Documents, Jobs and Tax */}
          <VaultProvider
            key={financeOwner}
            financeKey={financeOwner}
            available={isPhaseOneFeatureAvailable('vault', fullFeatureAccess) && !session.isGuest && Boolean(financeOwner)}
            tier={isGuestProPreview ? 'free' : limitTier}
            newcomer={newcomer}
            jobs={jobs}
            expenses={expenses}
            onUpgrade={() => navigateTab('plans')}
            triggerConfirm={triggerConfirm}
            triggerAlert={triggerAlert}
          >
          {!session.isGuest && expenses.length > 0 && (
            <Suspense fallback={null}>
              <SubstituteReceiptKeeper expenses={expenses} settings={settings} enabled={loadedFinanceOwner === financeOwner}
                // The business profile's name (the real one), known before anything is made so no file is made twice under two
                // names; without one, a personal account falls back to its display name, a shared workspace to the names set in it.
                ownName={receiptKeeperName} />
            </Suspense>
          )}
          {!session.isGuest && loadedFinanceOwner !== financeOwner && cloudSyncStatus !== 'failed' && activeTab !== 'feedback' && activeTab !== 'assistant'
            ? <ContentLoadingSkeleton page={activeTab} />
            : <Suspense fallback={<ContentLoadingSkeleton page={activeTab === 'feedback' || activeTab === 'assistant' ? 'settings' : activeTab} />}>
          {/* Phones keep the terracotta header solid between pages (mobile.css fades only the content under it). */}
          <div key={`${financeOwner}:${activeTab}`} className={activeTab === 'invoice' || isPhone ? undefined : 'app-tab-enter'}>
          {/* Phones: tool pages open from the menu, so they lead back to it, on the same terracotta header as
              every other page (owner, 2026-10-20). Pages with a summary draw that header themselves
              (PHONE_OWN_HEADER); บอกเรา draws its own header with a back button. */}
          {isPhone && !['dashboard', 'jobs', 'calendar', ...PHONE_OWN_HEADER].includes(activeTab) && !(activeTab === 'feedback' && !session.isGuest) && activeTab !== 'assistant' && (
            <MobilePageHero title={PHONE_PAGE_TITLES[activeTab] ? tr(PHONE_PAGE_TITLES[activeTab]!) : t(`nav.${activeTab}`)} onBack={openPhoneMenu} />
          )}
          {/* On phones the overview draws its own heading and month row (the mobile design). */}
          {activeTab === 'dashboard' && !isPhone && (
            <PageHeader page="dashboard" id="dashboard-title" className="mb-4" keepTitle>
              <div className="contents sm:flex sm:items-center sm:justify-end sm:gap-2">
                {/* Phones: its own full-width row under the title; wider screens: before the bell. */}
                <div className="order-last w-full sm:order-none sm:w-auto">
                  <DashboardPeriodPicker monthKey={dashboardMonthKey} onChange={setDashboardMonthKey} />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {notificationsAccess && <button
                    type="button"
                    onClick={() => navigateTab('receivables')}
                    className="lg-glass flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-muted transition-colors hover:text-brand-text cursor-pointer"
                    aria-label={dueReminderJobs.length ? tr("การแจ้งเตือน: ถึงเวลาตามเงิน {0} รายการ", dueReminderJobs.length) : tr("การแจ้งเตือน")}
                    title={dueReminderJobs.length ? tr("ถึงเวลาตามเงิน {0} รายการ", dueReminderJobs.length) : tr("ดูเงินที่ต้องติดตาม")}
                  >
                    <Bell className="h-4 w-4" />
                    {dueReminderJobs.length > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E65F2B] px-1 text-[9px] font-semibold text-white">
                        {dueReminderJobs.length}
                      </span>
                    )}
                  </button>}
                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="lg-glass flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-muted transition-colors hover:text-brand-text cursor-pointer"
                    title={darkMode ? tr("เปลี่ยนเป็นโหมดสว่าง") : tr("เปลี่ยนเป็นโหมดมืด")}
                    aria-label={darkMode ? tr("เปลี่ยนเป็นโหมดสว่าง") : tr("เปลี่ยนเป็นโหมดมืด")}
                  >
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </PageHeader>
          )}

          {/* While the account's data loads (a refresh included) every page shows its own skeleton;
              the text box below is only for a load that failed. */}
          {!session.isGuest && loadedFinanceOwner!==financeOwner && cloudSyncStatus!=='failed' && !['groups','plans','adminDashboard','feedback','assistant'].includes(activeTab) ? (
            <ContentLoadingSkeleton page={activeTab === 'feedback' || activeTab === 'assistant' ? 'settings' : activeTab} includeHeader={activeTab !== 'dashboard'} />
          ) : !session.isGuest && loadedFinanceOwner!==financeOwner && !['groups','plans','adminDashboard','feedback','assistant'].includes(activeTab) ? (
            <div role="alert" className="rounded-3xl border border-brand-border bg-brand-white p-8 text-center">
              <p className="font-bold text-brand-text">{tr("โหลดบัญชีการเงินไม่สำเร็จ")}</p>
              {lastCloudError && <p role="alert" className="mt-3 text-sm text-red-600">{lastCloudError}</p>}
              {cloudSyncStatus==='failed' && <button className="mt-4 rounded-xl bg-brand-green-acc px-4 py-2 font-bold" onClick={()=>void loadCloudData(session.user.email)}>{tr("ลองโหลดอีกครั้ง")}</button>}
            </div>
          ) : <div>
              {activeTab === 'dashboard' && (
                <DashboardTab
                  fullFeatureAccess={fullFeatureAccess}
                  receivablesAccess={receivablesAccess}
                  quotationAccess={quotationAccess}
                  jobs={workJobs}
                  goals={goals}
                  settings={settings}
                  expenses={expenses}
                  onSwitchTab={(id: string) => { if (NAV_ITEMS.some(item => item.key === id)) navigateTab(id as TabKey); }}
                  statuses={statuses}
                  selectedMonthKey={dashboardMonthKey}
                  onEditJob={handleEditJob}
                  onViewJob={handleViewJob}
                  onOpenCalendar={(dateKey?: string) => { setCalendarFocusDate(dateKey ?? null); navigateTab('calendar'); }}
                  userEmail={session?.user?.email || 'user@example.com'}
                  notifSettings={notifSettings}
                  triggerAlert={triggerAlert}
                  triggerConfirm={triggerConfirm}
                  onQuickRecord={(mode) => {
                    if (mode === 'income') {
                      openAddJob();
                      navigateTab('jobs');
                    } else {
                      if (!addingRefused()) setAutoOpenAddExpense(true);
                      navigateTab('incomeExpense');
                    }
                  }}
                  mobile={isPhone}
                  monthPicker={<DashboardPeriodPicker monthKey={dashboardMonthKey} onChange={setDashboardMonthKey} compact labelOnly />}
                  onOpenTools={() => setIsMobileMenuOpen(true)}
                  phoneStart={phoneStart}
                  plan={planTier}
                  phoneFinanceMenu={phoneFinanceMenu}
                  deskBanners={isPhone ? undefined : homeBanners}
                />
              )}

              {activeTab === 'feedback' && !(isPhone && isMobileMenuOpen) && <FeedbackPage userId={session.user.id} isGuest={!!session.isGuest} onSignIn={() => void handleSignOut()} mobile={isPhone} bare={phoneFeedbackChat} onBack={() => { navigateTab('dashboard'); setIsMobileMenuOpen(true); }} />}
              {activeTab === 'jobs' && (
                    <JobsTab
                      fullFeatureAccess={fullFeatureAccess}
                      jobs={workJobs}
                      reminderAccess={session?.isGuest || financeGroupId ? undefined : {
                        tier: reminderTier, line: lineOpen, lineLinked: Boolean(notifSettings.lineUserId), others: settings.appointments ?? [],
                        onConnectLine: () => { setSettingsEntry(entry => ({ view: 'line', n: entry.n + 1 })); navigateTab('settings'); },
                      }}
                      onSheetSync={handleSheetSync}
                      sheetSeen={settings.sheetSeen}
                      onSheetSend={financeGroupId ? undefined : records => sendRecordsToSheet('job', records, true)}
                      sheetBusy={sheetBusy}
                      onAddJob={job => handleAddJob(job)}
                      onEditJob={handleEditJob}
                      onCreateJob={job => handleAddJob(job, true)}
                      onSwitchView={navItems.some(item => item.key === 'calendar') ? openWorkView : undefined}
                      onTradeBoard={navItems.some(item => item.key === 'calendar') ? takeTradeBoard : undefined}
                      onCloseTradeTip={closeTradeTip}
                      onAskBuddy={showBuddy ? askBuddy : undefined}
                      onDressBoard={dressBoard}
                      onCrown={setBoardCrowned}
                      onDeleteJob={handleDeleteJob}
                      settings={settings}
                      onChangeStages={updateWorkStages}
                      onChangeColumns={updateJobColumns} onChangePartColumns={updatePartColumns}
                      onDropTemplate={id => setSettings(prev => ({ ...prev, workTemplates: (prev.workTemplates ?? []).filter(set => set.id !== id) }))}
                      isAddJobOpen={isAddJobOpen}
                      addJobDate={addJobDate}
                      onOpenAddJob={() => { setAddJobDate(null); openAddJob(); }}
                      onCloseAddJob={() => { setIsAddJobOpen(false); setAddJobDate(null); }}
                      statuses={statuses}
                      setStatuses={setStatuses}
                      jobTypes={jobTypes}
                      setJobTypes={setJobTypes}
                      onRenameJobType={handleRenameJobType}
                      triggerAlert={triggerAlert}
                      triggerConfirm={triggerConfirm}
                      triggerPrompt={triggerPrompt}
                      scrollToJobId={scrollToJobId}
                      onScrollToJobHandled={() => setScrollToJobId(null)}
                      editJobId={editJobRequest}
                      onEditJobHandled={clearEditJobRequest}
                      onOpenImport={openImport}
                    />
              )}

              {activeTab === 'split' && (
                <SplitTab
                  onMobileBack={openPhoneMenu}
                  jobs={jobs}
                  goals={goals}
                  expenses={expenses}
                  settings={settings}
                  onAddGoal={handleAddGoal}
                  onDeleteGoal={handleDeleteGoal}
                  onUpdateGoalProgress={handleUpdateGoalProgress}
                  onDeleteGoalTransaction={handleDeleteGoalTransaction}
                  onTransferBetweenGoals={handleTransferBetweenGoals}
                  onUpdateGoal={handleUpdateGoal}
                  onAllocateSavingsToGoal={handleAllocateSavingsToGoal}
                  onAllocateMultipleSavings={handleAllocateMultipleSavings}
                  onUpdateSettings={handleUpdateSettings}
                  onSwitchTab={(id: string) => { if (NAV_ITEMS.some(item => item.key === id)) navigateTab(id as TabKey); }}
                  onImportData={handleImportData}
                  onExportData={handleExportData}
                  onClearAllData={handleClearAllData}
                  triggerAlert={triggerAlert}
                  triggerConfirm={triggerConfirm}
                  triggerPrompt={triggerPrompt}
                  initialSelectedGoalId={initialSelectedGoalId}
                  onClearInitialGoalId={() => setInitialSelectedGoalId(null)}
                  selectedMonthKey={selectedMonthKey}
                />
              )}

              {/* The tax page is Pro's alone (shared/plans.ts taxPage; owner 2026-12-03: "ได้แค่โปร เพราะว่ามันมีค่า AI"). */}
              {activeTab === 'tax' && (
                PLAN_LIMITS[planTier].taxPage ? (
                  <TaxTab
                    assistantAccount={assistantUserId}
                    onOpenAssistant={() => navigateTab('assistant')}
                    jobs={jobs}
                    expenses={expenses}
                    settings={settings}
                    onUpdateSettings={handleUpdateSettings}
                    triggerAlert={triggerAlert}
                    triggerConfirm={triggerConfirm}
                  />
                ) : (
                  <PremiumUpsell
                    feature={t('premium.taxFeature')}
                    description={t('premium.taxDesc')}
                    introEligible={subscription?.introEligible === true}
                    manageSubscription={hasOpenStripeSubscription}
                    onUpgrade={handleUpgrade}
                  />
                )
              )}

              {/* Free accounts issue up to 10 new documents a month (counted and enforced by the API)
                  with a credit line on the page; Pro and trial accounts have neither. */}
              {activeTab === 'invoice' && (
                <InvoiceTab
                  fullFeatureAccess={fullFeatureAccess}
                  key={`${financeOwner || 'guest'}:${assistantDocumentEntry}`}
                  ownerId={session?.isGuest ? undefined : financeOwner}
                  jobs={jobs}
                  triggerAlert={triggerAlert}
                  triggerConfirm={triggerConfirm}
                  freePlan={limitTier === 'free'}
                  plusPlan={limitTier === 'plus'}
                  onUpgradePrompt={openProPromo}
                  onMobileBack={openPhoneMenu}
                  onOpenIssuer={() => { setSettingsEntry(entry => ({ view: 'business', n: entry.n + 1 })); navigateTab('settings'); }}
                />
              )}

              {/* วิเคราะห์รายได้ now lives inside รายงาน; old /insight links open that view. */}
              {(activeTab === 'report' || activeTab === 'insight') && (
                <ReportOverviewTab
                  jobs={jobs}
                  expenses={expenses}
                  onSwitchTab={(id: string) => { if (NAV_ITEMS.some(item => item.key === id)) navigateTab(id as TabKey); }}
                  initialView={activeTab === 'insight' ? 'clients' : reportEntry}
                  isPro={isPro}
                  newcomer={newcomer}
                  onUpgrade={handleUpgrade}
                  triggerAlert={triggerAlert}
                />
              )}

              {activeTab === 'groups' && (
                <GroupsTab
                  key={session.user.id}
                  userId={session.user.id}
                  isGuest={!!session.isGuest}
                  triggerConfirm={triggerConfirm}
                  // Team launches later for small businesses; until then only system admins use the real thing.
                  preview={teamIsPreview}
                  me={{
                    displayName: routeContext?.profile.displayName || session.user.email?.split('@')[0] || tr("คุณ"),
                    publicId: routeContext?.profile.publicId,
                    avatarUrl: userAvatar || undefined,
                    email: session.user.email || undefined,
                  }}
                  onEditProfile={() => navigateTab('settings')}
                />
              )}
              {activeTab === 'adminDashboard' && (
                !session.isGuest && (!routeContext || routeContext.userId !== session.user.id)
                  ? <ContentLoadingSkeleton page="adminDashboard" />
                  : canViewAdminAnalytics
                    ? <AdminDashboardTab
                        key={`${session.user.id}:${adminPageLevel}`}
                        userId={session.user.id}
                        level={adminPageLevel ?? 'admin'}
                        triggerConfirm={triggerConfirm}
                        mobile={isPhone}
                        onMobileBack={openPhoneMenu}
                        onPreviewGuide={adminPageLevel === 'owner' && fullFeatureAccess && showProGuide ? () => { navigateTab('dashboard'); window.setTimeout(() => setProGuidePractice(value => value + 1), 300); } : undefined}
                      />
                    : <div role="alert" className="rounded-2xl border border-brand-border bg-brand-white p-6 text-sm text-brand-muted">{t('admin.noAccess')}</div>
              )}
              {activeTab === 'vault' && <VaultPage jobs={jobs} expenses={expenses} onOpenWht50={() => navigateTab('wht50')} onMobileBack={openPhoneMenu} />}
              {activeTab === 'wht50' && (
                <Wht50Page
                  onMobileBack={openPhoneMenu}
                  jobs={jobs}
                  triggerAlert={triggerAlert}
                  onOpenDocuments={() => navigateTab('invoice')}
                  onOpenVault={() => navigateTab('vault')}
                  onSetNotNeeded={(job, notNeeded) => {
                    // Owner, 2026-11-04: "ปุ่มไม่ต้องตามใบนี้รายงาน". Saved on the job; the LINE reminder and เลขา follow it.
                    handleEditJob(job.id, { wht50NotNeeded: notNeeded }, notNeeded
                      ? { title: tr("ไม่ต้องตามใบ 50 ทวิของงานนี้แล้ว"), message: tr("ไม่อยู่ในรายการยังรอ และไม่ถูกเตือนใน LINE · กลับมาติดตามได้ที่แท็บทั้งหมด") }
                      : { title: tr("กลับมาติดตามใบ 50 ทวิแล้ว"), message: tr("งานนี้อยู่ในรายการยังรออีกครั้ง") });
                  }}
                />
              )}
              {activeTab === 'receivables' && (
                <ReceivablesTab
                  onMobileBack={openPhoneMenu}
                  jobs={jobs}
                  onEditJob={handleEditJob}
                  onViewJob={handleViewJob}
                  triggerAlert={triggerAlert}
                  triggerConfirm={triggerConfirm}
                />
              )}
              {activeTab === 'incomeExpense' && (
                <IncomeExpenseTab
                  onMobileBack={openPhoneMenu}
                  fullFeatureAccess={fullFeatureAccess}
                  jobs={jobs}
                  expenses={expenses}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onAddExpense={handleAddExpense}
                  onEditExpense={handleEditExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onSheetSync={handleSheetExpenseSync}
                  onSheetSend={financeGroupId ? undefined : records => sendRecordsToSheet('expense', records, true)}
                  sheetBusy={sheetBusy}
                  onSwitchTab={(id: string) => { if (NAV_ITEMS.some(item => item.key === id)) navigateTab(id as TabKey); }}
                  onExportData={handleExportData}
                  triggerAlert={triggerAlert}
                  triggerConfirm={triggerConfirm}
                  autoOpenAdd={autoOpenAddExpense}
                  onAutoOpenAddHandled={() => setAutoOpenAddExpense(false)}
                  scrollToExpenseId={scrollToExpenseId}
                  onScrollToExpenseHandled={() => setScrollToExpenseId(null)}
                  receiptForExpenseId={receiptForExpenseId}
                  ownName={issuerName || routeContext?.profile.displayName || session?.user?.email?.split('@')[0] || ''}
                  onReceiptForExpenseHandled={() => setReceiptForExpenseId(null)}
                />
              )}
              {activeTab === 'calendar' && (
                <CalendarTab
                  fullFeatureAccess={fullFeatureAccess}
                  receivablesAccess={receivablesAccess}
                  jobs={workJobs}
                  expenses={expenses}
                  settings={settings}
                  onViewJob={handleViewJob}
                  onEditJob={(id: string) => { setEditJobRequest(id); navigateTab('jobs'); }}
                  onDeleteJob={handleDeleteJob}
                  onAddJob={() => { setAddJobDate(null); openAddJob(); navigateTab('jobs'); }}
                  onAddJobOn={(date: string) => { setAddJobDate(date); openAddJob(); navigateTab('jobs'); }}
                  onCreateJob={job => handleAddJob(job, true)}
                  onChangeStages={updateWorkStages}
                  onOrderColumns={ids => setSettings(prev => { const next = reorderGroups(workStagesOf(prev), prev.stageOrder, ids); return { ...prev, workStages: next.stages, stageOrder: next.order }; })}
                  onChangeStageNames={stageNames => setSettings(prev => ({ ...prev, stageNames }))}
                  onView={setShownWorkView}
                  onCrown={setBoardCrowned}
                  onDressBoard={dressBoard}
                  onChangeColumns={updateJobColumns} onChangePartColumns={updatePartColumns}
                  onDropTemplate={id => setSettings(prev => ({ ...prev, workTemplates: (prev.workTemplates ?? []).filter(set => set.id !== id) }))}
                  jobTypes={jobTypes}
                  onAddJobType={label => setJobTypes(prev => (prev.includes(label) ? prev : [...prev, label]))}
                  openJobId={calendarJob?.id} openPartId={calendarJob?.part}
                  onOpenJobHandled={() => setCalendarJob(null)}
                  onMoveJob={(id, patch, notice) => handleEditJob(id, patch, notice)}
                  onChangeAppointments={updateAppointments}
                  reminderAccess={session?.isGuest || financeGroupId ? undefined : {
                    tier: reminderTier, line: lineOpen, lineLinked: Boolean(notifSettings.lineUserId), others: settings.appointments ?? [],
                    onConnectLine: () => { setSettingsEntry(entry => ({ view: 'line', n: entry.n + 1 })); navigateTab('settings'); },
                  }}
                  onSwitchTab={(id: string) => { if (NAV_ITEMS.some(item => item.key === id)) navigateTab(id as TabKey); }}
                  initialDateKey={calendarFocusDate}
                  linkedView={calendarView.n ? null : calendarLinkView}
                  askedView={calendarView}
                  onAskBuddy={showBuddy ? askBuddy : undefined}
                  onTradeBoard={takeTradeBoard}
                  onCloseTradeTip={closeTradeTip}
                  onInitialDateHandled={() => setCalendarFocusDate(null)}
                />
              )}
              {activeTab === 'plans' && (
                <PlansTab
                  phone={isPhone}
                  isGuestPreview={isGuestProPreview}
                  isPaidActive={isPaidActive}
                  isInFreeTrial={isInFreeTrial}
                  trialEndsAt={trialEndsAt}
                  subscription={subscription}
                  onUpgrade={handleUpgrade}
                  onPromptPay={() => void handleUpgrade('promptpay')}
                  onStopAutoRenewal={() => void handleStopRenewal()}
                  onResumeAutoRenewal={() => void handleResumeRenewal()}
                  licence={webLicence}
                  licenceReady={licenceReady}
                  onBuyLicence={method => void handleUpgrade(method, LICENCE_PERIOD, undefined, false, LICENCE_TIER)}
                  keepsLine={lineOpen}
                  proMonth={proMonth}
                  billUsage={billUsage}
                  checkoutReady={checkoutReady}
                  billingBusy={billingBusy}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsTab
                  jobs={jobs}
                  expenses={expenses}
                  onMobileBack={openPhoneMenu}
                  onOpenMemberCard={memberAccount && planTier !== 'free' ? () => setMemberScene({ mode: 'card', tier: planTier }) : undefined}
                  onPreviewAfterPay={fullFeatureAccess && showProGuide ? tier => {
                    setAssistantFollowing(false);
                    navigateTab('dashboard');
                    setBirthTier(tier);
                    setBirthPaid(true);
                    window.setTimeout(() => setBirthOpen(true), 400);
                  } : undefined}
                  onOpenOnboarding={!session?.isGuest && !financeGroupId ? () => setOnboardingEdit(true) : undefined}
                  onOpenImport={openImport}
                  recentImports={recentImports(jobs, expenses)}
                  onUndoImport={batchId => triggerConfirm(tr("ยกเลิกการนำเข้านี้"), tr("งานและรายจ่ายที่นำเข้าจากไฟล์นี้จะถูกนำออก และรายการที่ไฟล์นี้อัปเดตจะกลับเป็นค่าเดิม ข้อมูลอื่นไม่เปลี่ยน"), () => handleUndoImport(batchId))}
                  fullFeatureAccess={fullFeatureAccess}
                  key={`${financeOwner}:${settingsEntry.n}`}
                  initialView={settingsEntry.view}
                  isGroupFinance={!!financeGroupId}
                  businessProfileOwnerId={session?.isGuest ? undefined : financeOwner}
                  settings={settings}
                  onSwitchTab={(id: string) => { if (NAV_ITEMS.some(item => item.key === id)) navigateTab(id as TabKey); }}
                  onUpdateSettings={handleUpdateSettings}
                  onImportData={handleImportData}
                  onExportData={handleExportData}
                  onClearAllData={handleClearAllData}
                  cloudSyncStatus={cloudSyncStatus}
                  loadCloudData={loadCloudData}
                  onOpenCloudModal={() => setIsCloudModalOpen(true)}
                  session={session}
                  onSignOut={handleSignOut}
                  triggerAlert={triggerAlert}
                  triggerConfirm={triggerConfirm}
                  triggerPrompt={triggerPrompt}
                  userAvatar={userAvatar}
                  onUpdateUserAvatar={handleUpdateUserAvatar}
                  subscription={subscription}
                  isPaidActive={isPaidActive}
                  isInFreeTrial={isInFreeTrial}
                  trialEndsAt={trialEndsAt}
                  notifSettings={notifSettings}
                  onUpdateNotifSettings={setNotifSettings}
                  isPro={isPro}
                  isPlus={isPlus}
                  lineOpen={lineOpen}
                  darkMode={darkMode}
                  onSetDarkMode={setDarkMode}
                  themePref={themePref}
                  onChangeThemePref={saveThemePref}
                  initialSheet={settingsEntry.sheet}
                />
              )}
            </div>}
          </div>
          </Suspense>}
          </VaultProvider>
        </div>

        {isPhone && isMobileMenuOpen && renderMobileMenu()}
        {isPhone && !phoneFeedbackChat && (
          <MobileBottomNav
            calendarAccess={navItems.some(item => item.key === 'calendar')}
            // Pages opened from หน้าแรก's tiles and its ทั้งหมด menu belong under หน้าแรก (owner, 2026-12-06: เมนู left the bar).
            current={isMobileMenuOpen ? 'dashboard' : activeTab === 'dashboard' ? (phoneFinance ? 'finance' : 'dashboard') : activeTab === 'calendar' ? (shownWorkView === 'calendar' ? 'calendar' : 'jobs') : activeTab === 'jobs' || activeTab === 'incomeExpense' ? activeTab : 'dashboard'}
            onSelect={tab => {
              if (tab === 'menu') { setIsMobileMenuOpen(true); return; }
              setIsMobileMenuOpen(false);
              // หน้าแรก and การเงิน are the two faces of the overview tab.
              if (tab === 'dashboard' || tab === 'finance') { setPhoneFinance(tab === 'finance'); navigateTab('dashboard'); return; }
              navigateTab(tab);
            }}
            onAddJob={() => { setIsMobileMenuOpen(false); openAddJob(); navigateTab('jobs'); }}
            // On the documents page the middle button issues a document (owner, 2026-11-03: "ปุ่มออกเอกสารใหม่อยู่ลึกไป
            // ... เอามาแทนปุ่มเพิ่มงานเวลาเข้าไปในฟีเจอร์เอกสาร").
            add={activeTab === 'invoice' && !isMobileMenuOpen ? { label: tr("ออกเอกสาร"), glyph: 'document', hint: newDocumentHint, onClick: () => { setNewDocumentHint(false); requestNewDocument(); } } : undefined}
          />
        )}
        {showBuddy && (
          <Suspense fallback={null}>
            <AssistantBuddy key={financeOwner} accountId={!financeGroupId ? session.user.id : undefined} workspaceSlug={assistantWorkspaceSlug} fullFeatureAccess={fullFeatureAccess} mobile={isPhone} page={activeTab} pageName={t(navLabelKey(NAV_ITEMS.find(item => item.key === activeTab) ?? { key: 'dashboard', labelKey: 'nav.dashboard' }))}
              // แจ้งปัญหา is a chat with the team, so เลขา's corner squirrel stays out of it (it covered the phone's
              // composer); an open or folded เลขา window stays (owner, 2026-10-28).
              userName={routeContext?.profile.displayName || undefined} hidden={birthOpen || activeTab === 'feedback'} arrival={buddyArrival}
              onOpenChat={handoff => { setChatHandoff(handoff ?? null); navigateTab('assistant'); }} onNavigate={path => navigateAssistant(path)} transport={assistantTransport} connecting={assistantChecking} briefing={briefing}
              carried={buddyCarry} onCarried={() => setBuddyCarry(null)} />
          </Suspense>
        )}
        {/* The team's message to everyone (owner, 2026-11-03): once the account has loaded and nothing else is open. */}
        {session && !session.isGuest && !financeGroupId && (
          <Suspense fallback={null}>
            <BroadcastPrompt key={session.user.id} accountId={session.user.id}
              ready={accountLoaded && !termsWaiting && !onboardingFirst && !onboardingEdit && !birthOpen && !dialog.isOpen && !proKvOpen && !isImportOpen
                && !isProPromoOpen && !accountSwitcherOpen && !isMobileMenuOpen && !popupOpen && !newYearCard && !salesTurn} />
          </Suspense>
        )}
        {salesWindow && (
          <Suspense fallback={null}>
            <SalesWindow kind={salesWindow} thai={language === 'th'} onClose={() => setSalesWindow(null)}
              onPlans={plan => { setSalesWindow(null); setIsAddJobOpen(false); navigateTab('plans'); window.setTimeout(() => document.querySelector(`[data-testid="${plan}-card"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' }), 400); }} />
          </Suspense>
        )}
        {newYearCard && session?.user?.id && !session.isGuest && (
          <Suspense fallback={null}>
            <NewYearCard key={session.user.id} accountId={session.user.id} onDone={newYearCardDone}
              person={{ name: routeContext?.profile.displayName,
                talkMode: (notifSettings as { talkMode?: unknown }).talkMode, talkLearned: (notifSettings as { talkLearned?: unknown }).talkLearned }}
              ready={accountLoaded && Boolean(routeContext) && !termsWaiting && !onboardingFirst && !onboardingEdit && !birthOpen && !dialog.isOpen && !proKvOpen && !isImportOpen
                && !isProPromoOpen && !accountSwitcherOpen && !isMobileMenuOpen && activeTab !== 'plans'} />
          </Suspense>
        )}
        {/* The owner's banners (owner, 2026-12-11): the same quiet moment as the team's message, never on the plans and payment page. */}
        {session && !session.isGuest && !financeGroupId && popupViewer && (
          <Suspense fallback={null}>
            <PopupBanners key={session.user.id} place="app" viewer={popupViewer} onOpenChange={setPopupOpen}
              ready={accountLoaded && !termsWaiting && !onboardingFirst && !onboardingEdit && !birthOpen && !dialog.isOpen && !proKvOpen && !kvWaiting && !newYearCard && !salesTurn && !isImportOpen
                && !isProPromoOpen && !accountSwitcherOpen && !isMobileMenuOpen && activeTab !== 'plans'}
              onNavigate={path => {
                if (assistantWorkspaceSlug && safeAssistantPath(path, { accountId: session.user.id, workspaceSlug: assistantWorkspaceSlug, fullFeatureAccess }, true)) navigateAssistant(path);
                else window.location.assign(path);
              }} />
          </Suspense>
        )}
        {proKvOpen && (
          <Suspense fallback={null}>
            <LineKvBanner onClose={() => setProKvOpen(false)} onConnect={() => { setProKvOpen(false); setSettingsEntry(entry => ({ view: 'line', n: entry.n + 1 })); navigateTab('settings'); }} />
          </Suspense>
        )}
        {showProGuide && session && (
          <Suspense fallback={null}>
            <ProGuide key={session.user.id} accountId={session.user.id} start={proGuideStart} practiceStart={fullFeatureAccess ? proGuidePractice : 0} page={activeTab} mobile={isPhone}
              line={Boolean(notifSettings.lineUserId)} email={Boolean(notifSettings.dailyDigestEnabled)} businessSaved={issuerSaved}
              onGo={step => {
                setAssistantFollowing(false);
                if (step === 'chat') { navigateTab('assistant'); return; }
                setSettingsEntry(entry => ({ view: 'home', n: entry.n + 1 }));
                navigateTab('settings');
              }} />
          </Suspense>
        )}
        {flexOpen && !isPhone && (
          <Suspense fallback={null}>
            <FlexDisplay jobs={jobs} onClose={() => setFlexOpen(false)} invoices={(() => {
              try { const saved = privateCache.getItem(`cashflow_invoices_${financeOwner}`); return saved ? JSON.parse(saved) as Invoice[] : null; } catch { return null; }
            })()} />
          </Suspense>
        )}
        {birthOpen && (
          <Suspense fallback={null}>
            <AssistantBirth name={routeContext?.profile.displayName || undefined} onDone={() => { setBirthPaid(false); finishBirth(); }} paid={birthPaid} tier={birthTier} accountId={session?.user?.id || undefined}
              onShown={info => { roundChecked.current = session?.user?.id || null; markRoundSeen(info, birthTier); }}
              // It lands on the standing squirrel in the corner (the old pill's avatar is gone since 2026-10-27).
              target={() => document.querySelector('.asx-buddy-stand svg, .asx-buddy-stand, .asx-buddy-avatar')?.getBoundingClientRect() ?? null} />
          </Suspense>
        )}

        {memberScene && !birthOpen && (
          <Suspense fallback={null}>
            <MemberArrival mode={memberScene.mode} tier={memberScene.tier} info={memberScene.info} name={routeContext?.profile.displayName || undefined}
              accountId={session?.user?.id || undefined} onShown={info => markRoundSeen(info, memberScene.tier)} onDone={() => setMemberScene(null)}
              target={() => document.querySelector('.asx-buddy-stand svg, .asx-buddy-stand, .asx-buddy-avatar')?.getBoundingClientRect() ?? null} />
          </Suspense>
        )}

        {/* Custom Dialog overlay */}
        <CustomDialog
          dialog={dialog}
          onClose={() => setDialog(prev => ({ ...prev, isOpen: false }))}
        />
        {session && !session.isGuest && (
          <AccountSwitcher open={accountSwitcherOpen} onClose={() => setAccountSwitcherOpen(false)} currentAvatar={userAvatar || undefined}
            onAddAccount={email => { setAccountSwitcherOpen(false); setAddingAccount({ email, from: session.user.id }); }}
            title={isPhone ? tr("บัญชีของฉัน") : undefined}
            extra={isPhone ? (
              // Phones: profile and sign out live with the accounts, iOS grouped-list style.
              <div className="mt-3 overflow-hidden rounded-2xl border border-brand-border">
                {navItems.some(item => item.key === 'settings') && (
                  <button type="button" onClick={() => { setAccountSwitcherOpen(false); setIsMobileMenuOpen(false); setSettingsEntry(entry => ({ view: 'profile', n: entry.n + 1 })); navigateTab('settings'); }}
                    className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[15px] text-brand-text transition-colors hover:bg-brand-faint cursor-pointer">
                    <User className="h-[18px] w-[18px] shrink-0 text-brand-muted" /><span className="flex-1">{tr("โปรไฟล์")}</span><ChevronRight className="h-4 w-4 shrink-0 text-brand-muted" />
                  </button>
                )}
                <button type="button" onClick={() => { setAccountSwitcherOpen(false); setIsMobileMenuOpen(false); triggerConfirm(tr("ออกจากระบบ"), tr("คุณต้องการออกจากระบบจากแอปพลิเคชันหรือไม่?"), async () => { await handleSignOut(); }); }}
                  className="flex min-h-[52px] w-full items-center gap-3 border-t border-brand-border px-4 text-left text-[15px] font-medium text-[#C43A3A] transition-colors hover:bg-[#C43A3A]/[0.06] dark:text-[#F19A9A] cursor-pointer first:border-t-0">
                  <LogOut className="h-[18px] w-[18px] shrink-0" /><span className="flex-1">{tr("ออกจากระบบ")}</span>
                </button>
              </div>
            ) : undefined} />
        )}
        {qrPayment && <DirectQrModal period={qrPayment.period} tier={qrPayment.tier} checkout={qrPayment.checkout}
          amount={qrPayment.tier !== 'plus' && qrPayment.tier !== 'web' && qrPayment.period === 'month' ? proMonth : undefined}
          status={qrPayment.status} error={qrPayment.error} accountId={billingUserId}
          onClose={() => { qrAttempt.current++; setQrPayment(null); setBillingBusy(false); }}
          onRetry={() => { void handleUpgrade('promptpay', qrPayment.period, undefined, false, qrPayment.tier); }} />}
        {preparingCard && !embeddedPayment && <PreparingCardModal tier={preparingCard.tier}
          amount={preparingCard.tier === 'pro' && preparingCard.period === 'month' ? proMonth : checkoutParts(preparingCard.tier, preparingCard.period).total}
          months={checkoutParts(preparingCard.tier, preparingCard.period).months}
          onClose={() => { qrAttempt.current++; setPreparingCard(null); setBillingBusy(false); }}/>}
        {embeddedPayment?.customCard && <CardPaymentModal checkout={embeddedPayment} busy={billingBusy}
          onOptions={options => handleUpgrade('card', embeddedPayment.period, options, true, embeddedPayment.tier ?? 'pro')}
          onClose={() => { qrAttempt.current++; setEmbeddedPayment(null); }} onComplete={handleEmbeddedComplete}/>}
        {embeddedPayment && !embeddedPayment.customCard && <EmbeddedPaymentModal
          checkout={embeddedPayment}
          onClose={() => setEmbeddedPayment(null)}
          onComplete={handleEmbeddedComplete}
          onRetry={() => {
            const previous = embeddedPayment;
            setEmbeddedPayment(null);
            void handleUpgrade(previous.method, previous.period, undefined, false, previous.tier ?? 'pro');
          }}
        />}

        {/* Moving data in as a chat with เลขากระรอก (owner, 2026-10-31): opened from Settings and the Jobs page, on every device. */}
        {isImportOpen && (
          <Suspense fallback={null}>
            <ImportChat
              accountId={session && !session.isGuest ? session.user.id : undefined}
              open={isImportOpen}
              initialFile={importFile}
              onClose={() => { setIsImportOpen(false); setImportFile(null); }}
              jobs={jobs}
              expenses={expenses}
              statuses={statuses}
              jobTypes={jobTypes}
              onImport={handleImportRows}
              onRetrySave={retryImportSave}
              onRestoreBackup={text => triggerConfirm(tr("นำเข้าข้อมูลจากไฟล์สำรอง"), tr("ข้อมูลในไฟล์จะแทนที่ข้อมูลปัจจุบันของหมวดเดียวกัน (งาน รายจ่าย เป้าหมาย การตั้งค่า และเอกสาร) ต้องการนำเข้าหรือไม่?"), () => handleImportData(text))}
              onUndo={handleUndoImport}
              onViewJobs={() => navigateTab('jobs')}
            />
          </Suspense>
        )}

        {/* 🎉 Pro plan promo, shown once/day to non-Pro users */}
        <AnimatePresence>
          {fullFeatureAccess && isProPromoOpen && (
            <Suspense fallback={null}><ProPromoModal
              introEligible={subscription?.introEligible === true}
              manageSubscription={hasOpenStripeSubscription}
              notice={proPromoNotice ?? undefined}
              onUpgrade={() => {
                setIsProPromoOpen(false);
                setProPromoNotice(null);
                handleUpgrade();
              }}
              onViewPlans={() => { setIsProPromoOpen(false); setProPromoNotice(null); navigateTab('plans'); }}
              onClose={() => { setIsProPromoOpen(false); setProPromoNotice(null); }}
            /></Suspense>
          )}
        </AnimatePresence>

        {/* ☁️ Supabase Cloud Sync Setup Guide Modal */}
        <AnimatePresence>
          {isCloudModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="bg-brand-white rounded-3xl p-6 shadow-2xl max-w-lg w-full border border-brand-border/40 dark:border-neutral-800 text-brand-text max-h-[85vh] overflow-y-auto no-scrollbar"
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-2">
                    <div>
                      <h3 className="font-display font-extrabold text-base tracking-tight text-brand-text">
                        {tr("เปิดใช้งานระบบคลาวด์ซิงค์ (Cloud Sync)")}</h3>
                      <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-extrabold uppercase tracking-wide">
                        {tr("ซิงค์ข้อมูลระหว่างคอมและมือถืออัตโนมัติ")}</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setIsCloudModalOpen(false)}
                    className="p-1 px-2.5 rounded-lg bg-brand-faint hover:bg-brand-border/40 text-brand-muted text-xs font-bold cursor-pointer"
                  >
                    {tr("ปิด")}</button>
                </div>

                <div className="space-y-4 text-xs leading-relaxed text-brand-muted dark:text-neutral-300 mt-4">
                  {lastCloudError && (
                    <div className="p-3.5 bg-red-500/10 dark:bg-red-950/20 border border-red-500/20 text-red-700 dark:text-red-400 rounded-2xl flex flex-col gap-1.5 text-[11px] leading-relaxed select-text">
                      <div className="flex gap-1.5 items-center font-extrabold text-red-800 dark:text-red-300">
                        <span>Found Sync Error:</span>
                        <span>{tr("มีปัญหาในการซิงค์ข้อมูล")}</span>
                      </div>
                      <p className="font-mono bg-black/5 dark:bg-black/25 p-2 rounded-xl mt-0.5 text-[10px] break-all border border-red-500/10">
                        {lastCloudError}
                      </p>
                    </div>
                  )}

                  <p>
                    {tr("ยินดีต้อนรับสู่ระบบ")}{' '}<strong className="text-brand-text">{tr("Krarok Cloud Sync")}</strong>{tr("! ข้อมูลทั้งหมดของคุณจะถูกบันทึกและซิงค์อย่างปลอดภัยโดยอัตโนมัติบนระบบคลาวด์แบบ Realtime เพื่อให้คุณสามารถใช้งานแอปพลิเคชันจากหลายอุปกรณ์พร้อมกันได้ทันทีอย่างไร้รอยต่อ")}</p>

                  <div className="bg-brand-faint p-4 rounded-2xl border border-brand-border/30 space-y-3">
                    <h4 className="font-extrabold text-brand-text flex items-center gap-1.5">
                      {tr("ความปลอดภัยและการเก็บข้อมูล:")}</h4>
                    <ul className="list-disc list-inside space-y-1.5 pl-1 font-medium text-brand-muted dark:text-neutral-300">
                      <li><strong>{tr("แยกพื้นที่ข้อมูลส่วนบุคคล:")}</strong> {tr("มีระบบรักษาความปลอดภัยที่แข็งแกร่ง ป้องกันไม่ให้ผู้อื่นเข้าถึงข้อมูลของคุณได้อย่างเด็ดขาด")}</li>
                      <li><strong>{tr("ซิงค์อัตโนมัติในเบื้องหลัง:")}</strong> {tr("เมื่อมีการแก้ไขข้อมูลใดๆ ระบบจะทำการบันทึกลงสู่เซิร์ฟเวอร์แบบดีเลย์ (Debounced Save) ทันทีเพื่อประหยัดพลังงานอินเทอร์เน็ต")}</li>
                      <li><strong>{tr("รองรับโหมดออฟไลน์:")}</strong> {tr("ทำงานได้ดีแม้สัญญานอินเทอร์เน็ตขาดหาย และจะซิงค์ข้อมูลล่าสุดเมื่อกลับมาเชื่อมต่ออีกครั้ง")}</li>
                    </ul>
                  </div>

                </div>

                <div className="mt-5 pt-3 border-t border-brand-border/40 flex justify-end">
                  <button
                    onClick={() => setIsCloudModalOpen(false)}
                    className="py-2.5 px-6 bg-brand-primary text-brand-secondary rounded-2xl text-xs font-extrabold tracking-wide shadow-md hover:shadow-lg transition-all cursor-pointer border border-brand-secondary"
                  >
                    {tr("รับทราบและปิดหน้านี้")}</button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* The new-member questionnaire (นักเรียน / ฟรีแลนซ์ …) was removed on 2026-10-23 (owner: "เราจะรื้อแล้วเราจะทำใหม่").
            Its redo is Welcome Onboarding V1 (2026-10-28) below; ProfileSetupWizard.tsx stays unused, as a reference. */}
        {(onboardingFirst || onboardingEdit) && session?.user && !session.isGuest && (
          <Suspense fallback={null}>
            <WelcomeOnboarding mode={onboardingEdit ? 'edit' : 'first'} mobile={isPhone} accountName={routeContext?.profile.displayName ?? ''}
              showUnreleased={fullFeatureAccess || !/(^|\.)krarok\.com$/.test(window.location.hostname)}
              previous={settings.onboarding ?? null} onFinish={result => saveOnboarding(result, 'COMPLETED')} onSkip={result => saveOnboarding(result, 'SKIPPED')}
              onClose={() => setOnboardingEdit(false)} />
          </Suspense>
        )}

        {termsOpen && consentAccount && <TermsGate key={consentAccount} account={consentAccount} phone={isPhone} onSignOut={() => { void handleSignOut(); }} />}

        <MascotToast />
      </div>
    </div>
  );
}
