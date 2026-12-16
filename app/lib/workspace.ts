export const WORKSPACE_TIME_ZONE = "Africa/Lagos";
export const BUILT_IN_CATEGORIES = ["Personal", "Work", "Creative", "Home"] as const;
export const MAX_CATEGORY_LENGTH = 40;

type CategorizedItem = { category?: string };

export type TaskPeriod = "day" | "week";
export type TaskStatus = "todo" | "doing" | "done";
export type TaskRepeat = "none" | "daily" | "weekdays" | "weekly";
export type WorkspaceScene = "sunset" | "winter";
export type PlannerLayout = "today" | "both" | "combined";
export type TaskView = "list" | "board";
export type PlannerCardStyle = "soft" | "ruled-paper";
export type WorkspaceSettings = {
  backgrounds: { home: WorkspaceScene; creative: WorkspaceScene; settings: WorkspaceScene };
  showDailyFooter: boolean;
  plannerLayout: PlannerLayout;
  dayView: TaskView;
  weekView: TaskView;
  plannerCardStyle?: PlannerCardStyle;
};
export type ResolvedWorkspaceSettings = Omit<WorkspaceSettings, "plannerCardStyle"> & { plannerCardStyle: PlannerCardStyle };

export type RecurringTask = {
  id: string;
  title: string;
  category?: string;
  period: TaskPeriod;
  repeat: Exclude<TaskRepeat, "none">;
  startKey: string;
  active: boolean;
  skippedKeys: string[];
  createdAt: string;
  updatedAt: string;
};

export type Task = {
  id: string;
  title: string;
  period: TaskPeriod;
  periodKey: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  carriedFrom?: string;
  dismissedOn?: string;
  completedAt?: string;
  category?: string;
  recurringTaskId?: string;
};

export type ProjectStatus = "planned" | "active" | "paused" | "complete";

export type CreativeProject = {
  id: string;
  title: string;
  notes: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  category?: string;
};

export type CreativeIdea = {
  id: string;
  title: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type NoteBase = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  archivedAt?: string;
  deletedAt?: string;
};

export type TextNote = NoteBase & {
  type: "text";
  body: string;
};

export type ChecklistItem = {
  id: string;
  text: string;
  completed: boolean;
};

export type ChecklistNote = NoteBase & {
  type: "checklist";
  items: ChecklistItem[];
};

export type Note = TextNote | ChecklistNote;

export type WorkspaceData = {
  version: 1;
  tasks: Task[];
  projects: CreativeProject[];
  ideas: CreativeIdea[];
  notes?: Note[];
  rolloverHandled: Record<string, "carried" | "kept">;
  categories?: string[];
  recurringTasks?: RecurringTask[];
  settings?: WorkspaceSettings;
  categoryCatalog?: string[];
};

const STORAGE_KEY = "daybook-workspace-v1";
const PENDING_SYNC_KEY = `${STORAGE_KEY}:pending-sync`;

export function emptyWorkspace(): WorkspaceData {
  return {
    version: 1,
    tasks: [],
    projects: [],
    ideas: [],
    notes: [],
    rolloverHandled: {},
    categories: [],
    recurringTasks: [],
  };
}

export function getCategoryOptions(categories: string[] = []) {
  const seen = new Set(BUILT_IN_CATEGORIES.map((category) => category.toLocaleLowerCase()));
  return [
    ...BUILT_IN_CATEGORIES,
    ...categories.filter((category) => {
      const key = category.toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  ];
}

export function normalizeCategoryName(value: string, categories: string[] = []) {
  const name = value.trim().replace(/\s+/g, " ").slice(0, MAX_CATEGORY_LENGTH).trimEnd();
  if (!name) return undefined;
  const existing = getCategoryOptions(categories).find((category) => category.toLocaleLowerCase() === name.toLocaleLowerCase());
  return existing ?? name;
}

export function addCustomCategory(categories: string[] = [], category?: string) {
  if (!category || getCategoryOptions(categories).some((existing) => existing.toLocaleLowerCase() === category.toLocaleLowerCase())) {
    return categories;
  }
  return [...categories, category];
}

export function mergeCategoryLists(...lists: Array<string[] | undefined>) {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const categories of lists) {
    for (const category of categories ?? []) {
      const key = category.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(category);
    }
  }
  return merged;
}

export function filterByCategory<T extends CategorizedItem>(items: T[], category: string) {
  if (!category) return items;
  return items.filter((item) => !item.category || item.category === category);
}

function isValidCategory(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_CATEGORY_LENGTH && value === value.trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTask(value: unknown): value is Task {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    (value.period === "day" || value.period === "week") &&
    typeof value.periodKey === "string" &&
    (value.status === "todo" || value.status === "doing" || value.status === "done") &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.carriedFrom === undefined || typeof value.carriedFrom === "string") &&
    (value.dismissedOn === undefined || (typeof value.dismissedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.dismissedOn))) &&
    (value.completedAt === undefined || (typeof value.completedAt === "string" && Number.isFinite(Date.parse(value.completedAt)))) &&
    (value.category === undefined || isValidCategory(value.category)) &&
    (value.recurringTaskId === undefined || typeof value.recurringTaskId === "string")
  );
}

