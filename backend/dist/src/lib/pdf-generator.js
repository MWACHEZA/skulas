"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateAcademicReportPDF = generateAcademicReportPDF;
const pdfkit_1 = __importDefault(require("pdfkit"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const STORAGE_ROOT = path_1.default.join(__dirname, '../../storage');
function resolveLocalImagePath(rawPath) {
    if (!rawPath || typeof rawPath !== 'string')
        return null;
    if (rawPath.startsWith('http://') || rawPath.startsWith('https://'))
        return null;
    const cleaned = rawPath
        .replace(/^\/api\/storage\/media\/global\//, '')
        .replace(/^\/api\/storage\/file\//, '')
        .replace(/^\/storage\//, '')
        .replace(/^\/+/, '');
    const candidates = [
        path_1.default.join(STORAGE_ROOT, cleaned),
        path_1.default.join(STORAGE_ROOT, 'global', cleaned),
        path_1.default.join(__dirname, '../../', cleaned),
    ];
    for (const cand of candidates) {
        try {
            const normalized = path_1.default.normalize(cand);
            if (!normalized.startsWith(path_1.default.normalize(STORAGE_ROOT)) && !normalized.startsWith(path_1.default.normalize(path_1.default.join(__dirname, '../../')))) {
                continue;
            }
            if (fs_1.default.existsSync(normalized) && fs_1.default.statSync(normalized).isFile()) {
                const ext = path_1.default.extname(normalized).toLowerCase();
                if (['.png', '.jpg', '.jpeg'].includes(ext)) {
                    return normalized;
                }
            }
        }
        catch {
            // Ignore unreadable path
        }
    }
    return null;
}
function calcGpaPoint(score) {
    if (score >= 75)
        return 4.0;
    if (score >= 70)
        return 3.5;
    if (score >= 65)
        return 3.0;
    if (score >= 60)
        return 2.5;
    if (score >= 55)
        return 2.0;
    if (score >= 50)
        return 1.5;
    if (score >= 40)
        return 1.0;
    return 0.0;
}
async function generateAcademicReportPDF(data, res) {
    const doc = new pdfkit_1.default({ margin: 45, size: 'A4' });
    const schoolTypeLower = (data.school.type || '').toLowerCase();
    const isMedical = schoolTypeLower.includes('nursing') || schoolTypeLower.includes('medical');
    const isTertiary = typeof data.isTertiary === 'boolean'
        ? data.isTertiary
        : /tertiary|university|varsity|college|poly|seminary|nursing|medical|vocational|technical/.test(schoolTypeLower);
    const primaryColor = data.school.branding?.primaryColor || '#1e3a8a';
    const secondaryColor = '#475569';
    const docSlug = isTertiary ? 'Transcript' : 'Report';
    const safeStudentId = (data.student.studentId || 'Student').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeTerm = (data.term || 'Period').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${safeStudentId}_${docSlug}_${safeTerm}_${data.year}.pdf`);
    doc.pipe(res);
    // --- Header Banner ---
    doc.rect(0, 0, doc.page.width, 96).fill(primaryColor);
    const logoPath = resolveLocalImagePath(data.school.logo || data.school.branding?.logo);
    let textStartX = 45;
    if (logoPath) {
        try {
            doc.image(logoPath, 45, 18, { fit: [60, 60] });
            textStartX = 118;
        }
        catch {
            textStartX = 45;
        }
    }
    doc
        .fillColor('#ffffff')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text((data.school.name || 'ACADEMIC INSTITUTION').toUpperCase(), textStartX, 24, { width: 430 });
    const subHeaderParts = [data.school.address, data.school.phone, data.school.email].filter(Boolean);
    doc
        .fontSize(9.5)
        .font('Helvetica')
        .fillColor('#e2e8f0')
        .text(subHeaderParts.join('  •  ') || 'Academic Excellence Registry', textStartX, 52, { width: 430 });
    if (data.school.motto) {
        doc.fontSize(8.5).font('Helvetica-Oblique').text(`"${data.school.motto}"`, textStartX, 68, { width: 430 });
    }
    // --- Title ---
    const docTitle = isTertiary
        ? data.isCumulativeTranscript
            ? 'OFFICIAL CUMULATIVE ACADEMIC TRANSCRIPT'
            : 'OFFICIAL ACADEMIC TRANSCRIPT'
        : isMedical
            ? 'COMPETENCY ASSESSMENT REPORT'
            : 'OFFICIAL TERM REPORT CARD';
    doc
        .fillColor(primaryColor)
        .fontSize(14.5)
        .font('Helvetica-Bold')
        .text(docTitle, 45, 112, { align: 'center', width: doc.page.width - 90 });
    // --- Student Info Box ---
    const infoTop = 138;
    doc.roundedRect(45, infoTop, doc.page.width - 90, 66, 6).fillAndStroke('#f8fafc', '#e2e8f0');
    doc.fillColor(secondaryColor).fontSize(8.5).font('Helvetica-Bold');
    doc.text(isTertiary ? 'STUDENT / CANDIDATE NAME' : 'STUDENT NAME', 58, infoTop + 10);
    doc.text('REGISTRATION / STUDENT ID', 260, infoTop + 10);
    doc.text(isTertiary ? 'PROGRAMME / COHORT' : 'CLASS / FORM', 415, infoTop + 10);
    doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold');
    doc.text(data.student.name || 'N/A', 58, infoTop + 22, { width: 190 });
    doc.text(data.student.studentId || 'N/A', 260, infoTop + 22, { width: 145 });
    doc.text(data.student.class?.name || 'Assigned Program', 415, infoTop + 22, { width: 130 });
    doc.fillColor(secondaryColor).fontSize(8.5).font('Helvetica-Bold');
    doc.text(isTertiary ? 'ACADEMIC SESSION / SEMESTER' : 'TERM & ACADEMIC YEAR', 58, infoTop + 40);
    doc.text('DATE ISSUED', 260, infoTop + 40);
    doc.text(isTertiary ? 'CUMULATIVE GPA' : 'TERM AVERAGE', 415, infoTop + 40);
    const avgScore = data.grades.length > 0
        ? Math.round(data.grades.reduce((acc, g) => acc + (Number(g.score) || 0), 0) / data.grades.length)
        : 0;
    let computedGpa = data.gpa;
    if (isTertiary && (computedGpa === undefined || computedGpa === null)) {
        let totalPts = 0;
        let totalCr = 0;
        for (const g of data.grades) {
            const cr = Number(g.credits ?? g.subject?.credits ?? 3) || 3;
            const pts = typeof g.gradePoint === 'number' ? g.gradePoint : calcGpaPoint(Number(g.score) || 0);
            totalPts += pts * cr;
            totalCr += cr;
        }
        computedGpa = totalCr > 0 ? Math.round((totalPts / totalCr) * 100) / 100 : 0;
    }
    doc.fillColor('#0f172a').fontSize(9.5).font('Helvetica');
    doc.text(`${data.term} • ${data.year}`, 58, infoTop + 51);
    doc.text(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), 260, infoTop + 51);
    doc.font('Helvetica-Bold').fillColor(primaryColor);
    doc.text(isTertiary ? `${(computedGpa ?? 0).toFixed(2)} / 4.00 (${avgScore}%)` : `${avgScore}%`, 415, infoTop + 51);
    // --- Grades / Transcript Table ---
    const tableTop = 220;
    doc
        .fillColor(primaryColor)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(isTertiary ? 'COURSE RESULTS & ACADEMIC TRANSCRIPT LEDGER' : 'SUBJECT PERFORMANCE BREAKDOWN', 45, tableTop);
    const headerY = tableTop + 18;
    const tableWidth = doc.page.width - 90;
    doc.rect(45, headerY, tableWidth, 22).fill(primaryColor);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
    if (isTertiary) {
        doc.text('COURSE / MODULE', 53, headerY + 7);
        doc.text('CREDITS', 255, headerY + 7, { width: 48, align: 'center' });
        doc.text('MARK', 308, headerY + 7, { width: 45, align: 'center' });
        doc.text('GRADE', 358, headerY + 7, { width: 52, align: 'center' });
        doc.text('PTS', 415, headerY + 7, { width: 35, align: 'center' });
        doc.text('REMARKS', 456, headerY + 7, { width: 90 });
    }
    else {
        doc.text('SUBJECT', 53, headerY + 7);
        doc.text('MARK (%)', 260, headerY + 7, { width: 55, align: 'center' });
        doc.text('GRADE', 320, headerY + 7, { width: 50, align: 'center' });
        doc.text('TEACHER REMARKS', 378, headerY + 7, { width: 165 });
    }
    let currentY = headerY + 22;
    if (data.grades.length === 0) {
        doc.rect(45, currentY, tableWidth, 32).fill('#f8fafc');
        doc
            .fillColor('#64748b')
            .font('Helvetica-Oblique')
            .fontSize(9.5)
            .text(isTertiary
            ? 'No course grades recorded on this transcript period yet.'
            : 'No released subject grades for this term.', 45, currentY + 11, { width: tableWidth, align: 'center' });
        currentY += 34;
    }
    else {
        data.grades.forEach((g, index) => {
            if (currentY > doc.page.height - 170) {
                doc.addPage();
                currentY = 45;
            }
            if (index % 2 === 1) {
                doc.rect(45, currentY, tableWidth, 22).fill('#f8fafc');
            }
            else {
                doc.rect(45, currentY, tableWidth, 22).fill('#ffffff');
            }
            const subjectLabel = g.subject?.code ? `${g.subject.code} — ${g.subject.name}` : g.subject?.name || 'Subject';
            const scoreVal = Number(g.score) || 0;
            const remarkText = (g.teacherComment || (scoreVal >= 75 ? 'Distinction' : scoreVal >= 50 ? 'Satisfactory' : 'Needs Review')).slice(0, 42);
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.8);
            if (isTertiary) {
                const cr = Number(g.credits ?? g.subject?.credits ?? 3) || 3;
                const pts = typeof g.gradePoint === 'number' ? g.gradePoint : calcGpaPoint(scoreVal);
                doc.text(subjectLabel, 53, currentY + 6, { width: 198, ellipsis: true });
                doc.font('Helvetica').text(String(cr), 255, currentY + 6, { width: 48, align: 'center' });
                doc.font('Helvetica-Bold').text(`${scoreVal}%`, 308, currentY + 6, { width: 45, align: 'center' });
                doc.text(g.grade || 'Pass', 358, currentY + 6, { width: 52, align: 'center' });
                doc.font('Helvetica').text(pts.toFixed(1), 415, currentY + 6, { width: 35, align: 'center' });
                doc.fillColor('#475569').fontSize(8).text(remarkText, 456, currentY + 7, { width: 90, ellipsis: true });
            }
            else {
                doc.text(subjectLabel, 53, currentY + 6, { width: 202, ellipsis: true });
                doc.text(`${scoreVal}%`, 260, currentY + 6, { width: 55, align: 'center' });
                doc.text(g.grade || '—', 320, currentY + 6, { width: 50, align: 'center' });
                doc.fillColor('#475569').font('Helvetica').fontSize(8.2).text(remarkText, 378, currentY + 6, { width: 165, ellipsis: true });
            }
            doc.rect(45, currentY + 22, tableWidth, 0.5).fill('#e2e8f0');
            currentY += 22;
        });
    }
    // --- Summary Strip ---
    currentY += 14;
    if (currentY > doc.page.height - 180) {
        doc.addPage();
        currentY = 45;
    }
    doc.roundedRect(45, currentY, tableWidth, 42, 6).fillAndStroke('#eff6ff', '#bfdbfe');
    doc.fillColor('#1e3a8a').font('Helvetica-Bold').fontSize(8.5);
    if (isTertiary) {
        const crTotal = data.totalCredits ?? data.grades.reduce((acc, g) => acc + (Number(g.credits ?? g.subject?.credits ?? 3) || 3), 0);
        doc.text(`COURSES: ${data.grades.length}`, 60, currentY + 15);
        doc.text(`CREDITS EARNED: ${crTotal}`, 165, currentY + 15);
        doc.text(`GPA: ${(computedGpa ?? 0).toFixed(2)} / 4.00`, 305, currentY + 15);
        doc.text(`CLASSIFICATION: ${data.classification || (avgScore >= 75 ? 'DISTINCTION' : avgScore >= 65 ? 'MERIT' : avgScore >= 50 ? 'PASS' : 'PENDING')}`, 405, currentY + 15, { width: 140 });
    }
    else {
        doc.text(`SUBJECTS: ${data.grades.length}`, 60, currentY + 15);
        doc.text(`OVERALL AVERAGE: ${avgScore}%`, 165, currentY + 15);
        const posStr = data.classPosition
            ? `${data.classPosition}${data.totalClassStudents ? ` / ${data.totalClassStudents}` : ''}`
            : '—';
        doc.text(`CLASS STANDING: ${posStr}`, 305, currentY + 15);
        doc.text(`ATTENDANCE: ${data.attendance?.rate ?? 100}%`, 440, currentY + 15);
    }
    currentY += 56;
    // --- Remarks Section ---
    if (isTertiary) {
        const regNote = data.globalComment ||
            data.principalComment ||
            'Certified true record of academic performance issued by the Office of the Registrar & Academic Board.';
        doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(10).text("REGISTRAR'S / ACADEMIC BOARD CERTIFICATION", 45, currentY);
        doc.roundedRect(45, currentY + 14, tableWidth, 48, 6).stroke('#cbd5e1');
        doc.fillColor('#334155').font('Helvetica-Oblique').fontSize(9).text(regNote, 55, currentY + 24, { width: tableWidth - 20 });
        currentY += 72;
    }
    else {
        const ctComment = data.classTeacherComment || data.globalComment || 'Steady academic progress and good classroom participation throughout the term.';
        const headComment = data.principalComment || 'Commendable effort and conduct. Encouraged to maintain focus in upcoming assessments.';
        doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(9.5).text("CLASS TEACHER'S REMARKS", 45, currentY);
        doc.roundedRect(45, currentY + 13, tableWidth / 2 - 8, 52, 6).stroke('#cbd5e1');
        doc.fillColor('#334155').font('Helvetica-Oblique').fontSize(8.5).text(`"${ctComment}"`, 53, currentY + 21, { width: tableWidth / 2 - 24 });
        doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(9.5).text("PRINCIPAL / HEAD'S REMARKS", 45 + tableWidth / 2 + 8, currentY);
        doc.roundedRect(45 + tableWidth / 2 + 8, currentY + 13, tableWidth / 2 - 8, 52, 6).stroke('#cbd5e1');
        doc.fillColor('#334155').font('Helvetica-Oblique').fontSize(8.5).text(`"${headComment}"`, 45 + tableWidth / 2 + 16, currentY + 21, { width: tableWidth / 2 - 24 });
        currentY += 76;
    }
    // --- Footer / Signatures ---
    const footerY = Math.max(currentY + 20, doc.page.height - 95);
    if (footerY > doc.page.height - 50) {
        doc.addPage();
    }
    const sigY = doc.page.height - 95;
    const sigImgPath = resolveLocalImagePath(data.signatureUrl);
    if (sigImgPath) {
        try {
            doc.image(sigImgPath, 385, sigY - 38, { fit: [110, 34] });
        }
        catch {
            // Ignore signature draw failure
        }
    }
    doc.rect(55, sigY, 150, 1).fill('#94a3b8');
    doc.rect(365, sigY, 160, 1).fill('#94a3b8');
    doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(8.5);
    doc.text(isTertiary ? 'Dean / Head of Department' : 'Class Teacher Signature', 55, sigY + 6, { width: 150, align: 'center' });
    doc.text(isTertiary ? 'Academic Registrar & Official Seal' : 'Principal / Head of Institution', 365, sigY + 6, { width: 160, align: 'center' });
    doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#94a3b8')
        .text(`Acadex Official Document • Generated ${new Date().toLocaleDateString()} • Valid only without alteration`, 45, doc.page.height - 32, { align: 'center', width: doc.page.width - 90 });
    doc.end();
}
