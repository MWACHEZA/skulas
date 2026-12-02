import type { RoleTutorial } from './types';
import { TOUR_TARGETS } from './tourTargets';

export const adminTutorial: RoleTutorial = {
  role: 'ADMIN',
  landingRoute: '/admin/dashboard',
  welcomeTitle: 'ACADEX Admin Interactive Walkthrough (3 min)',
  steps: [
    {
      id: 'admin-step-1',
      title: '1. Set Your Academic Calendar & Years',
      description: 'Start here! Configure your school type, term/semester dates, billing model, and promotion model.',
      route: '/admin/academics/setup?tab=academic-year',
      whatToDo: [
        'Choose your School Type (Primary, Secondary, Combined, Tertiary) and pick a Calendar Template.',
        'Review term/semester dates and choose your Billing & Promotion models.',
        'Save your Academic Year so classes, admissions, and term billing unlock.'
      ],
      tabsHint: ['Academic Calendar & Years', 'Subjects Catalogue', 'Classes & Sections']
    },
    {
      id: 'admin-step-2',
      title: '2. Manage Classes & Student Enrolments',
      description: 'Keep each Student record & admission number permanent while managing active class or module enrolments.',
      route: '/admin/academics/setup?tab=enrolments',
      whatToDo: [
        'Verify your class streams in "Classes & Sections".',
        'Enrol students into classes (or tertiary modules) in "Enrolments & Modules".'
      ],
      tabsHint: ['Classes & Sections', 'Enrolments & Modules']
    },
    {
      id: 'admin-step-3',
      title: '3. Transfers, Promotions & Graduation',
      description: 'Transfer a student between classes, change program, run bulk end-of-year promotions, or graduate finalists to Alumni.',
      route: '/admin/academics/setup?tab=lifecycle',
      whatToDo: [
        'Use Single Student Actions for mid-year transfers, repeats, or program changes.',
        'At end of year, run Bulk Promotion in one atomic transaction once next year\'s classes exist.'
      ],
      tabsHint: ['Transfers & Promotions']
    },
    {
      id: 'admin-step-4',
      title: '4. Open Public Online Admissions',
      description: 'Open intake settings, review public applications, send offers, and verify acceptance payments to auto-enrol.',
      route: '/admin/admissions',
      whatToDo: [
        'Click "Open Applications Now" (or open the Intake Settings tab) to activate your public /apply link.',
        'Move applicants through Shortlist → Exam → Offer Place in the Applications tab.',
        'Approve payment proofs in "Payments To Verify" to auto-create Student, Enrolment, and Portal Invites.'
      ],
      tabsHint: ['Applications', 'Payments To Verify', 'Intake Settings']
    },
    {
      id: 'admin-step-5',
      title: '5. Invite Teachers, Bursars & Parents',
      description: 'Send secure 24-hour invite links instead of sharing passwords.',
      route: '/admin/invites',
      whatToDo: [
        'Enter the staff member or parent\'s name, email, and role.',
        'Copy or send the 24-hour invite link so they can activate their own account.'
      ]
    },
    {
      id: 'admin-step-6',
      title: '6. Configure Payroll Mode & School-Paid Payslips',
      description: 'Separate Government-paid staff (EC Number only) from School-paid staff and generate payslips.',
      route: '/admin/payroll-mode',
      whatToDo: [
        'Confirm your school\'s Payroll Mode (Govt Only, School Only, or Mixed).',
        'Generate payslips exclusively for School-Paid staff with optional NSSA/PAYE.'
      ]
    },
    {
      id: 'admin-step-7',
      title: '7. School Finance, Fees & Payment Plans',
      description: 'Set tuition fee structures, issue invoices, record receipts, and approve parent payment plans.',
      route: '/admin/finance',
      whatToDo: [
        'Use Billing & Invoices to create fee structures and record payments.',
        'Review parent installment proposals in Payment Plans.'
      ],
      tabsHint: ['Finance Overview', 'Billing & Invoices', 'Payment Plans', 'Student Wallets']
    },
    {
      id: 'admin-step-8',
      title: '8. Daily Attendance & Gate Security',
      description: 'Monitor live roll-call attendance, staff clock-ins, and campus gate QR scanning.',
      route: '/admin/attendance',
      target: TOUR_TARGETS.ADMIN_ATTENDANCE_LINK,
      whatToDo: [
        'Check daily student attendance rates and follow up on absences.',
        'Use Gate & Campus Security for QR card entry/exit logs.'
      ]
    }
  ]
};
