# Talent Hub

Talent Hub is a campus placement portal built with Node.js, Express, SQLite, and vanilla HTML, CSS, and JavaScript.

## Prerequisites

- Node.js 18 or higher
- npm

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Initialize the placement cell account (only creates it if it does not already exist; never removes existing records):

   ```bash
   npm run seed
   ```

   You can configure the initial account with the `PLACEMENT_EMAIL` and `PLACEMENT_PASSWORD` environment variables (defaults: `placement@talenthub.test` / `Placement@123`).

3. Start the server:

   ```bash
   npm start
   ```

4. Open `http://localhost:3000` in your browser. Students can create accounts on `/register.html`, and companies can submit registrations on `/company-register.html`.

## Roles

- **student**: Register via `/register.html`, view profile, check job eligibility, apply to eligible jobs, track application status, and download offer letters.
- **company**: Register via `/company-register.html` (requires placement cell approval), post jobs, view and update applicant statuses, issue offer letters to selected candidates, and search students by branch.
- **placement_cell**: Initialized by `npm run seed`. Review and approve/reject pending companies, monitor placement counts, search students, view all applications and offers, deactivate companies or jobs, delete eligible closed-out companies, and review deletion history.

## Initial Account

| Role | Email | Password | Env Variables |
| :--- | :--- | :--- | :--- |
| Placement Cell | `placement@talenthub.test` | `Placement@123` | `PLACEMENT_EMAIL`, `PLACEMENT_PASSWORD` |

## API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new student account and profile |
| `POST` | `/api/auth/register-company` | Public | Register a new company account (starts as pending) |
| `POST` | `/api/auth/login` | Public | Sign in with email and password to obtain a JWT token |
| `GET` | `/api/auth/me` | Authenticated | Return the current user's account details |
| `GET` | `/api/jobs` | Authenticated | List jobs scoped to the user's role (auto-closes jobs past their last date) |
| `POST` | `/api/jobs` | Company | Create a new job posting |
| `PATCH` | `/api/jobs/:id/status` | Placement Cell | Activate or deactivate a job posting |
| `GET` | `/api/students/profile` | Student | Retrieve the logged-in student's profile |
| `GET` | `/api/jobs/:id/eligibility` | Student | Check eligibility rules and outcome for a job |
| `POST` | `/api/jobs/:id/apply` | Student | Apply to an eligible open job once |
| `GET` | `/api/applications` | Authenticated | List applications for the student, company, or placement cell |
| `GET` | `/api/jobs/:id/applications` | Company | List applicants for a company's job posting |
| `PATCH` | `/api/applications/:id/status` | Company | Update applicant status to Shortlisted, Selected, or Rejected |
| `POST` | `/api/applications/:id/offer` | Company | Generate and issue an offer letter for a Selected student |
| `GET` | `/api/students?branch=` | Company, Placement Cell | Search student profiles by branch |
| `GET` | `/api/companies` | Placement Cell | List registered companies and deletion readiness |
| `PATCH` | `/api/companies/:id/status` | Placement Cell | Approve, reject, or deactivate a company |
| `DELETE` | `/api/companies/:id` | Placement Cell | Delete a company, its jobs, and its applications while preserving student offers |
| `GET` | `/api/deletion-log` | Placement Cell | View company deletion history |
| `GET` | `/api/placement/summary` | Placement Cell | Retrieve placement dashboard summary counts |
| `GET` | `/api/offers` | Student, Placement Cell | List offer letters |
| `GET` | `/api/offers/:id/download` | Student, Placement Cell | Download an offer letter text file |
