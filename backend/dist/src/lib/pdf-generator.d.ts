import { Response } from 'express';
interface ReportData {
    student: {
        name: string;
        studentId: string;
        class?: {
            name: string;
            level?: string;
        };
    };
    grades: Array<{
        subject: {
            name: string;
            code?: string;
            credits?: number;
        };
        score: number;
        grade: string;
        gradePoint?: number;
        teacherComment?: string;
        credits?: number;
    }>;
    attendance: {
        present: number;
        absent: number;
        rate: number;
    };
    school: {
        name: string;
        address?: string;
        email?: string;
        phone?: string;
        logo?: string;
        type?: string;
        levels?: string[];
        motto?: string;
        branding?: {
            primaryColor?: string;
            logo?: string;
        };
    };
    term: string;
    year: string;
    isTertiary?: boolean;
    isCumulativeTranscript?: boolean;
    classTeacherComment?: string | null;
    principalComment?: string | null;
    globalComment?: string | null;
    classPosition?: number | null;
    totalClassStudents?: number | null;
    gpa?: number | null;
    totalCredits?: number | null;
    classification?: string | null;
    signatureUrl?: string | null;
}
export declare function generateAcademicReportPDF(data: ReportData, res: Response): Promise<void>;
export {};
