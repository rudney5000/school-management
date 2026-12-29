import {
  LayoutDashboard,
  Building2,
  DoorOpen,
  CalendarDays,
  BookOpen,
  TrendingUp,
  Users,
  GraduationCap,
  UserCheck,
  Settings,
  Banknote,
  HandCoins,
  BarChart3,
  ClipboardList,
  MessageSquare,
  CalendarCheck,
  FileText,
  FileStack,
  BookMarked,
  FilePen,
  History,
  PieChart,
  ArrowUpRight,
  Wallet,
  Contact,
  Megaphone,
  Network,
  KeyRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { UserRole } from '@features/auth/model/dto/RegisterDto';

export type NavItem = {
  labelKey: string;
  icon: LucideIcon;
  path: string;
  badge?: number;
  /** Shown only when the API offers it: no chat on a school's server (ADR-013 D6). */
  requires?: 'chat' | 'video' | 'templates' | 'fees' | 'cards';
  /** Shown only for a campus with its own server, where changes are asked (ADR-010 D3). */
  changeRequests?: boolean;
};

export type NavGroup = {
  groupKey: string;
  items: NavItem[];
};

const changeRequestsItem: NavItem = {
  labelKey: 'nav.changeRequests',
  icon: FilePen,
  path: '/sub-schools/$subSchoolId/change-requests',
  changeRequests: true,
};

const historyItem: NavItem = {
  labelKey: 'nav.history',
  icon: History,
  path: '/sub-schools/$subSchoolId/history',
};

export const adminNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      {
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        path: '/sub-schools/$subSchoolId/dashboard',
      },
      { labelKey: 'nav.schools', icon: Building2, path: '/sub-schools/$subSchoolId/schools' },
      {
        requires: 'fees',
        labelKey: 'nav.groupOverview',
        icon: Network,
        path: '/sub-schools/$subSchoolId/group',
      },
      { labelKey: 'nav.classes', icon: DoorOpen, path: '/sub-schools/$subSchoolId/classes' },
      { labelKey: 'nav.schedule', icon: CalendarDays, path: '/sub-schools/$subSchoolId/schedules' },
      { labelKey: 'nav.events', icon: CalendarCheck, path: '/sub-schools/$subSchoolId/events' },
      {
        requires: 'chat',
        labelKey: 'nav.announcements',
        icon: Megaphone,
        path: '/sub-schools/$subSchoolId/announcements',
      },
    ],
  },
  {
    groupKey: 'nav.group.pedagogy',
    items: [
      {
        labelKey: 'nav.curricula',
        icon: BookMarked,
        path: '/sub-schools/$subSchoolId/curricula',
      },
      { labelKey: 'nav.courses', icon: BookOpen, path: '/sub-schools/$subSchoolId/courses' },
      {
        labelKey: 'nav.assessments',
        icon: TrendingUp,
        path: '/sub-schools/$subSchoolId/assessments',
      },
      {
        labelKey: 'nav.attendances',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/attendances',
      },
      { labelKey: 'nav.reports', icon: BarChart3, path: '/sub-schools/$subSchoolId/reports' },
      {
        labelKey: 'nav.statistics',
        icon: PieChart,
        path: '/sub-schools/$subSchoolId/statistics',
      },
      {
        labelKey: 'nav.promotions',
        icon: ArrowUpRight,
        path: '/sub-schools/$subSchoolId/promotions',
      },
      changeRequestsItem,
      historyItem,
      {
        requires: 'fees',
        labelKey: 'nav.fees',
        icon: Wallet,
        path: '/sub-schools/$subSchoolId/fees',
      },
      {
        requires: 'fees',
        labelKey: 'nav.cash',
        icon: Banknote,
        path: '/sub-schools/$subSchoolId/cash',
      },
      {
        requires: 'fees',
        labelKey: 'nav.payroll',
        icon: HandCoins,
        path: '/sub-schools/$subSchoolId/payroll',
      },
      {
        labelKey: 'nav.staffAccounts',
        icon: KeyRound,
        path: '/sub-schools/$subSchoolId/staff-accounts',
      },
      {
        requires: 'cards',
        labelKey: 'nav.studentCards',
        icon: Contact,
        path: '/sub-schools/$subSchoolId/cards',
      },
      { labelKey: 'nav.documents', icon: FileText, path: '/sub-schools/$subSchoolId/documents' },
      {
        requires: 'templates',
        labelKey: 'nav.documentTemplates',
        icon: FileStack,
        path: '/sub-schools/$subSchoolId/documents/templates',
      },
    ],
  },
  {
    groupKey: 'nav.group.people',
    items: [
      { labelKey: 'nav.teachers', icon: Users, path: '/sub-schools/$subSchoolId/teachers' },
      { labelKey: 'nav.students', icon: GraduationCap, path: '/sub-schools/$subSchoolId/students' },
      { labelKey: 'nav.parents', icon: UserCheck, path: '/sub-schools/$subSchoolId/parents' },
    ],
  },
  {
    groupKey: 'nav.group.system',
    items: [
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      { labelKey: 'nav.settings', icon: Settings, path: '/sub-schools/$subSchoolId/settings' },
    ],
  },
];

