import 'dotenv/config';
import dns from 'dns';
dns.setDefaultResultOrder('ipv4first');
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import helmet from 'helmet';
import path from 'path';
import authRoutes from './api/auth';
import classRoutes from './api/classes';
import timetableRoutes from './api/timetable';
import schoolRoutes from './api/schools';
import contentRoutes from './api/content';
import chatRoutes from './api/chat';
import userRoutes from './api/users';
import teacherRoutes from './api/teachers';
import studentRoutes from './api/students';
import applicationRoutes from './api/applications';
import dashboardRoutes from './api/dashboard';
import supportRoutes from './api/support';
import webhooksRoutes from './api/webhooks';
import assetRoutes from './api/assets';
import reportRoutes from './api/reports';
import procurementRoutes from './api/procurement';
import auditRoutes from './api/audit';
import publicRoutes from './api/public';
import departmentRoutes from './api/departments';
import ancillaryRoutes from './api/ancillary';
import libraryRoutes from './api/library';
import transfersRoutes from './api/transfers';
import transportRoutes from './api/transport-routes';
import vehiclesRoutes from './api/vehicles';
import transportsRoutes from './api/transports';
import transportFleetRoutes from './api/transport-fleet';
import transportDriverRoutes from './api/transport-driver';
import transportParentRoutes from './api/transport-parent';
import feesRoutes from './api/fees';
import gradeRoutes from './api/grades';
import marksRoutes from './api/marks';
import supervisorRoutes from './api/supervisors';
import extensionRoutes from './api/extensions';
import storageRoutes from './api/storage';
import financeRoutes from './api/finance';
import payrollRoutes from './api/payroll';
import accountsRoutes from './api/accounts';
import uniformsRoutes from './api/uniforms';
import inventoryRoutes from './api/inventory';
import reportDataRoutes from './api/report-data';
import subjectRoutes from './api/subjects';
import academicToolsRouter from './api/academic-tools';
import gradingRouter from './api/grading';
import cbtRoutes from './api/cbt';
import questionBankRoutes from './api/question-bank';
import syllabusRoutes from './api/syllabus';
import lessonPlanRoutes from './api/lesson-plan';
import schemesRoutes from './api/schemes';
import assessmentsRoutes from './api/assessments';
import staffAttendanceRoutes from './api/staff-attendance';
import attendanceRoutes from './api/attendance';
import liveClassRoutes from './api/live-class';
import leaveRoutes from './api/leave';
import awardsRoutes from './api/awards';
import chaplaincyRoutes from './api/chaplaincy';
import coursesRoutes from './api/courses';
import studyMaterialRoutes from './api/study-materials';
import payslipRoutes from './api/payslips';
import announcementsRoutes from './api/announcements';
import meetingMinutesRoutes from './api/meeting-minutes';
import receptionRoutes from './api/reception';
import websiteSettingsRoutes from './api/website-settings';
import websiteSettingsInquiriesRoutes from './api/website-settings-inquiries';
import websiteSettingsNewsRoutes from './api/website-settings-news';
import websiteSettingsGalleriesRoutes from './api/website-settings-galleries';
import websiteSettingsNoticeboardRoutes from './api/website-settings-noticeboard';
import hrVacanciesRoutes from './api/hr-vacancies';
import hrApplicationsRoutes from './api/hr-applications';
import paymentPlanRoutes from './api/payment-plans';
import fundingRoutes from './api/funding';
import clinicRoutes from './api/clinic';
import farmRoutes from './api/farm';
import diningHallRoutes from './api/dining-hall';
import prefectsRoutes from './api/prefects';
import disciplineRoutes from './api/discipline';
import schedulesRoutes from './api/schedules';
import tuckshopRoutes from './api/tuckshop';
import walletRoutes from './api/wallets';
import icd10Routes from './api/icd10';
import setupRoutes from './api/setup';
import acadexRoutes from './api/acadex';
import studentRequestsRoutes from './api/student-requests';
import adminLeadershipRoutes from './api/admin-leadership';
import fiscalRoutes from './api/fiscal';
import tillsRoutes from './api/tills';
import creditNotesRoutes from './api/credit-notes';
import complianceRoutes from './api/compliance';

import { resolveTrustProxySetting } from './lib/client-ip';

