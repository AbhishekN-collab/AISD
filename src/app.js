const express = require('express');
const fs = require('fs');
const path = require('path');
const { initDb } = require('./db');
const {
  hashPassword,
  comparePassword,
  generateToken,
  createAuthenticateToken,
  requireRole
} = require('./auth');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

function evaluateEligibility(student, job) {
  const cgpaPassed = student.cgpa >= job.min_cgpa;
  const allowedBranches = job.allowed_branch
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
  const studentBranch = student.branch.trim().toUpperCase();
  const branchPassed = allowedBranches.includes('ALL') || allowedBranches.includes(studentBranch);
  const backlogsPassed = student.backlogs <= job.max_backlogs;

  const checks = [
    {
      rule: 'cgpa',
      label: 'Minimum CGPA',
      passed: cgpaPassed,
      message: cgpaPassed
        ? `CGPA ${student.cgpa} meets minimum requirement of ${job.min_cgpa}`
        : `CGPA ${student.cgpa} is below minimum requirement of ${job.min_cgpa}`
    },
    {
      rule: 'branch',
      label: 'Allowed Branch',
      passed: branchPassed,
      message: branchPassed
        ? `Branch ${studentBranch} is in allowed branches (${job.allowed_branch})`
        : `Branch ${studentBranch} is not in allowed branches (${job.allowed_branch})`
    },
    {
      rule: 'backlogs',
      label: 'Maximum Backlogs',
      passed: backlogsPassed,
      message: backlogsPassed
        ? `Backlogs (${student.backlogs}) within limit of ${job.max_backlogs}`
        : `Backlogs (${student.backlogs}) exceed limit of ${job.max_backlogs}`
    }
  ];

  const eligible = cgpaPassed && branchPassed && backlogsPassed;
  const reasons = checks.map((c) => c.message);
  const failureReasons = checks.filter((c) => !c.passed).map((c) => c.message);

  return {
    eligible,
    checks,
    reasons,
    failureReasons
  };
}

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function autoCloseExpiredJobs(database) {
  const today = getTodayDateString();
  database
    .prepare("UPDATE jobs SET status = 'closed' WHERE status = 'active' AND last_date < ?")
    .run(today);
}

function getCompanyDeletionCheck(database, companyId) {
  const jobStats = database
    .prepare(
      `SELECT COUNT(*) AS total_jobs,
              COALESCE(SUM(CASE WHEN status != 'closed' THEN 1 ELSE 0 END), 0) AS open_jobs
       FROM jobs
       WHERE company_id = ?`
    )
    .get(companyId);

  const inProgressRow = database
    .prepare(
      `SELECT COUNT(*) AS count
       FROM applications a
       JOIN jobs j ON a.job_id = j.id
       WHERE j.company_id = ? AND a.status IN ('Applied', 'Shortlisted')`
    )
    .get(companyId);

  const totalJobs = Number(jobStats.total_jobs || 0);
  const openJobs = Number(jobStats.open_jobs || 0);
  const inProgressCount = Number(inProgressRow.count || 0);

  const allJobsClosed = totalJobs > 0 && openJobs === 0;
  const canDelete = inProgressCount === 0 || allJobsClosed;
  const blockedReason = canDelete
    ? ''
    : `${inProgressCount} ${inProgressCount === 1 ? 'application' : 'applications'} still in progress`;

  return {
    total_jobs: totalJobs,
    open_jobs: openJobs,
    in_progress_applications: inProgressCount,
    can_delete: canDelete,
    delete_blocked_reason: blockedReason
  };
}