export const teacherNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      {
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        path: '/sub-schools/$subSchoolId/dashboard',
      },
      { labelKey: 'nav.schedule', icon: CalendarDays, path: '/sub-schools/$subSchoolId/schedules' },
      { labelKey: 'nav.courses', icon: BookOpen, path: '/sub-schools/$subSchoolId/courses' },
      { labelKey: 'nav.events', icon: CalendarCheck, path: '/sub-schools/$subSchoolId/events' },
      {
        requires: 'chat',
        labelKey: 'nav.announcements',
        icon: Megaphone,
        path: '/sub-schools/$subSchoolId/announcements',
      },
    ],
  },
  {
    groupKey: 'nav.group.pedagogy',
    items: [
      {
        labelKey: 'nav.curricula',
        icon: BookMarked,
        path: '/sub-schools/$subSchoolId/curricula',
      },
      {
        labelKey: 'nav.assessments',
        icon: TrendingUp,
        path: '/sub-schools/$subSchoolId/assessments',
      },
      {
        labelKey: 'nav.attendances',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/attendances',
      },
    ],
  },
  {
    groupKey: 'nav.group.people',
    items: [
      { labelKey: 'nav.students', icon: GraduationCap, path: '/sub-schools/$subSchoolId/students' },
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      { labelKey: 'nav.settings', icon: Settings, path: '/sub-schools/$subSchoolId/settings' },
    ],
  },
];

export const studentNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      {
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        path: '/sub-schools/$subSchoolId/dashboard',
      },
      { labelKey: 'nav.schedule', icon: CalendarDays, path: '/sub-schools/$subSchoolId/schedules' },
      { labelKey: 'nav.courses', icon: BookOpen, path: '/sub-schools/$subSchoolId/courses' },
      { labelKey: 'nav.events', icon: CalendarCheck, path: '/sub-schools/$subSchoolId/events' },
      {
        requires: 'chat',
        labelKey: 'nav.announcements',
        icon: Megaphone,
        path: '/sub-schools/$subSchoolId/announcements',
      },
    ],
  },
  {
    groupKey: 'nav.group.pedagogy',
    items: [
      {
        labelKey: 'nav.curricula',
        icon: BookMarked,
        path: '/sub-schools/$subSchoolId/curricula',
      },
      {
        labelKey: 'nav.assessments',
        icon: TrendingUp,
        path: '/sub-schools/$subSchoolId/assessments',
      },
      {
        labelKey: 'nav.attendances',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/attendances',
      },
      { labelKey: 'nav.reports', icon: BarChart3, path: '/sub-schools/$subSchoolId/reports' },
      {
        requires: 'fees',
        labelKey: 'nav.fees',
        icon: Wallet,
        path: '/sub-schools/$subSchoolId/my-fees',
      },
      { labelKey: 'nav.documents', icon: FileText, path: '/sub-schools/$subSchoolId/my-documents' },
    ],
  },
  {
    groupKey: 'nav.group.other',
    items: [
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      { labelKey: 'nav.settings', icon: Settings, path: '/sub-schools/$subSchoolId/settings' },
    ],
  },
];

