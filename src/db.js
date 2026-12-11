const path = require('path');
const Database = require('better-sqlite3');

const DEFAULT_DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'talenthub.db');

function initDb(dbPath = DEFAULT_DB_PATH) {
  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');

  const existingUsersTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (existingUsersTable) {
    const columns = db.prepare('PRAGMA table_info(users)').all();
    const hasStatus = columns.some((col) => col.name === 'status');
    if (!hasStatus) {
      db.exec(`
        DROP TABLE IF EXISTS offers;
        DROP TABLE IF EXISTS applications;
        DROP TABLE IF EXISTS jobs;
        DROP TABLE IF EXISTS companies;
        DROP TABLE IF EXISTS students;
        DROP TABLE IF EXISTS users;
      `);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'company', 'placement_cell')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'rejected', 'deactivated')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      branch TEXT NOT NULL,
      cgpa REAL NOT NULL,
      backlogs INTEGER NOT NULL DEFAULT 0,
      phone TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      company_name TEXT NOT NULL,
      website TEXT NOT NULL,
      phone TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      min_cgpa REAL NOT NULL,
      allowed_branch TEXT NOT NULL,
      max_backlogs INTEGER NOT NULL DEFAULT 0,
      last_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated', 'closed')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Applied' CHECK (status IN ('Applied', 'Shortlisted', 'Selected', 'Rejected')),
      applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (job_id, student_id),
      FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER UNIQUE,
      student_id INTEGER NOT NULL,
      company_name TEXT NOT NULL,
      job_title TEXT NOT NULL,
      filename TEXT NOT NULL,
      issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS deletion_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT NOT NULL,
      deleted_by TEXT NOT NULL,
      deleted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      reason TEXT NOT NULL DEFAULT ''
    );
  `);

  const offersCols = db.prepare('PRAGMA table_info(offers)').all();
  if (!offersCols.some((col) => col.name === 'company_name')) {
    db.pragma('foreign_keys = OFF');
    const migrateTx = db.transaction(() => {
      db.exec(`
        ALTER TABLE offers RENAME TO offers_old;
        CREATE TABLE offers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          application_id INTEGER UNIQUE,
          student_id INTEGER NOT NULL,
          company_name TEXT NOT NULL,
          job_title TEXT NOT NULL,
          filename TEXT NOT NULL,
          issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL,
          FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
        );
        INSERT INTO offers (id, application_id, student_id, company_name, job_title, filename, issued_at)
        SELECT o.id, o.application_id, a.student_id, c.company_name, j.title, o.filename, o.issued_at
        FROM offers_old o
        JOIN applications a ON o.application_id = a.id
        JOIN jobs j ON a.job_id = j.id
        JOIN companies c ON j.company_id = c.id;
        DROP TABLE offers_old;
      `);
    });
    migrateTx();
    db.pragma('foreign_keys = ON');
  }

  const jobsTableSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'jobs'")
    .get();
  if (jobsTableSql && jobsTableSql.sql && !jobsTableSql.sql.includes("'closed'")) {
    db.pragma('foreign_keys = OFF');
    const migrateJobsTx = db.transaction(() => {
      db.exec(`
        ALTER TABLE jobs RENAME TO jobs_old;
        CREATE TABLE jobs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          min_cgpa REAL NOT NULL,
          allowed_branch TEXT NOT NULL,
          max_backlogs INTEGER NOT NULL DEFAULT 0,
          last_date TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated', 'closed')),
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
        );
        INSERT INTO jobs (id, company_id, title, description, min_cgpa, allowed_branch, max_backlogs, last_date, status, created_at)
        SELECT id, company_id, title, description, min_cgpa, allowed_branch, max_backlogs, last_date, status, created_at
        FROM jobs_old;
        DROP TABLE jobs_old;
      `);
    });
    migrateJobsTx();
    db.pragma('foreign_keys = ON');
  }

  return db;
}

module.exports = {
  initDb,
  DEFAULT_DB_PATH
};