function isProject(value: unknown): value is CreativeProject {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.notes === "string" &&
    (value.status === "planned" || value.status === "active" || value.status === "paused" || value.status === "complete") &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.category === undefined || isValidCategory(value.category))
  );
}

function isIdea(value: unknown): value is CreativeIdea {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.notes === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isNoteBase(value: Record<string, unknown>) {
  return typeof value.id === "string" && typeof value.title === "string" &&
    typeof value.createdAt === "string" && typeof value.updatedAt === "string" &&
    typeof value.pinned === "boolean" &&
    (value.archivedAt === undefined || typeof value.archivedAt === "string") &&
    (value.deletedAt === undefined || typeof value.deletedAt === "string");
}

function isNote(value: unknown): value is Note {
  if (!isRecord(value) || !isNoteBase(value)) return false;
  if (value.type === "text") return typeof value.body === "string";
  return value.type === "checklist" && Array.isArray(value.items) && value.items.every((item) =>
    isRecord(item) && typeof item.id === "string" && typeof item.text === "string" && typeof item.completed === "boolean");
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isRecurringTask(value: unknown): value is RecurringTask {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.title === "string" &&
    (value.category === undefined || isValidCategory(value.category)) &&
    (value.period === "day" || value.period === "week") &&
    (value.repeat === "daily" || value.repeat === "weekdays" || value.repeat === "weekly") &&
    (value.period !== "week" || value.repeat === "weekly") &&
    isDateKey(value.startKey) &&
    typeof value.active === "boolean" && Array.isArray(value.skippedKeys) &&
    value.skippedKeys.every(isDateKey) &&
    typeof value.createdAt === "string" && typeof value.updatedAt === "string";
}

function isWorkspaceSettings(value: unknown): value is WorkspaceSettings {
  if (!isRecord(value) || !isRecord(value.backgrounds)) return false;
  const isScene = (scene: unknown) => scene === "sunset" || scene === "winter";
  const isView = (view: unknown) => view === "list" || view === "board";
  return isScene(value.backgrounds.home) && isScene(value.backgrounds.creative) && isScene(value.backgrounds.settings) &&
    typeof value.showDailyFooter === "boolean" &&
    ["today", "both", "combined"].includes(value.plannerLayout as string) && isView(value.dayView) && isView(value.weekView) &&
    (value.plannerCardStyle === undefined || value.plannerCardStyle === "soft" || value.plannerCardStyle === "ruled-paper");
}

export function isWorkspaceData(value: unknown): value is WorkspaceData {
  return (
    isRecord(value) &&
    value.version === 1 &&
    (value.settings === undefined || isWorkspaceSettings(value.settings)) &&
    (value.categoryCatalog === undefined || (Array.isArray(value.categoryCatalog) && value.categoryCatalog.every(isValidCategory) &&
      new Set(value.categoryCatalog.map((category) => category.toLocaleLowerCase())).size === value.categoryCatalog.length)) &&
    Array.isArray(value.tasks) && value.tasks.every(isTask) &&
    Array.isArray(value.projects) && value.projects.every(isProject) &&
    Array.isArray(value.ideas) && value.ideas.every(isIdea) &&
    (value.notes === undefined || (Array.isArray(value.notes) && value.notes.every(isNote) &&
      new Set(value.notes.map((note) => (note as Note).id)).size === value.notes.length)) &&
    isRecord(value.rolloverHandled) &&
    Object.values(value.rolloverHandled).every((entry) => entry === "carried" || entry === "kept") &&
    (value.recurringTasks === undefined || (Array.isArray(value.recurringTasks) && value.recurringTasks.every(isRecurringTask) &&
      new Set(value.recurringTasks.map((series) => series.id)).size === value.recurringTasks.length)) &&
    (value.categories === undefined || (
      Array.isArray(value.categories) &&
      value.categories.every(isValidCategory) &&
      new Set(value.categories.map((category) => category.toLocaleLowerCase())).size === value.categories.length &&
      value.categories.every((category) => !BUILT_IN_CATEGORIES.some((builtIn) => builtIn.toLocaleLowerCase() === category.toLocaleLowerCase()))
    ))
  );
}

export function hasWorkspaceEntries(data: WorkspaceData) {
  return data.tasks.length > 0 || data.projects.length > 0 || data.ideas.length > 0 || Boolean(data.notes?.length) || Boolean(data.categories?.length) || Boolean(data.recurringTasks?.length) || data.categoryCatalog !== undefined || data.settings !== undefined || Object.keys(data.rolloverHandled).length > 0;
}

export type LegacyWorkspace = {
  data: WorkspaceData | null;
  corrupt: boolean;
};

/** Read the old browser copy once so it can be moved into MongoDB. */
export function readLegacyWorkspace(): LegacyWorkspace {
  if (typeof window === "undefined") return { data: null, corrupt: false };

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return { data: null, corrupt: false };

    const parsed: unknown = JSON.parse(stored);
    if (!isWorkspaceData(parsed)) return { data: null, corrupt: true };
    return { data: parsed, corrupt: false };
  } catch {
    return { data: null, corrupt: true };
  }
}

/** Remove the old browser copy after MongoDB has loaded or accepted it. */
export function clearLegacyWorkspace() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(PENDING_SYNC_KEY);
  } catch {
    // The app no longer reads or writes browser storage after migration.
  }
}