export const directorNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      {
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        path: '/sub-schools/$subSchoolId/dashboard',
      },
      { labelKey: 'nav.schools', icon: Building2, path: '/sub-schools/$subSchoolId/schools' },
      { labelKey: 'nav.classes', icon: DoorOpen, path: '/sub-schools/$subSchoolId/classes' },
      { labelKey: 'nav.schedule', icon: CalendarDays, path: '/sub-schools/$subSchoolId/schedules' },
      { labelKey: 'nav.events', icon: CalendarCheck, path: '/sub-schools/$subSchoolId/events' },
      {
        requires: 'chat',
        labelKey: 'nav.announcements',
        icon: Megaphone,
        path: '/sub-schools/$subSchoolId/announcements',
      },
    ],
  },
  {
    groupKey: 'nav.group.pedagogy',
    items: [
      {
        labelKey: 'nav.curricula',
        icon: BookMarked,
        path: '/sub-schools/$subSchoolId/curricula',
      },
      { labelKey: 'nav.courses', icon: BookOpen, path: '/sub-schools/$subSchoolId/courses' },
      {
        labelKey: 'nav.assessments',
        icon: TrendingUp,
        path: '/sub-schools/$subSchoolId/assessments',
      },
      {
        labelKey: 'nav.attendances',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/attendances',
      },
      { labelKey: 'nav.reports', icon: BarChart3, path: '/sub-schools/$subSchoolId/reports' },
      {
        labelKey: 'nav.statistics',
        icon: PieChart,
        path: '/sub-schools/$subSchoolId/statistics',
      },
      {
        labelKey: 'nav.promotions',
        icon: ArrowUpRight,
        path: '/sub-schools/$subSchoolId/promotions',
      },
      changeRequestsItem,
      historyItem,
      {
        requires: 'fees',
        labelKey: 'nav.fees',
        icon: Wallet,
        path: '/sub-schools/$subSchoolId/fees',
      },
      {
        requires: 'fees',
        labelKey: 'nav.cash',
        icon: Banknote,
        path: '/sub-schools/$subSchoolId/cash',
      },
      {
        requires: 'fees',
        labelKey: 'nav.payroll',
        icon: HandCoins,
        path: '/sub-schools/$subSchoolId/payroll',
      },
      {
        labelKey: 'nav.staffAccounts',
        icon: KeyRound,
        path: '/sub-schools/$subSchoolId/staff-accounts',
      },
      {
        requires: 'cards',
        labelKey: 'nav.studentCards',
        icon: Contact,
        path: '/sub-schools/$subSchoolId/cards',
      },
      { labelKey: 'nav.documents', icon: FileText, path: '/sub-schools/$subSchoolId/documents' },
      {
        requires: 'templates',
        labelKey: 'nav.documentTemplates',
        icon: FileStack,
        path: '/sub-schools/$subSchoolId/documents/templates',
      },
    ],
  },
  {
    groupKey: 'nav.group.people',
    items: [
      { labelKey: 'nav.teachers', icon: Users, path: '/sub-schools/$subSchoolId/teachers' },
      { labelKey: 'nav.students', icon: GraduationCap, path: '/sub-schools/$subSchoolId/students' },
      { labelKey: 'nav.parents', icon: UserCheck, path: '/sub-schools/$subSchoolId/parents' },
    ],
  },
  {
    groupKey: 'nav.group.system',
    items: [
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      { labelKey: 'nav.settings', icon: Settings, path: '/sub-schools/$subSchoolId/settings' },
    ],
  },
];

export const parentNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      {
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        path: '/sub-schools/$subSchoolId/dashboard',
      },
      {
        labelKey: 'nav.students',
        icon: GraduationCap,
        path: '/sub-schools/$subSchoolId/students',
      },
      {
        labelKey: 'nav.schedule',
        icon: CalendarDays,
        path: '/sub-schools/$subSchoolId/schedules',
      },
      {
        labelKey: 'nav.events',
        icon: CalendarCheck,
        path: '/sub-schools/$subSchoolId/events',
      },
      {
        requires: 'chat',
        labelKey: 'nav.announcements',
        icon: Megaphone,
        path: '/sub-schools/$subSchoolId/announcements',
      },
    ],
  },
  {
    groupKey: 'nav.group.pedagogy',
    items: [
      {
        labelKey: 'nav.curricula',
        icon: BookMarked,
        path: '/sub-schools/$subSchoolId/curricula',
      },
      {
        labelKey: 'nav.assessments',
        icon: TrendingUp,
        path: '/sub-schools/$subSchoolId/assessments',
      },
      {
        labelKey: 'nav.attendances',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/attendances',
      },
      {
        labelKey: 'nav.reports',
        icon: BarChart3,
        path: '/sub-schools/$subSchoolId/reports',
      },
      {
        requires: 'fees',
        labelKey: 'nav.fees',
        icon: Wallet,
        path: '/sub-schools/$subSchoolId/my-fees',
      },
      {
        labelKey: 'nav.documents',
        icon: FileText,
        path: '/sub-schools/$subSchoolId/my-documents',
      },
    ],
  },
  {
    groupKey: 'nav.group.system',
    items: [
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      {
        labelKey: 'nav.settings',
        icon: Settings,
        path: '/sub-schools/$subSchoolId/settings',
      },
    ],
  },
];