const app = express();
const trustProxy = resolveTrustProxySetting();
if (trustProxy !== false) {
  app.set('trust proxy', trustProxy);
}
const port = process.env.PORT || 5000;
// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
// Secure CORS policy
const allowedOrigins = process.env.FRONTEND_URL 
  ? [process.env.FRONTEND_URL] 
  : ['http://localhost:3000', 'http://localhost:5173'];

app.use(cors({
  origin: function(origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1 || process.env.NODE_ENV === 'development') {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));
app.use(express.json({
  limit: '2mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(morgan('dev'));
// Security: Removed global express.static('../storage') to enforce tenant & RBAC isolation via /api/storage/*
// Security: Rate Limiting
// Apply global rate limiter to all requests
import { globalLimiter, authLimiter, mutationLimiter } from './middleware/rate-limit';
import { auditMiddleware } from './middleware/audit';
import { sanitizeInput } from './middleware/sanitize';
import { notificationWorker } from './jobs/notification-worker';
import { libraryReminderWorker } from './jobs/library-reminder-job';
import { loginAttemptsCleanupWorker } from './jobs/login-attempts-cleanup-job';
notificationWorker.start();
libraryReminderWorker.start();
loginAttemptsCleanupWorker.start();
app.use(sanitizeInput);
app.use(globalLimiter);
app.use(mutationLimiter);
app.use(auditMiddleware);
// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/acadex', acadexRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/users', userRoutes);
app.use('/api/me', userRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/webhooks', webhooksRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/procurement', procurementRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/ancillary', ancillaryRoutes);
app.use('/api/library', libraryRoutes);
app.use('/api/transfers', transfersRoutes);
app.use('/api/transport-routes', transportRoutes);
app.use('/api/vehicles', vehiclesRoutes);
app.use('/api/transports', transportsRoutes);
app.use('/api/transport-fleet', transportFleetRoutes);
app.use('/api/transport-driver', transportDriverRoutes);
app.use('/api/transport-parent', transportParentRoutes);
app.use('/api/fees', feesRoutes);
app.use('/api/grades', gradeRoutes);
app.use('/api/marks', marksRoutes);
app.use('/api/supervisors', supervisorRoutes);
app.use('/api/extensions', extensionRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/uniforms', uniformsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/report-data', reportDataRoutes);
app.use('/api/academic-tools', academicToolsRouter);
app.use('/api/grading', gradingRouter);
app.use('/api/cbt', cbtRoutes);
app.use('/api/question-bank', questionBankRoutes);
app.use('/api/syllabus', syllabusRoutes);
app.use('/api/schemes', schemesRoutes);
app.use('/api/lesson-plan', lessonPlanRoutes);
app.use('/api/lesson-plans', lessonPlanRoutes);
app.use('/api/assessments', assessmentsRoutes);
app.use('/api/staff-attendance', staffAttendanceRoutes);
app.use('/api/clinic', clinicRoutes);
app.use('/clinic', clinicRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/live-class', liveClassRoutes);
app.use('/api/leave', leaveRoutes);
app.use('/api/awards', awardsRoutes);
import bursariesRoutes from './api/bursaries';
app.use('/api/bursaries', bursariesRoutes);
app.use('/api/chaplaincy', chaplaincyRoutes);
app.use('/api/courses', coursesRoutes);
app.use('/api/study-materials', studyMaterialRoutes);
app.use('/api/payslips', payslipRoutes);
app.use('/api/reception', receptionRoutes);
app.use('/api/website-settings', websiteSettingsRoutes);
app.use('/api/website-settings/inquiries', websiteSettingsInquiriesRoutes);
app.use('/api/website-settings/news', websiteSettingsNewsRoutes);
app.use('/api/website-settings/galleries', websiteSettingsGalleriesRoutes);
app.use('/api/website-settings/noticeboard', websiteSettingsNoticeboardRoutes);
app.use('/api/hr/vacancies', hrVacanciesRoutes);
app.use('/api/hr/applications', hrApplicationsRoutes);
app.use('/api/payment-plans', paymentPlanRoutes);
app.use('/api/funding', fundingRoutes);
import sportsExtendedRoutes from './api/sports-extended';
app.use('/api/announcements', announcementsRoutes);
app.use('/api/sports-extended', sportsExtendedRoutes);
app.use('/api/meeting-minutes', meetingMinutesRoutes);
app.use('/api/farm', farmRoutes);
app.use('/api/dining-hall', diningHallRoutes);
app.use('/api/prefects', prefectsRoutes);
app.use('/api/discipline', disciplineRoutes);
app.use('/api/schedules', schedulesRoutes);
app.use('/api/tuckshop', tuckshopRoutes);
app.use('/api/wallets', walletRoutes);
app.use('/api/icd10', icd10Routes);
app.use('/api/setup', setupRoutes);
app.use('/api/student-requests', studentRequestsRoutes);
app.use('/api/admin/leadership', adminLeadershipRoutes);
import bursarDashboardRoutes from './api/bursar-dashboard';
app.use('/api/bursar-dashboard', bursarDashboardRoutes);
import bursarRoutes from './api/bursar';
app.use('/api/bursar', bursarRoutes);
app.use('/api/fiscal', fiscalRoutes);
app.use('/fiscal', fiscalRoutes);
app.use('/api/tills', tillsRoutes);
app.use('/tills', tillsRoutes);
app.use('/api/credit-notes', creditNotesRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/compliance', complianceRoutes);
app.use('/public', publicRoutes);
app.use('/api/public', publicRoutes);
import tripsRoutes from './api/trips';
app.use('/api/trips', tripsRoutes);
import parentApprovalsRoutes from './api/parent-approvals';
app.use('/api/parent/approvals', parentApprovalsRoutes);
import gateRoutes from './api/gate';
app.use('/api/gate', gateRoutes);
import qrRoutes from './api/qr';
app.use('/api/qr', qrRoutes);
app.use('/api', qrRoutes);
import paymentsRoutes from './api/payments';
app.use('/api/payments', paymentsRoutes);
import alumniRoutes from './api/alumni';
app.use('/api/alumni', alumniRoutes);
import trialRequestsRoutes from './api/trial-requests';
app.use('/api/trial-requests', trialRequestsRoutes);
import invitesRoutes from './api/invites';
app.use('/api/invites', invitesRoutes);
import superAdminSchoolsRoutes from './api/super-admin-schools';
app.use('/api/super-admin/schools', superAdminSchoolsRoutes);
import saasBillingRoutes from './api/saas-billing';
app.use('/api/saas-billing', saasBillingRoutes);
import { startDailyBillingScheduler } from './jobs/daily-billing-lifecycle.job';
startDailyBillingScheduler();
import { startDataRetentionScheduler } from './jobs/data-retention.job';
startDataRetentionScheduler();
import schoolInvitesRoutes from './api/school-invites';
app.use('/api/school-invites', schoolInvitesRoutes);
import superAdminOverviewRoutes from './api/super-admin-overview';
app.use('/api/super-admin/overview', superAdminOverviewRoutes);
import academicCalendarRoutes from './api/academic-calendar';
app.use('/api/academic-calendar', academicCalendarRoutes);
import enrolmentsRoutes from './api/enrolments';
app.use('/api/enrolments', enrolmentsRoutes);
import studentLifecycleRoutes from './api/student-lifecycle';
app.use('/api/student-lifecycle', studentLifecycleRoutes);
import payrollModeRoutes from './api/payroll-mode';
app.use('/api/payroll-mode', payrollModeRoutes);
import admissionsRoutes from './api/admissions';
app.use('/api/admissions', admissionsRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).send('OK');
});

// Central Express 5 error handler — never leak stack traces or Prisma internals to clients
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);

  if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Uploaded payload exceeds the allowed size limit.' });
  }
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  if (err?.code === 'P2002') {
    return res.status(409).json({ error: 'A conflicting record already exists.' });
  }
  if (err?.code === 'P2025') {
    return res.status(404).json({ error: 'Requested record was not found.' });
  }

  console.error('[UnhandledError]', err?.message || err);
  const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  const message = status < 500 && err?.message ? err.message : 'Internal server error';
  return res.status(status).json({ error: message });
});

import prisma from './lib/prisma';

const server = app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});

const shutdown = (signal: string) => {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch {
      // ignore disconnect errors during shutdown
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
