export interface PageTabGuide {
  tabId?: string;
  label: string;
  route: string;
  whatItDoes: string;
  keyComponents: string[];
}

export interface PageGuide {
  id: string;
  match: string;
  exact?: boolean;
  title: string;
  summary: string;
  whatToDo: string[];
  tabs?: PageTabGuide[];
  proTip?: string;
}

export const PAGE_GUIDES: PageGuide[] = [
  {
    id: 'admin-dashboard',
    match: '/admin/dashboard',
    title: 'Admin Command Center',
    summary: 'Your daily control room for school onboarding progress, live attendance, approvals, and quick navigation.',
    whatToDo: [
      'Check the dark Onboarding Setup Banner at the top to finish any remaining school setup steps.',
      'Review "Today\'s Operational Action Items" (absences, clinic visits, fee payments, staff on leave).',
      'Process items under "Needs Administrative Approval" (admissions, payment plans, leave requests).',
      'Use the "? Page Guide" button in the top bar on any page to see what each tab and component does.'
    ],
    proTip: 'Press Ctrl+K (or use the left sidebar search box) to jump directly to any page or tab.'
  },
  {
    id: 'admin-setup',
    match: '/admin/setup',
    title: 'School & Module Onboarding Setup',
    summary: 'Step-by-step wizard to configure your school profile, branding, Chart of Accounts, academic structure, and active modules.',
    whatToDo: [
      'Work through the numbered steps in order — your progress is saved automatically after each step.',
      'Configure School Profile, Branding, and Public Website details first so your portal looks official.',
      'Next, set up your Academic Calendar & Years under Academic Setup so classes, billing, and admissions unlock.',
      'Use the Checklist button to jump directly to any incomplete stage.'
    ],
    proTip: 'After finishing this wizard, open Academic Setup → Academic Calendar & Years to set exact term/semester dates.'
  },
  {
    id: 'admin-academics-setup',
    match: '/admin/academics/setup',
    title: 'Academic Structure & Setup',
    summary: 'Central hub for subjects, classes, student enrolments, transfers & promotions, grading scales, and flexible academic calendars.',
    whatToDo: [
      'Start in the "Academic Calendar & Years" tab first — pick your school type, calendar template, term dates, billing model, and promotion model.',
      'Configure your subjects in "Subjects Catalogue" and class streams in "Classes & Sections".',
      'Manage active class & module enrolments in "Enrolments & Modules".',
      'At end-of-year (or mid-year moves), use "Transfers & Promotions" to transfer, promote, repeat, change program, or graduate students.'
    ],
    tabs: [
      {
        tabId: 'subjects',
        label: 'Subjects Catalogue',
        route: '/admin/academics/setup?tab=subjects',
        whatItDoes: 'Create and manage the subjects/courses offered by your school and link them to departments.',
        keyComponents: ['Add Subject form', 'Department mapping', 'Subject code & curriculum table']
      },
      {
        tabId: 'classes',
        label: 'Classes & Sections',
        route: '/admin/academics/setup?tab=classes',
        whatItDoes: 'Define your classes/streams (e.g. Grade 1A, Form 1B), form levels, capacities, and class teachers.',
        keyComponents: ['Create Class modal', 'Class Teacher assignment', 'Capacity & stream list']
      },
      {
        tabId: 'enrolments',
        label: 'Enrolments & Modules',
        route: '/admin/academics/setup?tab=enrolments',
        whatItDoes: 'Enroll students into classes or tertiary modules while keeping each Student record & admission number permanent.',
        keyComponents: ['Enrol Student form', 'Active Enrolments table', 'Tertiary Module Enrolments tracker']
      },
      {
        tabId: 'lifecycle',
        label: 'Transfers & Promotions',
        route: '/admin/academics/setup?tab=lifecycle',
        whatItDoes: 'Run single-student transfers, promotions/repeats, program changes (e.g. ZIMSEC → Cambridge), atomic bulk end-of-year promotion, and alumni graduation.',
        keyComponents: ['Single Student Transfer/Promote form', 'Bulk End-of-Year Promotion table', 'Graduate to Alumni action']
      },
      {
        tabId: 'grading',
        label: 'Grading Scales',
        route: '/admin/academics/setup?tab=grading',
        whatItDoes: 'Set pass marks, letter grade boundaries (A/B/C/D/U), and report card remarks.',
        keyComponents: ['Grade band editor', 'Pass threshold settings']
      },
      {
        tabId: 'academic-year',
        label: 'Academic Calendar & Years',
        route: '/admin/academics/setup?tab=academic-year',
        whatItDoes: 'Set up your Academic Year, Terms/Semesters, Billing Model, Promotion Model, and create next year\'s calendar.',
        keyComponents: ['School Type & Template picker', 'Periods date table', 'Billing & Promotion Model selectors', 'Create Next Academic Year button']
      }
    ],
    proTip: 'Billing and Promotion models lock automatically after your first student is added (Super Admin approval is required to change them later).'
  },
  {
    id: 'admin-academics-timetable',
    match: '/admin/academics/timetable',
    title: 'Timetable & Institutional Calendar',
    summary: 'Build weekly class timetables, detect room/teacher double-booking clashes, and maintain term dates & school holidays.',
    whatToDo: [
      'Use "Weekly Timetable Schedule" to add lesson slots for each class and subject.',
      'Open "Master Cross-Grid & Clash Matrix" to check for any red CLASH warnings across classes, teachers, or rooms.',
      'Use "Academic Calendar & Holidays" to review active term periods and add public/school holidays.'
    ],
    tabs: [
      {
        tabId: 'schedule',
        label: 'Weekly Timetable Schedule',
        route: '/admin/academics/timetable?tab=schedule',
        whatItDoes: 'Create, edit, and assign weekly period slots per class.',
        keyComponents: ['Class selector', 'Add Timetable Slot form', 'Weekly grid']
      },
      {
        tabId: 'master-grid',
        label: 'Master Cross-Grid & Clash Matrix',
        route: '/admin/academics/timetable?tab=master-grid',
        whatItDoes: 'View the whole school timetable by Class, Teacher, or Room and spot double-booking clashes.',
        keyComponents: ['Perspective toggle (Class / Teacher / Room)', 'Clash badge indicator', 'Bell-Times Config modal']
      },
      {
        tabId: 'calendar',
        label: 'Academic Calendar & Holidays',
        route: '/admin/academics/timetable?tab=calendar',
        whatItDoes: 'Manage your live Academic Years/Terms alongside institutional holidays and events.',
        keyComponents: ['Flexible Academic Calendar panel', 'School Holidays list & creator']
      }
    ]
  },
  {
    id: 'admin-admissions',
    match: '/admin/admissions',
    title: 'Admissions & Public Intake Hub',
    summary: 'Open or close public online applications, screen applicants, send place offers, and verify acceptance fee proofs to auto-enrol students.',
    whatToDo: [
      'First, check the status banner at the top and click "Open Applications Now" (or open the "Intake Settings" tab) so parents can apply online.',
      'Share the "Open Public Apply Form" link (/school/<CODE>/apply) — parents apply and track status with zero login required.',
      'In the "Applications" tab, shortlist candidates, record entrance exam scores, and click "Offer Place" with an acceptance fee.',
      'When a parent accepts and submits payment proof, open "Payments To Verify" and click "Approve & Enrol" to automatically create the Student, Enrolment, and Portal Invites in one transaction.'
    ],
    tabs: [
      {
        tabId: 'apps',
        label: 'Applications',
        route: '/admin/admissions',
        whatItDoes: 'View all submitted public applications and move them through Shortlist → Exam → Offer Place → Reject.',
        keyComponents: ['KPI summary cards', 'Applications queue table', 'Shortlist / Exam / Offer Place / Reject buttons']
      },
      {
        tabId: 'payments',
        label: 'Payments To Verify',
        route: '/admin/admissions',
        whatItDoes: 'Verify EcoCash / Bank Transfer / Cash acceptance fee proofs and trigger atomic auto-enrolment.',
        keyComponents: ['Pending payment proofs table', 'Approve & Enrol button', 'Reject payment button']
      },
      {
        tabId: 'settings',
        label: 'Intake Settings',
        route: '/admin/admissions',
        whatItDoes: 'Open or close online applications for an Academic Year, set open/close dates, application fee, and entrance exam rules.',
        keyComponents: ['Academic Year selector', 'Applications Open checkbox', 'Application Fee & Exam Pass Mark fields']
      }
    ],
    proTip: 'Public applicants never create a Student or User account until you verify their acceptance payment — keeping your student directory clean.'
  },
  {
    id: 'admin-payroll-mode',
    match: '/admin/payroll-mode',
    title: 'Payroll Mode & Payslips',
    summary: 'Configure whether your school uses Govt Only, School Only, or Mixed payroll, separate govt-paid vs school-paid staff, and generate school-paid payslips.',
    whatToDo: [
      'Verify your School Payroll Mode at the top (Govt Only / School Only / Mixed).',
      'Tag each staff member as Government-Paid (EC Number only — salary is never stored) or School-Paid (SDC/Private/Intern with salary amount).',
      'Generate monthly/termly payslips for School-Paid staff (with optional Zimbabwe NSSA & PAYE calculation).',
      'Government-paid staff are automatically blocked from school payslip generation.'
    ],
    proTip: 'Changing a Govt Only or Mixed school\'s payroll mode requires Super Admin approval for compliance.'
  },
  {
    id: 'admin-students',
    match: '/admin/students',
    title: 'Students Directory',
    summary: 'Master registry of all students with permanent admission numbers, profiles, guardians, and academic/fee history.',
    whatToDo: [
      'Search or filter students by class, stream, or status.',
      'Click any student to open their full profile (guardian links, attendance, grades, fee balance, and enrolment history).',
      'To move a student to another class or promote them, use Academic Setup → Transfers & Promotions so their history stays intact.'
    ]
  },
  {
    id: 'admin-invites',
    match: '/admin/invites',
    title: 'Staff & Parent Invites',
    summary: 'Invite teachers, bursars, clerks, and parents using secure 24-hour one-time invite links.',
    whatToDo: [
      'Choose the role (Teacher, Bursar, Secretary, Parent, etc.) and enter their full name & email.',
      'Click "Send Invite" to generate a 24-hour /accept-invite link (and queue email notification).',
      'Resend or revoke pending invites at any time from the Invites table.'
    ]
  },
  {
    id: 'admin-finance',
    match: '/admin/finance',
    title: 'School Finance & Tuition Billing',
    summary: 'Manage fee structures, student invoices, payment receipts, installment payment plans, and student wallets.',
    whatToDo: [
      'Review total collections and outstanding balances in the Overview tab.',
      'Generate termly/monthly fee invoices and record payments in Billing & Invoices.',
      'Approve or decline parent installment requests in Payment Plans.'
    ],
    tabs: [
      { tabId: 'overview', label: 'Finance Overview', route: '/admin/finance?tab=overview', whatItDoes: 'Live revenue, receivables, and collection KPIs.', keyComponents: ['Revenue KPI cards', 'Collection summary'] },
      { tabId: 'billing', label: 'Billing & Invoices', route: '/admin/finance?tab=billing', whatItDoes: 'Create fee groups, generate student invoices, and post receipts.', keyComponents: ['Fee structures', 'Invoice generator', 'Receipt ledger'] },
      { tabId: 'payment-plans', label: 'Payment Plans', route: '/admin/finance?tab=payment-plans', whatItDoes: 'Approve or reject parent installment plans.', keyComponents: ['Pending requests list', 'Approval actions'] },
      { tabId: 'wallets', label: 'Student Wallets', route: '/admin/finance?tab=wallets', whatItDoes: 'Track tuckshop and prepaid student wallet balances.', keyComponents: ['Wallet balances table', 'Top-up controls'] }
    ]
  },
  {
    id: 'admin-attendance',
    match: '/admin/attendance',
    title: 'Student & Staff Attendance',
    summary: 'Monitor daily roll-call compliance, absences, late arrivals, and attendance reports.',
    whatToDo: [
      'Check today\'s attendance rate across classes and follow up on unexcused absences.',
      'Switch to Staff Attendance from the sidebar to review teacher clock-in/clock-out logs.'
    ]
  },
  {
    id: 'admin-alumni',
    match: '/admin/alumni',
    title: 'Alumni Network & Directory',
    summary: 'Track graduated cohorts, alumni profiles, privacy settings, and school reunions.',
    whatToDo: [
      'Graduate final-year classes in bulk from Academic Setup → Transfers & Promotions — graduates appear here automatically.',
      'Browse alumni by graduation year and manage alumni communications.'
    ]
  },
  {
    id: 'admin-gallery',
    match: '/admin/gallery',
    title: 'Public Website Photo Gallery',
    summary: 'Upload and manage photos displayed on your school\'s public website (/school/<CODE>/gallery).',
    whatToDo: [
      'Upload campus, sports, or event photos with a title and category.',
      'Delete outdated photos at any time — changes appear immediately on your public site.'
    ]
  },
  {
    id: 'acadex-dashboard',
    match: '/acadex',
    exact: true,
    title: 'ACADEX Super Admin Dashboard',
    summary: 'Platform-wide command center for all schools, SaaS revenue, trial requests, payment verification, and urgent alerts.',
    whatToDo: [
      'Check the "Need Your Attention" table first — Urgent items (pending payment proofs, locked school admins) appear at the top.',
      'Click any Row 1 or Row 2 KPI card to jump straight to Schools, Revenue, Trial Requests, or Payments To Verify.',
      'Filter the Schools Directory by Status, School Type, Plan, or City/Province and check each school\'s calendar-linked Next Billing Date.',
      'Click "Open Tabs →" on any school row to inspect its 6-tab detail workspace.'
    ]
  },
  {
    id: 'acadex-school-details',
    match: '/acadex/schools/',
    title: 'Super Admin — 6-Tab School Details',
    summary: 'Complete oversight workspace for a single tenant school across Profile, Calendar, Payroll, Users, Billing, and Support Tickets.',
    whatToDo: [
      'Use Overview to inspect school profile, payroll mode, storage quota, and suspend/activate/edit controls.',
      'Check Academic Calendar — if missing, click "Remind School" to notify the school admin immediately.',
      'Use Payroll Oversight (Read-Only) to audit govt vs school-paid staff counts without exposing govt salaries.',
      'Manage locked users in Users, review SaaS invoices in Billing & Invoices, and resolve issues in Support Tickets.'
    ],
    tabs: [
      { tabId: 'overview', label: 'Overview', route: '', whatItDoes: 'School info, KPIs, storage quota, edit/suspend controls, and audit logs.', keyComponents: ['KPI cards', 'Edit School modal', 'View As Admin', 'Audit log table'] },
      { tabId: 'calendar', label: 'Academic Calendar', route: '', whatItDoes: 'View periods, remind schools without a calendar, edit upcoming dates, or create next academic year.', keyComponents: ['Missing Calendar red alert + Remind School', 'Periods table', 'Create Next Year form'] },
      { tabId: 'payroll', label: 'Payroll Oversight (Read-Only)', route: '', whatItDoes: 'Read-only visibility into payroll mode, govt vs school-paid counts, and school-paid payslips.', keyComponents: ['Payroll mode KPI', 'School-paid payslips table'] },
      { tabId: 'users', label: 'Users', route: '', whatItDoes: 'Search all school users, reset passwords & unlock accounts, suspend/activate, or View As User.', keyComponents: ['User search bar', 'Reset Password modal', 'Suspend / View As buttons'] },
      { tabId: 'billing', label: 'Billing & Invoices', route: '', whatItDoes: 'Inspect subscription plan, next billing date, SaaS invoices, and submitted payment proofs.', keyComponents: ['SaaS Invoices table', 'Payment Proofs table'] },
      { tabId: 'tickets', label: 'Support Tickets', route: '', whatItDoes: 'Review school support tickets and update status (Open → In Progress → Resolved → Closed).', keyComponents: ['Tickets table', 'Inline status selector'] }
    ]
  }
];

export function resolvePageGuide(pathname: string): PageGuide | null {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  // Exact match first
  const exact = PAGE_GUIDES.find(g => g.exact && g.match === cleanPath);
  if (exact) return exact;

  // Longest prefix match next
  const prefixMatches = PAGE_GUIDES.filter(g => !g.exact && (cleanPath === g.match || cleanPath.startsWith(g.match + '/') || (g.match.endsWith('/') && cleanPath.startsWith(g.match))));
  if (prefixMatches.length === 0) return null;
  prefixMatches.sort((a, b) => b.match.length - a.match.length);
  return prefixMatches[0];
}