export const workerNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      {
        labelKey: 'nav.dashboard',
        icon: LayoutDashboard,
        path: '/sub-schools/$subSchoolId',
      },
      {
        labelKey: 'nav.schedule',
        icon: CalendarDays,
        path: '/sub-schools/$subSchoolId/schedules',
      },
    ],
  },
  {
    groupKey: 'nav.group.operations',
    items: [
      {
        labelKey: 'nav.tasks',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/tasks',
      },
      {
        labelKey: 'nav.maintenance',
        icon: Settings,
        path: '/sub-schools/$subSchoolId/maintenance',
      },
      {
        labelKey: 'nav.reports',
        icon: BarChart3,
        path: '/sub-schools/$subSchoolId/reports',
      },
    ],
  },
  {
    groupKey: 'nav.group.system',
    items: [
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      {
        labelKey: 'nav.settings',
        icon: Settings,
        path: '/sub-schools/$subSchoolId/settings',
      },
    ],
  },
];

export const secretaryNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      { labelKey: 'nav.dashboard', icon: LayoutDashboard, path: '/sub-schools/$subSchoolId' },
      { labelKey: 'nav.classes', icon: DoorOpen, path: '/sub-schools/$subSchoolId/classes' },
      { labelKey: 'nav.schedule', icon: CalendarDays, path: '/sub-schools/$subSchoolId/schedules' },
      {
        requires: 'fees',
        labelKey: 'nav.fees',
        icon: Wallet,
        path: '/sub-schools/$subSchoolId/fees',
      },
      {
        requires: 'fees',
        labelKey: 'nav.cash',
        icon: Banknote,
        path: '/sub-schools/$subSchoolId/cash',
      },
      {
        requires: 'cards',
        labelKey: 'nav.studentCards',
        icon: Contact,
        path: '/sub-schools/$subSchoolId/cards',
      },
      { labelKey: 'nav.documents', icon: FileText, path: '/sub-schools/$subSchoolId/documents' },
      {
        requires: 'templates',
        labelKey: 'nav.documentTemplates',
        icon: FileStack,
        path: '/sub-schools/$subSchoolId/documents/templates',
      },
    ],
  },
  {
    groupKey: 'nav.group.people',
    items: [
      { labelKey: 'nav.courses', icon: BookOpen, path: '/sub-schools/$subSchoolId/courses' },
      { labelKey: 'nav.teachers', icon: Users, path: '/sub-schools/$subSchoolId/teachers' },
      { labelKey: 'nav.parents', icon: UserCheck, path: '/sub-schools/$subSchoolId/parents' },
      { labelKey: 'nav.events', icon: CalendarCheck, path: '/sub-schools/$subSchoolId/events' },
      {
        requires: 'chat',
        labelKey: 'nav.announcements',
        icon: Megaphone,
        path: '/sub-schools/$subSchoolId/announcements',
      },
      {
        labelKey: 'nav.attendances',
        icon: ClipboardList,
        path: '/sub-schools/$subSchoolId/attendances',
      },
    ],
  },
  {
    groupKey: 'nav.group.system',
    items: [
      {
        labelKey: 'nav.messages',
        requires: 'chat',
        icon: MessageSquare,
        path: '/sub-schools/$subSchoolId/messages',
      },
      { labelKey: 'nav.settings', icon: Settings, path: '/sub-schools/$subSchoolId/settings' },
    ],
  },
];

/** The money of the school and nothing else: fees, cash, payroll and the figures of the fees. */
export const treasurerNav: NavGroup[] = [
  {
    groupKey: 'nav.group.main',
    items: [
      { labelKey: 'nav.dashboard', icon: LayoutDashboard, path: '/sub-schools/$subSchoolId' },
      {
        requires: 'fees',
        labelKey: 'nav.fees',
        icon: Wallet,
        path: '/sub-schools/$subSchoolId/fees',
      },
      {
        requires: 'fees',
        labelKey: 'nav.cash',
        icon: Banknote,
        path: '/sub-schools/$subSchoolId/cash',
      },
      {
        requires: 'fees',
        labelKey: 'nav.payroll',
        icon: HandCoins,
        path: '/sub-schools/$subSchoolId/payroll',
      },
      {
        labelKey: 'nav.statistics',
        icon: PieChart,
        path: '/sub-schools/$subSchoolId/statistics',
      },
    ],
  },
  {
    groupKey: 'nav.group.system',
    items: [
      { labelKey: 'nav.events', icon: CalendarCheck, path: '/sub-schools/$subSchoolId/events' },
      { labelKey: 'nav.settings', icon: Settings, path: '/sub-schools/$subSchoolId/settings' },
    ],
  },
];

export const navByRole: Record<UserRole, NavGroup[]> = {
  admin: adminNav,
  // The platform account belongs to no group: it has no overview of one.
  super_admin: adminNav.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.labelKey !== 'nav.groupOverview'),
  })),
  teacher: teacherNav,
  student: studentNav,
  director: directorNav,
  parent: parentNav,
  worker: workerNav,
  secretary: secretaryNav,
  treasurer: treasurerNav,
} as const;