function createApp({ db, uploadsDir = DEFAULT_UPLOADS_DIR } = {}) {
  const database = db || initDb();
  const authenticateToken = createAuthenticateToken(database);
  const app = express();

  fs.mkdirSync(uploadsDir, { recursive: true });

  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, branch, cgpa, backlogs, phone } = req.body || {};

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanBranch = typeof branch === 'string' ? branch.trim().toUpperCase() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    const parsedCgpa = Number(cgpa);
    const parsedBacklogs = Number(backlogs);

    if (!cleanName) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }
    if (!cleanBranch) {
      return res.status(400).json({ error: 'Branch is required' });
    }
    if (cgpa === '' || cgpa === null || cgpa === undefined || !Number.isFinite(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
      return res.status(400).json({ error: 'CGPA must be a number between 0 and 10' });
    }
    if (backlogs === '' || backlogs === null || backlogs === undefined || !Number.isInteger(parsedBacklogs) || parsedBacklogs < 0) {
      return res.status(400).json({ error: 'Backlogs must be a non-negative whole number' });
    }
    if (!cleanPhone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    const existing = database
      .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
      .get(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = hashPassword(password);

    const registerTransaction = database.transaction(() => {
      const userResult = database
        .prepare('INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)')
        .run(cleanName, cleanEmail, passwordHash, 'student', 'active');

      const userId = userResult.lastInsertRowid;

      database
        .prepare('INSERT INTO students (user_id, branch, cgpa, backlogs, phone) VALUES (?, ?, ?, ?, ?)')
        .run(userId, cleanBranch, parsedCgpa, parsedBacklogs, cleanPhone);

      return {
        id: Number(userId),
        name: cleanName,
        email: cleanEmail,
        role: 'student',
        status: 'active'
      };
    });

    const user = registerTransaction();
    return res.status(201).json({
      message: 'Registration successful. You can now sign in.',
      user
    });
  });

  app.post('/api/auth/register-company', (req, res) => {
    const { company_name, name, email, password, website, phone } = req.body || {};

    const cleanCompanyName = typeof company_name === 'string' ? company_name.trim() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanWebsite = typeof website === 'string' ? website.trim() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

    if (!cleanCompanyName) {
      return res.status(400).json({ error: 'Company name is required' });
    }
    if (!cleanName) {
      return res.status(400).json({ error: 'Contact person name is required' });
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }
    if (!cleanWebsite) {
      return res.status(400).json({ error: 'Company website is required' });
    }
    if (!cleanPhone) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    const existing = database
      .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
      .get(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = hashPassword(password);

    const registerCompanyTx = database.transaction(() => {
      const userResult = database
        .prepare('INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)')
        .run(cleanName, cleanEmail, passwordHash, 'company', 'pending');

      const userId = Number(userResult.lastInsertRowid);

      const companyResult = database
        .prepare('INSERT INTO companies (user_id, company_name, website, phone) VALUES (?, ?, ?, ?)')
        .run(userId, cleanCompanyName, cleanWebsite, cleanPhone);

      return {
        user: {
          id: userId,
          name: cleanName,
          email: cleanEmail,
          role: 'company',
          status: 'pending'
        },
        company: {
          id: Number(companyResult.lastInsertRowid),
          company_name: cleanCompanyName,
          website: cleanWebsite,
          phone: cleanPhone
        }
      };
    });

    const created = registerCompanyTx();
    return res.status(201).json({
      message: 'Company registration submitted. Your account is pending placement cell approval.',
      ...created
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!cleanEmail || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = database
      .prepare('SELECT id, name, email, password_hash, role, status FROM users WHERE LOWER(email) = ?')
      .get(cleanEmail);

    if (!user || !comparePassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (user.status === 'pending') {
      return res.status(403).json({
        error: 'Your company account is pending approval by the placement cell.'
      });
    }
    if (user.status === 'rejected') {
      return res.status(403).json({
        error: 'Your company registration was rejected by the placement cell.'
      });
    }
    if (user.status === 'deactivated') {
      return res.status(403).json({
        error: 'Your account has been deactivated by the placement cell.'
      });
    }

    let companyName = null;
    if (user.role === 'company') {
      const comp = database
        .prepare('SELECT company_name FROM companies WHERE user_id = ?')
        .get(user.id);
      if (comp) {
        companyName = comp.company_name;
      }
    }

    const token = generateToken(user);
    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        ...(companyName ? { company_name: companyName } : {})
      }
    });
  });

  app.get('/api/auth/me', authenticateToken, (req, res) => {
    let companyName = null;
    if (req.user.role === 'company') {
      const comp = database
        .prepare('SELECT company_name FROM companies WHERE user_id = ?')
        .get(req.user.id);
      if (comp) {
        companyName = comp.company_name;
      }
    }

    return res.json({
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        status: req.user.status,
        ...(companyName ? { company_name: companyName } : {})
      }
    });
  });

  app.get('/api/jobs', authenticateToken, (req, res) => {
    autoCloseExpiredJobs(database);

    if (req.user.role === 'student') {
      const student = database
        .prepare('SELECT id, branch, cgpa, backlogs FROM students WHERE user_id = ?')
        .get(req.user.id);

      const rawJobs = database
        .prepare(
          `SELECT j.id, j.company_id, j.title, j.description, j.min_cgpa, j.allowed_branch,
                  j.max_backlogs, j.last_date, j.status, j.created_at,
                  c.company_name AS company
           FROM jobs j
           JOIN companies c ON j.company_id = c.id
           JOIN users u ON c.user_id = u.id
           WHERE j.status IN ('active', 'closed') AND u.status = 'active'
           ORDER BY j.id DESC`
        )
        .all();

      const appRows = student
        ? database
            .prepare('SELECT id, job_id, status FROM applications WHERE student_id = ?')
            .all(student.id)
        : [];
      const appByJob = new Map(appRows.map((a) => [a.job_id, a]));

      const jobs = rawJobs.map((job) => {
        const evalResult = student ? evaluateEligibility(student, job) : { eligible: false, failureReasons: [] };
        const existingApp = appByJob.get(job.id);
        return {
          ...job,
          eligible: evalResult.eligible,
          ineligible_reason: evalResult.failureReasons[0] || '',
          applied: Boolean(existingApp),
          application_status: existingApp ? existingApp.status : null
        };
      });

      return res.json({ jobs });
    }

    if (req.user.role === 'company') {
      const company = database
        .prepare('SELECT id, company_name FROM companies WHERE user_id = ?')
        .get(req.user.id);

      if (!company) {
        return res.status(404).json({ error: 'Company profile not found' });
      }

      const jobs = database
        .prepare(
          `SELECT j.id, j.company_id, j.title, j.description, j.min_cgpa, j.allowed_branch,
                  j.max_backlogs, j.last_date, j.status, j.created_at,
                  c.company_name AS company,
                  (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS applicant_count
           FROM jobs j
           JOIN companies c ON j.company_id = c.id
           WHERE j.company_id = ?
           ORDER BY j.id DESC`
        )
        .all(company.id);

      return res.json({ jobs });
    }

    const jobs = database
      .prepare(
        `SELECT j.id, j.company_id, j.title, j.description, j.min_cgpa, j.allowed_branch,
                j.max_backlogs, j.last_date, j.status, j.created_at,
                c.company_name AS company, u.status AS company_status,
                (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS applicant_count
         FROM jobs j
         JOIN companies c ON j.company_id = c.id
         JOIN users u ON c.user_id = u.id
         ORDER BY j.id DESC`
      )
      .all();

    return res.json({ jobs });
  });

  app.post('/api/jobs', authenticateToken, requireRole('company'), (req, res) => {
    const company = database
      .prepare('SELECT id, company_name FROM companies WHERE user_id = ?')
      .get(req.user.id);

    if (!company) {
      return res.status(404).json({ error: 'Company profile not found' });
    }

    const { title, description, min_cgpa, allowed_branch, max_backlogs, last_date } = req.body || {};

    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanDescription = typeof description === 'string' ? description.trim() : '';
    const cleanBranch = typeof allowed_branch === 'string' ? allowed_branch.trim().toUpperCase() : '';
    const cleanLastDate = typeof last_date === 'string' ? last_date.trim() : '';
    const parsedCgpa = Number(min_cgpa);
    const parsedBacklogs = Number(max_backlogs);

    if (!cleanTitle) {
      return res.status(400).json({ error: 'Job title is required' });
    }
    if (!cleanDescription) {
      return res.status(400).json({ error: 'Job description is required' });
    }
    if (min_cgpa === '' || min_cgpa === null || min_cgpa === undefined || !Number.isFinite(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
      return res.status(400).json({ error: 'Minimum CGPA must be between 0 and 10' });
    }
    if (!cleanBranch) {
      return res.status(400).json({ error: 'Allowed branch is required' });
    }
    if (max_backlogs === '' || max_backlogs === null || max_backlogs === undefined || !Number.isInteger(parsedBacklogs) || parsedBacklogs < 0) {
      return res.status(400).json({ error: 'Maximum backlogs must be a non-negative whole number' });
    }
    if (!DATE_REGEX.test(cleanLastDate)) {
      return res.status(400).json({ error: 'Last date must be a valid date (YYYY-MM-DD)' });
    }

    const result = database
      .prepare(
        `INSERT INTO jobs (company_id, title, description, min_cgpa, allowed_branch, max_backlogs, last_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        company.id,
        cleanTitle,
        cleanDescription,
        parsedCgpa,
        cleanBranch,
        parsedBacklogs,
        cleanLastDate,
        'active'
      );

    const job = database
      .prepare(
        `SELECT j.id, j.company_id, j.title, j.description, j.min_cgpa, j.allowed_branch,
                j.max_backlogs, j.last_date, j.status, j.created_at,
                c.company_name AS company
         FROM jobs j
         JOIN companies c ON j.company_id = c.id
         WHERE j.id = ?`
      )
      .get(result.lastInsertRowid);

    return res.status(201).json({
      message: 'Job posted successfully',
      job
    });
  });

  app.patch('/api/jobs/:id/status', authenticateToken, requireRole('placement_cell'), (req, res) => {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    const { status } = req.body || {};
    if (!['active', 'deactivated'].includes(status)) {
      return res.status(400).json({ error: 'Status must be active or deactivated' });
    }

    const existing = database.prepare('SELECT id FROM jobs WHERE id = ?').get(jobId);
    if (!existing) {
      return res.status(404).json({ error: 'Job not found' });
    }

    database.prepare('UPDATE jobs SET status = ? WHERE id = ?').run(status, jobId);

    const job = database
      .prepare(
        `SELECT j.id, j.company_id, j.title, j.description, j.min_cgpa, j.allowed_branch,
                j.max_backlogs, j.last_date, j.status, j.created_at,
                c.company_name AS company
         FROM jobs j
         JOIN companies c ON j.company_id = c.id
         WHERE j.id = ?`
      )
      .get(jobId);

    return res.json({
      message: `Job ${status === 'deactivated' ? 'deactivated' : 'activated'} successfully`,
      job
    });
  });

  app.get('/api/students/profile', authenticateToken, requireRole('student'), (req, res) => {
    const profile = database
      .prepare(
        `SELECT s.id, s.user_id, u.name, u.email, s.branch, s.cgpa, s.backlogs, s.phone
         FROM students s
         JOIN users u ON s.user_id = u.id
         WHERE s.user_id = ?`
      )
      .get(req.user.id);

    if (!profile) {
      return res.status(404).json({ error: 'Student profile not found' });
    }

    return res.json({ profile });
  });

  app.get('/api/jobs/:id/eligibility', authenticateToken, requireRole('student'), (req, res) => {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    const job = database
      .prepare(
        `SELECT j.id, j.title, j.description, j.min_cgpa, j.allowed_branch, j.max_backlogs, j.last_date,
                c.company_name AS company
         FROM jobs j
         JOIN companies c ON j.company_id = c.id
         WHERE j.id = ?`
      )
      .get(jobId);

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    const student = database
      .prepare('SELECT id, branch, cgpa, backlogs FROM students WHERE user_id = ?')
      .get(req.user.id);

    if (!student) {
      return res.status(404).json({ error: 'Student profile not found' });
    }

    const evaluation = evaluateEligibility(student, job);

    return res.json({
      eligible: evaluation.eligible,
      job,
      checks: evaluation.checks,
      reasons: evaluation.reasons
    });
  });

  app.post('/api/jobs/:id/apply', authenticateToken, requireRole('student'), (req, res) => {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    autoCloseExpiredJobs(database);

    const job = database
      .prepare(
        `SELECT j.id, j.title, j.min_cgpa, j.allowed_branch, j.max_backlogs, j.status,
                c.company_name AS company, u.status AS company_status
         FROM jobs j
         JOIN companies c ON j.company_id = c.id
         JOIN users u ON c.user_id = u.id
         WHERE j.id = ?`
      )
      .get(jobId);

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.status === 'closed') {
      return res.status(400).json({ error: 'This job is closed and no longer accepting applications' });
    }
    if (job.status !== 'active' || job.company_status !== 'active') {
      return res.status(400).json({ error: 'This job is no longer accepting applications' });
    }

    const student = database
      .prepare('SELECT id, branch, cgpa, backlogs FROM students WHERE user_id = ?')
      .get(req.user.id);

    if (!student) {
      return res.status(404).json({ error: 'Student profile not found' });
    }

    const existingApplication = database
      .prepare('SELECT id FROM applications WHERE job_id = ? AND student_id = ?')
      .get(jobId, student.id);

    if (existingApplication) {
      return res.status(409).json({ error: 'You have already applied to this job' });
    }

    const evaluation = evaluateEligibility(student, job);
    if (!evaluation.eligible) {
      return res.status(400).json({
        error: `Not eligible to apply: ${evaluation.failureReasons.join('; ')}`,
        reasons: evaluation.failureReasons
      });
    }

    const result = database
      .prepare('INSERT INTO applications (job_id, student_id, status) VALUES (?, ?, ?)')
      .run(jobId, student.id, 'Applied');

    const application = database
      .prepare(
        `SELECT a.id, a.job_id, a.student_id, a.status, a.applied_at,
                j.title AS job_title, c.company_name AS company
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         JOIN companies c ON j.company_id = c.id
         WHERE a.id = ?`
      )
      .get(result.lastInsertRowid);

    return res.status(201).json({
      message: 'Application submitted successfully',
      application
    });
  });

  app.get('/api/applications', authenticateToken, (req, res) => {
    if (req.user.role === 'student') {
      const student = database
        .prepare('SELECT id FROM students WHERE user_id = ?')
        .get(req.user.id);

      if (!student) {
        return res.status(404).json({ error: 'Student profile not found' });
      }

      const applications = database
        .prepare(
          `SELECT a.id, a.job_id, a.status, a.applied_at,
                  j.title AS job_title, c.company_name AS company
           FROM applications a
           JOIN jobs j ON a.job_id = j.id
           JOIN companies c ON j.company_id = c.id
           WHERE a.student_id = ?
           ORDER BY a.id DESC`
        )
        .all(student.id);

      return res.json({ applications });
    }

    if (req.user.role === 'company') {
      const company = database
        .prepare('SELECT id FROM companies WHERE user_id = ?')
        .get(req.user.id);

      if (!company) {
        return res.status(404).json({ error: 'Company profile not found' });
      }

      const applications = database
        .prepare(
          `SELECT a.id, a.job_id, a.student_id, a.status, a.applied_at,
                  j.title AS job_title, c.company_name AS company,
                  u.name AS student_name, s.branch, s.cgpa
           FROM applications a
           JOIN jobs j ON a.job_id = j.id
           JOIN companies c ON j.company_id = c.id
           JOIN students s ON a.student_id = s.id
           JOIN users u ON s.user_id = u.id
           WHERE j.company_id = ?
           ORDER BY a.id DESC`
        )
        .all(company.id);

      return res.json({ applications });
    }

    const applications = database
      .prepare(
        `SELECT a.id, a.job_id, a.student_id, a.status, a.applied_at,
                j.title AS job_title, c.company_name AS company,
                u.name AS student_name, s.branch, s.cgpa
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         JOIN companies c ON j.company_id = c.id
         JOIN students s ON a.student_id = s.id
         JOIN users u ON s.user_id = u.id
         ORDER BY a.id DESC`
      )
      .all();

    return res.json({ applications });
  });

  app.get('/api/jobs/:id/applications', authenticateToken, requireRole('company'), (req, res) => {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    const company = database
      .prepare('SELECT id FROM companies WHERE user_id = ?')
      .get(req.user.id);

    if (!company) {
      return res.status(404).json({ error: 'Company profile not found' });
    }

    const job = database
      .prepare('SELECT id, company_id, title FROM jobs WHERE id = ?')
      .get(jobId);

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.company_id !== company.id) {
      return res.status(403).json({ error: 'Access denied for this job posting' });
    }

    const applications = database
      .prepare(
        `SELECT a.id, a.job_id, a.student_id, a.status, a.applied_at,
                u.name AS student_name, u.email AS student_email,
                s.branch, s.cgpa, s.backlogs, s.phone,
                o.id AS offer_id, o.filename AS offer_filename
         FROM applications a
         JOIN students s ON a.student_id = s.id
         JOIN users u ON s.user_id = u.id
         LEFT JOIN offers o ON o.application_id = a.id
         WHERE a.job_id = ?
         ORDER BY a.id DESC`
      )
      .all(jobId);

    return res.json({ job, applications });
  });

  app.patch('/api/applications/:id/status', authenticateToken, requireRole('company'), (req, res) => {
    const applicationId = Number(req.params.id);
    if (!Number.isInteger(applicationId) || applicationId <= 0) {
      return res.status(400).json({ error: 'Invalid application ID' });
    }

    const { status } = req.body || {};
    if (!['Shortlisted', 'Selected', 'Rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be Shortlisted, Selected, or Rejected' });
    }

    const company = database
      .prepare('SELECT id FROM companies WHERE user_id = ?')
      .get(req.user.id);

    if (!company) {
      return res.status(404).json({ error: 'Company profile not found' });
    }

    const existing = database
      .prepare(
        `SELECT a.id, j.company_id
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         WHERE a.id = ?`
      )
      .get(applicationId);

    if (!existing) {
      return res.status(404).json({ error: 'Application not found' });
    }

    if (existing.company_id !== company.id) {
      return res.status(403).json({ error: 'Access denied for this application' });
    }

    database
      .prepare('UPDATE applications SET status = ? WHERE id = ?')
      .run(status, applicationId);

    const application = database
      .prepare(
        `SELECT a.id, a.job_id, a.student_id, a.status, a.applied_at,
                u.name AS student_name, s.branch, s.cgpa
         FROM applications a
         JOIN students s ON a.student_id = s.id
         JOIN users u ON s.user_id = u.id
         WHERE a.id = ?`
      )
      .get(applicationId);

    return res.json({
      message: `Applicant status updated to ${status}`,
      application
    });
  });

  app.post('/api/applications/:id/offer', authenticateToken, requireRole('company'), (req, res) => {
    const applicationId = Number(req.params.id);
    if (!Number.isInteger(applicationId) || applicationId <= 0) {
      return res.status(400).json({ error: 'Invalid application ID' });
    }

    const company = database
      .prepare('SELECT id, company_name FROM companies WHERE user_id = ?')
      .get(req.user.id);

    if (!company) {
      return res.status(404).json({ error: 'Company profile not found' });
    }

    const application = database
      .prepare(
        `SELECT a.id, a.student_id, a.status, j.company_id, j.title AS job_title,
                c.company_name, u.name AS student_name, s.branch
         FROM applications a
         JOIN jobs j ON a.job_id = j.id
         JOIN companies c ON j.company_id = c.id
         JOIN students s ON a.student_id = s.id
         JOIN users u ON s.user_id = u.id
         WHERE a.id = ?`
      )
      .get(applicationId);

    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    if (application.company_id !== company.id) {
      return res.status(403).json({ error: 'Access denied for this application' });
    }

    if (application.status !== 'Selected') {
      return res.status(400).json({ error: 'Offer letters can only be issued to selected students' });
    }

    const existingOffer = database
      .prepare('SELECT id FROM offers WHERE application_id = ?')
      .get(applicationId);

    if (existingOffer) {
      return res.status(409).json({ error: 'An offer letter has already been issued for this application' });
    }

    const safeSlug = application.student_name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const filename = `offer_${safeSlug || 'student'}_app_${applicationId}.txt`;
    const filePath = path.join(uploadsDir, filename);

    const content = [
      'TALENT HUB - OFFICIAL OFFER LETTER',
      '==================================',
      `Candidate: ${application.student_name}`,
      `Branch: ${application.branch}`,
      `Company: ${application.company_name}`,
      `Role: ${application.job_title}`,
      `Issued Date: ${new Date().toISOString().slice(0, 10)}`,
      '',
      `Dear ${application.student_name},`,
      `Congratulations on your selection for the ${application.job_title} role at ${application.company_name}.`,
      'Please review and retain this offer letter from the Talent Hub portal.',
      '',
      'Regards,',
      `${application.company_name} Hiring Team`
    ].join('\n');

    fs.writeFileSync(filePath, content, 'utf8');

    const result = database
      .prepare(
        'INSERT INTO offers (application_id, student_id, company_name, job_title, filename) VALUES (?, ?, ?, ?, ?)'
      )
      .run(
        applicationId,
        application.student_id,
        application.company_name,
        application.job_title,
        filename
      );

    const offer = database
      .prepare(
        'SELECT id, application_id, student_id, company_name, job_title, filename, issued_at FROM offers WHERE id = ?'
      )
      .get(result.lastInsertRowid);

    return res.status(201).json({
      message: 'Offer letter issued successfully',
      offer
    });
  });

  app.get('/api/students', authenticateToken, requireRole('company', 'placement_cell'), (req, res) => {
    const branchQuery = typeof req.query.branch === 'string' ? req.query.branch.trim() : '';

    let students;
    if (branchQuery && branchQuery.toUpperCase() !== 'ALL') {
      students = database
        .prepare(
          `SELECT s.id, s.user_id, u.name, u.email, s.branch, s.cgpa, s.backlogs, s.phone
           FROM students s
           JOIN users u ON s.user_id = u.id
           WHERE LOWER(s.branch) LIKE LOWER(?)
           ORDER BY s.cgpa DESC, u.name ASC`
        )
        .all(`%${branchQuery}%`);
    } else {
      students = database
        .prepare(
          `SELECT s.id, s.user_id, u.name, u.email, s.branch, s.cgpa, s.backlogs, s.phone
           FROM students s
           JOIN users u ON s.user_id = u.id
           ORDER BY s.cgpa DESC, u.name ASC`
        )
        .all();
    }

    return res.json({ students });
  });

  app.get('/api/companies', authenticateToken, requireRole('placement_cell'), (req, res) => {
    autoCloseExpiredJobs(database);
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';

    let rawCompanies;
    if (statusFilter && ['active', 'pending', 'rejected', 'deactivated'].includes(statusFilter)) {
      rawCompanies = database
        .prepare(
          `SELECT c.id, c.user_id, c.company_name, u.name AS contact_person, u.email,
                  c.website, c.phone, u.status, c.created_at
           FROM companies c
           JOIN users u ON c.user_id = u.id
           WHERE u.status = ?
           ORDER BY c.id DESC`
        )
        .all(statusFilter);
    } else {
      rawCompanies = database
        .prepare(
          `SELECT c.id, c.user_id, c.company_name, u.name AS contact_person, u.email,
                  c.website, c.phone, u.status, c.created_at
           FROM companies c
           JOIN users u ON c.user_id = u.id
           ORDER BY c.id DESC`
        )
        .all();
    }

    const companies = rawCompanies.map((comp) => ({
      ...comp,
      ...getCompanyDeletionCheck(database, comp.id)
    }));

    return res.json({ companies });
  });

  app.patch('/api/companies/:id/status', authenticateToken, requireRole('placement_cell'), (req, res) => {
    const companyId = Number(req.params.id);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      return res.status(400).json({ error: 'Invalid company ID' });
    }

    const { status } = req.body || {};
    if (!['active', 'rejected', 'deactivated'].includes(status)) {
      return res.status(400).json({ error: 'Status must be active, rejected, or deactivated' });
    }

    const company = database
      .prepare('SELECT id, user_id, company_name FROM companies WHERE id = ?')
      .get(companyId);

    if (!company) {
      return res.status(404).json({ error: 'Company not found' });
    }

    database
      .prepare('UPDATE users SET status = ? WHERE id = ?')
      .run(status, company.user_id);

    const updated = database
      .prepare(
        `SELECT c.id, c.user_id, c.company_name, u.name AS contact_person, u.email,
                c.website, c.phone, u.status, c.created_at
         FROM companies c
         JOIN users u ON c.user_id = u.id
         WHERE c.id = ?`
      )
      .get(companyId);

    const actionVerb =
      status === 'active' ? 'approved' : status === 'rejected' ? 'rejected' : 'deactivated';

    return res.json({
      message: `${company.company_name} has been ${actionVerb}.`,
      company: updated
    });
  });

  app.delete('/api/companies/:id', authenticateToken, requireRole('placement_cell'), (req, res) => {
    const companyId = Number(req.params.id);
    if (!Number.isInteger(companyId) || companyId <= 0) {
      return res.status(400).json({ error: 'Invalid company ID' });
    }

    autoCloseExpiredJobs(database);

    const company = database
      .prepare('SELECT id, user_id, company_name FROM companies WHERE id = ?')
      .get(companyId);

    if (!company) {
      return res.status(404).json({ error: 'Company not found' });
    }

    const deletionCheck = getCompanyDeletionCheck(database, companyId);
    if (!deletionCheck.can_delete) {
      return res.status(400).json({
        error: deletionCheck.delete_blocked_reason
      });
    }

    const rawReason = req.body && typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    const reason = rawReason || 'Closed out by placement cell';
    const deletedBy = `${req.user.name} (${req.user.email})`;

    const deleteTx = database.transaction(() => {
      database
        .prepare(
          `UPDATE offers
           SET application_id = NULL
           WHERE application_id IN (
             SELECT a.id
             FROM applications a
             JOIN jobs j ON a.job_id = j.id
             WHERE j.company_id = ?
           )`
        )
        .run(companyId);

      database
        .prepare(
          `DELETE FROM applications
           WHERE job_id IN (SELECT id FROM jobs WHERE company_id = ?)`
        )
        .run(companyId);

      database.prepare('DELETE FROM jobs WHERE company_id = ?').run(companyId);
      database.prepare('DELETE FROM companies WHERE id = ?').run(companyId);
      database.prepare('DELETE FROM users WHERE id = ?').run(company.user_id);

      const logRes = database
        .prepare('INSERT INTO deletion_log (company_name, deleted_by, reason) VALUES (?, ?, ?)')
        .run(company.company_name, deletedBy, reason);

      return database
        .prepare('SELECT id, company_name, deleted_by, deleted_at, reason FROM deletion_log WHERE id = ?')
        .get(logRes.lastInsertRowid);
    });

    const log = deleteTx();

    return res.json({
      message: `${company.company_name} has been deleted.`,
      log
    });
  });

  app.get('/api/deletion-log', authenticateToken, requireRole('placement_cell'), (req, res) => {
    const logs = database
      .prepare('SELECT id, company_name, deleted_by, deleted_at, reason FROM deletion_log ORDER BY id DESC')
      .all();

    return res.json({ logs });
  });

  app.get('/api/placement/summary', authenticateToken, requireRole('placement_cell'), (req, res) => {
    autoCloseExpiredJobs(database);

    const students = database.prepare('SELECT COUNT(*) AS count FROM students').get().count;
    const approved_companies = database
      .prepare("SELECT COUNT(*) AS count FROM companies c JOIN users u ON c.user_id = u.id WHERE u.status = 'active'")
      .get().count;
    const pending_companies = database
      .prepare("SELECT COUNT(*) AS count FROM companies c JOIN users u ON c.user_id = u.id WHERE u.status = 'pending'")
      .get().count;
    const jobs = database.prepare('SELECT COUNT(*) AS count FROM jobs').get().count;
    const applications = database.prepare('SELECT COUNT(*) AS count FROM applications').get().count;
    const selected_students = database
      .prepare("SELECT COUNT(DISTINCT student_id) AS count FROM applications WHERE status = 'Selected'")
      .get().count;

    return res.json({
      counts: {
        students,
        approved_companies,
        pending_companies,
        jobs,
        applications,
        selected_students
      }
    });
  });

  app.get('/api/offers', authenticateToken, requireRole('student', 'placement_cell'), (req, res) => {
    if (req.user.role === 'student') {
      const student = database
        .prepare('SELECT id FROM students WHERE user_id = ?')
        .get(req.user.id);

      if (!student) {
        return res.status(404).json({ error: 'Student profile not found' });
      }

      const offers = database
        .prepare(
          `SELECT o.id, o.application_id, o.filename, o.issued_at,
                  o.job_title, o.company_name AS company
           FROM offers o
           WHERE o.student_id = ?
           ORDER BY o.id DESC`
        )
        .all(student.id);

      return res.json({ offers });
    }

    const offers = database
      .prepare(
        `SELECT o.id, o.application_id, o.filename, o.issued_at,
                o.job_title, o.company_name AS company,
                u.name AS student_name, s.branch
         FROM offers o
         JOIN students s ON o.student_id = s.id
         JOIN users u ON s.user_id = u.id
         ORDER BY o.id DESC`
      )
      .all();

    return res.json({ offers });
  });

  app.get('/api/offers/:id/download', authenticateToken, requireRole('student', 'placement_cell'), (req, res) => {
    const offerId = Number(req.params.id);
    if (!Number.isInteger(offerId) || offerId <= 0) {
      return res.status(400).json({ error: 'Invalid offer ID' });
    }

    const offer = database
      .prepare(
        `SELECT o.id, o.filename, s.user_id
         FROM offers o
         JOIN students s ON o.student_id = s.id
         WHERE o.id = ?`
      )
      .get(offerId);

    if (!offer) {
      return res.status(404).json({ error: 'Offer letter not found' });
    }

    if (req.user.role === 'student' && offer.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied for this offer letter' });
    }

    const safeFilename = path.basename(offer.filename);
    const filePath = path.join(uploadsDir, safeFilename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Offer letter file is missing' });
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    return res.sendFile(path.resolve(filePath));
  });

  return app;
}

module.exports = { createApp, evaluateEligibility };