export function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getLagosDayKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: WORKSPACE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function addDaysToKey(dayKey: string, amount: number) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount, 12));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function getWeekStartKey(dayKey: string) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return addDaysToKey(dayKey, -((weekday + 6) % 7));
}

function dateAtLagosNoon(dayKey: string) {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function formatDayLabel(dayKey: string, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: WORKSPACE_TIME_ZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    ...options,
  }).format(dateAtLagosNoon(dayKey));
}

export function formatWeekRange(weekStartKey: string) {
  const weekEndKey = addDaysToKey(weekStartKey, 6);
  const start = new Intl.DateTimeFormat("en-NG", {
    timeZone: WORKSPACE_TIME_ZONE,
    month: "short",
    day: "numeric",
  }).format(dateAtLagosNoon(weekStartKey));
  const end = new Intl.DateTimeFormat("en-NG", {
    timeZone: WORKSPACE_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(dateAtLagosNoon(weekEndKey));
  return `${start} – ${end}`;
}

export type DailyFooterItem = {
  kind: "thought";
  text: string;
  byline: string;
};

// Keep the footer quote-only; each byline names the source work and section.
const DAILY_FOOTER_ITEMS: DailyFooterItem[] = [
  { kind: "thought", text: "Of things some are in our power, and others are not.", byline: "Epictetus · Enchiridion I" },
  { kind: "thought", text: "We do not have a very short time assigned to us, but we lose a great deal of it.", byline: "Seneca · On the Shortness of Life I" },
  { kind: "thought", text: "When we see men of worth, we should think of equalling them; when we see a man of a contrary character, we should turn inwards and examine ourselves.", byline: "Confucius · Analects IV.17" },
  { kind: "thought", text: "The Tao that can be trodden is not the enduring and unchanging Tao.", byline: "Laozi · Tao Te Ching I" },
  { kind: "thought", text: "The soul becomes dyed with the colour of its thoughts.", byline: "Marcus Aurelius · Meditations V.16" },
  { kind: "thought", text: "The unexamined life is not worth living.", byline: "Socrates, in Plato · Apology" },
  { kind: "thought", text: "The premeditation of death is the premeditation of liberty.", byline: "Montaigne · Essays I.19" },
  { kind: "thought", text: "Men are disturbed, not by things, but by the principles and notions which they form concerning things.", byline: "Epictetus · Enchiridion V" },
  { kind: "thought", text: "If a man knows not to which port he sails, no wind is favorable.", byline: "Seneca · Letters LXXI" },
  { kind: "thought", text: "What the superior man seeks is in himself. What the mean man seeks is in others.", byline: "Confucius · Analects XV.21" },
  { kind: "thought", text: "He who overcomes others is strong; he who overcomes himself is mighty.", byline: "Laozi · Tao Te Ching XXXIII" },
  { kind: "thought", text: "The best way of avenging thyself is not to become like the wrong-doer.", byline: "Marcus Aurelius · Meditations VI.6" },
  { kind: "thought", text: "No evil can happen to a good man, either in life or after death.", byline: "Socrates, in Plato · Apology" },
  { kind: "thought", text: "He who has learned to die has unlearned to serve.", byline: "Montaigne · Essays I.19" },
  { kind: "thought", text: "Seek not that the things which happen should happen as you wish; but wish the things which happen to be as they are.", byline: "Epictetus · Enchiridion VIII" },
  { kind: "thought", text: "We suffer more often in imagination than in reality.", byline: "Seneca · Letters XIII" },
  { kind: "thought", text: "Learning without thought is labour lost; thought without learning is perilous.", byline: "Confucius · Analects II.15" },
  { kind: "thought", text: "The softest thing in the world dashes against and overcomes the hardest.", byline: "Laozi · Tao Te Ching XLIII" },
  { kind: "thought", text: "The art of life is more like the wrestler's art than the dancer's: it should stand ready and firm to meet sudden, unexpected onsets.", byline: "Marcus Aurelius · Meditations VII.61" },
  { kind: "thought", text: "Knowledge which is acquired under compulsion obtains no hold on the mind.", byline: "Plato · Republic VII" },
  { kind: "thought", text: "I do not teach; I only relate.", byline: "Montaigne · Essays III.2" },
  { kind: "thought", text: "First say to yourself what you would be; and then do what you have to do.", byline: "Epictetus · Discourses III.23" },
  { kind: "thought", text: "The greatest remedy for anger is delay.", byline: "Seneca · On Anger II.29" },
  { kind: "thought", text: "Our present consists only of single days, and those, too, one hour at a time.", byline: "Seneca · On the Shortness of Life X" },
  { kind: "thought", text: "To see what is right and not to do it is want of courage.", byline: "Confucius · Analects II.24" },
  { kind: "thought", text: "To know and yet think we do not know is the highest attainment; not to know and yet think we do know is a disease.", byline: "Laozi · Tao Te Ching LXXI" },
  { kind: "thought", text: "Nowhere can man find a quieter or more untroubled retreat than in his own soul.", byline: "Marcus Aurelius · Meditations IV.3" },
  { kind: "thought", text: "This sense of wonder is the mark of the philosopher. Philosophy indeed has no other origin.", byline: "Plato · Theaetetus" },
  { kind: "thought", text: "Everyone gives the title of barbarism to what is not in use in his own country.", byline: "Montaigne · Essays I.31" },
  { kind: "thought", text: "If you would improve, be content to be thought foolish and stupid with regard to external things.", byline: "Epictetus · Enchiridion XIII" },
  { kind: "thought", text: "Fire tests gold, suffering tests brave men.", byline: "Seneca · On Providence V.10" },
  { kind: "thought", text: "The cautious seldom err.", byline: "Confucius · Analects IV.23" },
  { kind: "thought", text: "A journey of a thousand li commences with a single step.", byline: "Laozi · Tao Te Ching LXIV" },
  { kind: "thought", text: "Do every act of thy life as if it were the very last act of thy life.", byline: "Marcus Aurelius · Meditations II.5" },
  { kind: "thought", text: "The beginning is the most important part of any work.", byline: "Plato · Republic II" },
  { kind: "thought", text: "My trade and art is to live.", byline: "Montaigne · Essays III.13" },
  { kind: "thought", text: "It is difficulties that show what men are.", byline: "Epictetus · Discourses I.24" },
  { kind: "thought", text: "Life is long enough, if you know how to use it.", byline: "Seneca · On the Shortness of Life I" },
  { kind: "thought", text: "The superior man wishes to be slow in his speech and earnest in his conduct.", byline: "Confucius · Analects IV.24" },
  { kind: "thought", text: "He who knows other men is discerning; he who knows himself is intelligent.", byline: "Laozi · Tao Te Ching XXXIII" },
  { kind: "thought", text: "Look within; within is the fountain of good, and it will ever bubble up, if thou wilt ever dig.", byline: "Marcus Aurelius · Meditations VII.59" },
  { kind: "thought", text: "I would much rather die having spoken after my manner, than speak in your manner and live.", byline: "Socrates, in Plato · Apology" },
  { kind: "thought", text: "When I play with my cat, who knows whether I do not make her more sport than she makes me?", byline: "Montaigne · Essays II.12" },
  { kind: "thought", text: "Remember that you are an actor in a drama, of such a kind as the author pleases.", byline: "Epictetus · Enchiridion XVII" },
  { kind: "thought", text: "Welcome those whom you yourself can improve.", byline: "Seneca · Letters VII" },
  { kind: "thought", text: "What you do not want done to yourself, do not do to others.", byline: "Confucius · Analects XV.24" },
  { kind: "thought", text: "Those who know do not speak. Those who speak do not know.", byline: "Laozi · Tao Te Ching LVI" },
  { kind: "thought", text: "Because a thing seems difficult for thee, do not think it impossible for any man to accomplish.", byline: "Marcus Aurelius · Meditations VI.19" },
  { kind: "thought", text: "The greatest good of man is daily to discourse about virtue.", byline: "Socrates, in Plato · Apology" },
  { kind: "thought", text: "We are never at home; we are always beyond.", byline: "Montaigne · Essays III.9" },
  { kind: "thought", text: "No great thing is created suddenly.", byline: "Epictetus · Discourses I.15" },
  { kind: "thought", text: "The true felicity of life is to enjoy the present without anxious dependence upon the future.", byline: "Seneca · On the Happy Life" },
  { kind: "thought", text: "To have faults and not to reform them,—this, indeed, should be pronounced having faults.", byline: "Confucius · Analects XV.30" },
  { kind: "thought", text: "He who knows that he has enough is rich.", byline: "Laozi · Tao Te Ching XXXIII" },
  { kind: "thought", text: "The mind converts and changes every hindrance to its activity into an aid.", byline: "Marcus Aurelius · Meditations V.20" },
  { kind: "thought", text: "The difficulty is not to avoid death, but to avoid unrighteousness; for that runs faster than death.", byline: "Socrates, in Plato · Apology" },
  { kind: "thought", text: "The thing in the world I am most afraid of is fear.", byline: "Montaigne · Essays I.18" },
  { kind: "thought", text: "Freedom is acquired not by the full possession of the things which are desired, but by removing the desire.", byline: "Epictetus · Discourses" },
  { kind: "thought", text: "While we are postponing, life speeds by.", byline: "Seneca · On the Shortness of Life IX" },
  { kind: "thought", text: "The superior man is distressed by his want of ability; he is not distressed by men's not knowing him.", byline: "Confucius · Analects XV.19" },
];

const DAILY_FOOTER_ROTATION_ANCHOR = "2026-11-15";
// Keep the date-to-quote rotation stable when the collection is edited.
const DAILY_FOOTER_ROTATION_ANCHOR_INDEX = 12;

export function getDailyFooterItem(dayKey: string) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const [anchorYear, anchorMonth, anchorDay] = DAILY_FOOTER_ROTATION_ANCHOR.split("-").map(Number);
  const anchorDayNumber = Math.floor(Date.UTC(anchorYear, anchorMonth - 1, anchorDay) / 86_400_000);
  const offset = DAILY_FOOTER_ROTATION_ANCHOR_INDEX + dayNumber - anchorDayNumber;
  const index = ((offset % DAILY_FOOTER_ITEMS.length) + DAILY_FOOTER_ITEMS.length) % DAILY_FOOTER_ITEMS.length;
  return DAILY_FOOTER_ITEMS[index];
}

