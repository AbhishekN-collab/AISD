(() => {
  const TOKEN_KEY = 'talenthub_token';
  const USER_KEY = 'talenthub_user';

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  function getStoredUser() {
    try {
      const raw = sessionStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setSession(token, user) {
    sessionStorage.setItem(TOKEN_KEY, token);
    if (user) {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    }
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showAlert(message, type = 'error') {
    const alertBox = document.getElementById('alert-box');
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.className = `alert ${type === 'success' ? 'alert-success' : 'alert-error'}`;
  }

  function clearAlert() {
    const alertBox = document.getElementById('alert-box');
    if (!alertBox) return;
    alertBox.textContent = '';
    alertBox.className = 'alert hidden';
  }

  async function apiRequest(url, options = {}) {
    const token = getToken();
    const headers = {
      ...(options.headers || {})
    };

    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...options,
      headers
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    if (!response.ok) {
      const errorMessage = (data && data.error) || `Request failed (${response.status})`;
      const error = new Error(errorMessage);
      error.status = response.status;
      throw error;
    }

    return data;
  }

  function initLoginPage() {
    if (getToken()) {
      window.location.href = '/dashboard.html';
      return;
    }

    const form = document.getElementById('login-form');
    if (!form) return;

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert();

      const email = form.email.value.trim();
      const password = form.password.value;

      if (!email || !password) {
        showAlert('Please enter both your email and password.');
        return;
      }

      try {
        const result = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password })
        });
        setSession(result.token, result.user);
        window.location.href = '/dashboard.html';
      } catch (err) {
        showAlert(err.message);
      }
    });
  }

  function initRegisterPage() {
    if (getToken()) {
      window.location.href = '/dashboard.html';
      return;
    }

    const form = document.getElementById('register-form');
    if (!form) return;

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert();

      const payload = {
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        password: form.password.value,
        branch: form.branch.value.trim(),
        cgpa: form.cgpa.value,
        backlogs: form.backlogs.value,
        phone: form.phone.value.trim()
      };

      if (!payload.name || !payload.email || !payload.branch || !payload.phone) {
        showAlert('Please complete all required fields.');
        return;
      }
      if (payload.password.length < 8) {
        showAlert('Password must be at least 8 characters long.');
        return;
      }

      try {
        const result = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        showAlert(result.message || 'Registration successful! Redirecting to sign in...', 'success');
        form.reset();
        setTimeout(() => {
          window.location.href = '/index.html';
        }, 1200);
      } catch (err) {
        showAlert(err.message);
      }
    });
  }

  function initCompanyRegisterPage() {
    if (getToken()) {
      window.location.href = '/dashboard.html';
      return;
    }

    const form = document.getElementById('company-register-form');
    if (!form) return;

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert();

      const payload = {
        company_name: form.company_name.value.trim(),
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        password: form.password.value,
        website: form.website.value.trim(),
        phone: form.phone.value.trim()
      };

      if (!payload.company_name || !payload.name || !payload.email || !payload.website || !payload.phone) {
        showAlert('Please complete all required fields.');
        return;
      }
      if (payload.password.length < 8) {
        showAlert('Password must be at least 8 characters long.');
        return;
      }

      try {
        const result = await apiRequest('/api/auth/register-company', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        showAlert(
          result.message || 'Company registration submitted. Pending placement cell approval.',
          'success'
        );
        form.reset();
      } catch (err) {
        showAlert(err.message);
      }
    });
  }

  function formatDate(dateString) {
    if (!dateString) return '-';
    return String(dateString).slice(0, 10);
  }

  function renderStatusBadge(status) {
    const normalized = String(status || '').toLowerCase();
    return `<span class="status-badge status-${escapeHtml(normalized)}">${escapeHtml(status)}</span>`;
  }

  function renderRoleNavigation(role) {
    const nav = document.getElementById('role-nav');
    if (!nav) return;

    const linksByRole = {
      student: [
        { href: '#student-profile-card', label: 'Profile' },
        { href: '#student-jobs-card', label: 'Jobs' },
        { href: '#student-applications-card', label: 'My Applications' },
        { href: '#student-offers-card', label: 'Offer Letters' }
      ],
      company: [
        { href: '#company-post-job-card', label: 'Post Job' },
        { href: '#company-jobs-card', label: 'My Jobs' },
        { href: '#company-applicants-card', label: 'Applicants' },
        { href: '#company-student-search-card', label: 'Students' }
      ],
      placement_cell: [
        { href: '#placement-summary-card', label: 'Overview' },
        { href: '#placement-companies-card', label: 'Companies' },
        { href: '#placement-students-card', label: 'Students' },
        { href: '#placement-jobs-card', label: 'Jobs' },
        { href: '#placement-applications-card', label: 'Applications' },
        { href: '#placement-offers-card', label: 'Offers' },
        { href: '#placement-deletion-log-card', label: 'Deletion History' }
      ]
    };

    const items = linksByRole[role] || [];
    nav.innerHTML = items
      .map((item) => `<a href="${item.href}" class="nav-link">${escapeHtml(item.label)}</a>`)
      .join('');
  }

  function renderProfile(profile) {
    const container = document.getElementById('profile-details');
    if (!container) return;

    container.innerHTML = `
      <div class="profile-item">
        <span class="profile-label">Name</span>
        <span class="profile-value">${escapeHtml(profile.name)}</span>
      </div>
      <div class="profile-item">
        <span class="profile-label">Branch</span>
        <span class="profile-value">${escapeHtml(profile.branch)}</span>
      </div>
      <div class="profile-item">
        <span class="profile-label">CGPA</span>
        <span class="profile-value">${escapeHtml(profile.cgpa)}</span>
      </div>
      <div class="profile-item">
        <span class="profile-label">Active Backlogs</span>
        <span class="profile-value">${escapeHtml(profile.backlogs)}</span>
      </div>
      <div class="profile-item">
        <span class="profile-label">Phone</span>
        <span class="profile-value">${escapeHtml(profile.phone)}</span>
      </div>
      <div class="profile-item">
        <span class="profile-label">Email</span>
        <span class="profile-value">${escapeHtml(profile.email)}</span>
      </div>
    `;
  }

  function renderEligibility(result) {
    const box = document.getElementById('eligibility-result');
    if (!box) return;

    box.className = `eligibility-box ${result.eligible ? 'eligible' : 'ineligible'}`;
    const checks = Array.isArray(result.checks) ? result.checks : [];
    const headingText = result.eligible ? 'Eligible' : 'Not eligible';

    box.innerHTML = `
      <ul class="eligibility-rules">
        ${checks
          .map(
            (check) => `
              <li class="eligibility-rule">
                <span class="rule-icon ${check.passed ? 'pass' : 'fail'}">${check.passed ? '&#10004;' : '&#10008;'}</span>
                <span>${escapeHtml(check.message)}</span>
              </li>
            `
          )
          .join('')}
      </ul>
      <h3 class="eligibility-heading">${escapeHtml(headingText)}</h3>
    `;
  }

  function renderStudentJobs(jobs) {
    const jobsList = document.getElementById('student-jobs-list');
    const jobsCount = document.getElementById('student-jobs-count');
    const select = document.getElementById('eligibility-job-select');

    if (jobsCount) {
      jobsCount.textContent = `${jobs.length} ${jobs.length === 1 ? 'Job' : 'Jobs'}`;
    }

    if (select) {
      const previous = select.value;
      select.innerHTML =
        '<option value="">Select a job...</option>' +
        jobs
          .map((job) => `<option value="${job.id}">${escapeHtml(job.title)} - ${escapeHtml(job.company)}</option>`)
          .join('');
      if (previous) select.value = previous;
    }

    if (!jobsList) return;
    if (!jobs.length) {
      jobsList.innerHTML = '<p class="muted">No active job openings at the moment.</p>';
      return;
    }

    jobsList.innerHTML = jobs
      .map((job) => {
        const isClosed = job.status === 'closed';
        let applyControl;
        if (job.applied) {
          applyControl = `<button type="button" class="btn btn-outline btn-sm" disabled>Applied (${escapeHtml(job.application_status)})</button>`;
        } else if (isClosed) {
          applyControl = `<button type="button" class="btn btn-outline btn-sm" disabled>Closed</button>`;
        } else if (job.eligible) {
          applyControl = `<button type="button" class="btn btn-primary btn-sm apply-job-btn" data-job-id="${job.id}">Apply</button>`;
        } else {
          applyControl = `<button type="button" class="btn btn-outline btn-sm" disabled title="${escapeHtml(job.ineligible_reason)}">Not Eligible</button>`;
        }

        return `
          <div class="job-card">
            <div class="card-top">
              <div>
                <div class="job-title">${escapeHtml(job.title)}</div>
                <div class="job-company">${escapeHtml(job.company)}</div>
              </div>
              ${isClosed ? renderStatusBadge('Closed') : ''}
            </div>
            <p class="job-desc">${escapeHtml(job.description)}</p>
            <div class="job-specs">
              <span class="spec-chip">Min CGPA: ${escapeHtml(job.min_cgpa)}</span>
              <span class="spec-chip">Branch: ${escapeHtml(job.allowed_branch)}</span>
              <span class="spec-chip">Max Backlogs: ${escapeHtml(job.max_backlogs)}</span>
              <span class="spec-chip">Last Date: ${escapeHtml(job.last_date)}</span>
            </div>
            ${isClosed && !job.applied ? '<div class="apply-reason">Application deadline has passed</div>' : ''}
            ${!isClosed && !job.applied && !job.eligible && job.ineligible_reason ? `<div class="apply-reason">${escapeHtml(job.ineligible_reason)}</div>` : ''}
            <div class="job-actions">
              ${applyControl}
              <button type="button" class="btn btn-outline btn-sm check-job-btn" data-job-id="${job.id}">Check Eligibility</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderStudentApplications(applications) {
    const tbody = document.getElementById('student-applications-body');
    const count = document.getElementById('student-applications-count');
    if (count) {
      count.textContent = `${applications.length} ${applications.length === 1 ? 'Application' : 'Applications'}`;
    }
    if (!tbody) return;

    if (!applications.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="muted">You have not applied to any jobs yet.</td></tr>';
      return;
    }

    tbody.innerHTML = applications
      .map(
        (app) => `
          <tr>
            <td>${escapeHtml(app.job_title)}</td>
            <td>${escapeHtml(app.company)}</td>
            <td>${renderStatusBadge(app.status)}</td>
            <td>${escapeHtml(formatDate(app.applied_at))}</td>
          </tr>
        `
      )
      .join('');
  }

  function renderOffers(offers) {
    const container = document.getElementById('offers-list');
    const count = document.getElementById('offers-count');
    if (count) {
      count.textContent = `${offers.length} ${offers.length === 1 ? 'Offer' : 'Offers'}`;
    }
    if (!container) return;

    if (!offers.length) {
      container.innerHTML = '<p class="muted">No offer letters issued yet.</p>';
      return;
    }

    container.innerHTML = offers
      .map(
        (offer) => `
          <div class="offer-item">
            <div class="offer-meta">
              <h3>${escapeHtml(offer.job_title)}</h3>
              <p>${escapeHtml(offer.company)} &bull; ${escapeHtml(offer.filename)}</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm download-offer-btn" data-offer-id="${offer.id}" data-filename="${escapeHtml(offer.filename)}">
              Download
            </button>
          </div>
        `
      )
      .join('');
  }

  function renderStudentsTable(students, tbodyId, includeEmail = false) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;

    const colSpan = includeEmail ? 6 : 5;
    if (!students.length) {
      tbody.innerHTML = `<tr><td colspan="${colSpan}" class="muted">No matching students found.</td></tr>`;
      return;
    }

    tbody.innerHTML = students
      .map((student) =>
        includeEmail
          ? `
            <tr>
              <td>${escapeHtml(student.name)}</td>
              <td>${escapeHtml(student.email)}</td>
              <td>${escapeHtml(student.branch)}</td>
              <td>${escapeHtml(student.cgpa)}</td>
              <td>${escapeHtml(student.backlogs)}</td>
              <td>${escapeHtml(student.phone)}</td>
            </tr>
          `
          : `
            <tr>
              <td>${escapeHtml(student.name)}</td>
              <td>${escapeHtml(student.branch)}</td>
              <td>${escapeHtml(student.cgpa)}</td>
              <td>${escapeHtml(student.backlogs)}</td>
              <td>${escapeHtml(student.phone)}</td>
            </tr>
          `
      )
      .join('');
  }

  function renderCompanyJobs(jobs) {
    const list = document.getElementById('company-jobs-list');
    const count = document.getElementById('company-jobs-count');
    if (count) {
      count.textContent = `${jobs.length} ${jobs.length === 1 ? 'Job' : 'Jobs'}`;
    }
    if (!list) return;

    if (!jobs.length) {
      list.innerHTML = '<p class="muted">You have not posted any jobs yet.</p>';
      return;
    }

    list.innerHTML = jobs
      .map(
        (job) => `
          <div class="job-card">
            <div class="card-top">
              <div>
                <div class="job-title">${escapeHtml(job.title)}</div>
                <div class="job-company">${escapeHtml(job.company)}</div>
              </div>
              ${renderStatusBadge(job.status)}
            </div>
            <p class="job-desc">${escapeHtml(job.description)}</p>
            <div class="job-specs">
              <span class="spec-chip">Min CGPA: ${escapeHtml(job.min_cgpa)}</span>
              <span class="spec-chip">Branch: ${escapeHtml(job.allowed_branch)}</span>
              <span class="spec-chip">Max Backlogs: ${escapeHtml(job.max_backlogs)}</span>
              <span class="spec-chip">Last Date: ${escapeHtml(job.last_date)}</span>
              <span class="spec-chip">Applicants: ${escapeHtml(job.applicant_count ?? 0)}</span>
            </div>
            <div class="job-actions">
              <button type="button" class="btn btn-primary btn-sm view-applicants-btn" data-job-id="${job.id}">
                View Applicants
              </button>
            </div>
          </div>
        `
      )
      .join('');
  }

  function renderCompanyApplicants(job, applications) {
    const heading = document.getElementById('applicants-heading');
    const count = document.getElementById('applicants-count');
    const tbody = document.getElementById('company-applicants-body');

    if (heading && job) {
      heading.textContent = `Applicants - ${job.title}`;
    }
    if (count) {
      count.textContent = `${applications.length} ${applications.length === 1 ? 'Applicant' : 'Applicants'}`;
    }
    if (!tbody) return;

    if (!applications.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted">No students have applied to this job yet.</td></tr>';
      return;
    }

    tbody.innerHTML = applications
      .map((app) => {
        const issueOfferHtml =
          app.status === 'Selected'
            ? app.offer_id
              ? `<span class="pill">Offer Issued</span>`
              : `<button type="button" class="btn btn-primary btn-sm issue-offer-btn" data-app-id="${app.id}">Issue Offer</button>`
            : '';

        return `
          <tr>
            <td>${escapeHtml(app.student_name)}</td>
            <td>${escapeHtml(app.branch)}</td>
            <td>${escapeHtml(app.cgpa)}</td>
            <td>${renderStatusBadge(app.status)}</td>
            <td>
              <div class="action-group">
                <button type="button" class="btn btn-outline btn-sm app-status-btn" data-app-id="${app.id}" data-status="Shortlisted">Shortlist</button>
                <button type="button" class="btn btn-success btn-sm app-status-btn" data-app-id="${app.id}" data-status="Selected">Select</button>
                <button type="button" class="btn btn-danger btn-sm app-status-btn" data-app-id="${app.id}" data-status="Rejected">Reject</button>
                ${issueOfferHtml}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPlacementSummary(counts) {
    const map = {
      'stat-students': counts.students,
      'stat-approved-companies': counts.approved_companies,
      'stat-pending-companies': counts.pending_companies,
      'stat-jobs': counts.jobs,
      'stat-applications': counts.applications,
      'stat-selected-students': counts.selected_students
    };

    Object.entries(map).forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(value ?? 0);
    });
  }

  function renderPlacementCompanies(companies) {
    const tbody = document.getElementById('placement-companies-body');
    const count = document.getElementById('placement-companies-count');
    if (count) {
      count.textContent = `${companies.length} ${companies.length === 1 ? 'Company' : 'Companies'}`;
    }
    if (!tbody) return;

    if (!companies.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">No companies registered yet.</td></tr>';
      return;
    }

    const sorted = [...companies].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return b.id - a.id;
    });

    tbody.innerHTML = sorted
      .map((company) => {
        let actions = '';
        if (company.status === 'pending') {
          actions = `
            <button type="button" class="btn btn-success btn-sm company-status-btn" data-company-id="${company.id}" data-status="active">Approve</button>
            <button type="button" class="btn btn-danger btn-sm company-status-btn" data-company-id="${company.id}" data-status="rejected">Reject</button>
          `;
        } else if (company.status === 'active') {
          actions = `<button type="button" class="btn btn-danger btn-sm company-status-btn" data-company-id="${company.id}" data-status="deactivated">Deactivate</button>`;
        } else {
          actions = `<button type="button" class="btn btn-outline btn-sm company-status-btn" data-company-id="${company.id}" data-status="active">Activate</button>`;
        }

        const deleteBtn = company.can_delete
          ? `<button type="button" class="btn btn-danger btn-sm delete-company-btn" data-company-id="${company.id}" data-company-name="${escapeHtml(company.company_name)}">Delete</button>`
          : `<button type="button" class="btn btn-outline btn-sm" disabled title="${escapeHtml(company.delete_blocked_reason)}">Delete (${escapeHtml(company.delete_blocked_reason)})</button>`;

        return `
          <tr>
            <td>${escapeHtml(company.company_name)}</td>
            <td>${escapeHtml(company.contact_person)}</td>
            <td>${escapeHtml(company.email)}</td>
            <td>${escapeHtml(company.website)}</td>
            <td>${renderStatusBadge(company.status)}</td>
            <td><div class="action-group">${actions}${deleteBtn}</div></td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPlacementJobs(jobs) {
    const tbody = document.getElementById('placement-jobs-body');
    const count = document.getElementById('placement-jobs-count');
    if (count) {
      count.textContent = `${jobs.length} ${jobs.length === 1 ? 'Job' : 'Jobs'}`;
    }
    if (!tbody) return;

    if (!jobs.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="muted">No jobs posted yet.</td></tr>';
      return;
    }

    tbody.innerHTML = jobs
      .map((job) => {
        let actionHtml = '<span class="muted">Closed</span>';
        if (job.status !== 'closed') {
          const nextStatus = job.status === 'active' ? 'deactivated' : 'active';
          const btnClass = job.status === 'active' ? 'btn-danger' : 'btn-outline';
          const btnLabel = job.status === 'active' ? 'Deactivate' : 'Activate';
          actionHtml = `
            <button type="button" class="btn ${btnClass} btn-sm job-status-btn" data-job-id="${job.id}" data-status="${nextStatus}">
              ${btnLabel}
            </button>
          `;
        }

        const statusLabel = job.status === 'closed' ? 'Closed' : job.status;

        return `
          <tr>
            <td>${escapeHtml(job.title)}</td>
            <td>${escapeHtml(job.company)}</td>
            <td>${escapeHtml(job.min_cgpa)}</td>
            <td>${escapeHtml(job.allowed_branch)}</td>
            <td>${escapeHtml(job.max_backlogs)}</td>
            <td>${escapeHtml(job.last_date)}</td>
            <td>${renderStatusBadge(statusLabel)}</td>
            <td>${actionHtml}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPlacementApplications(applications) {
    const tbody = document.getElementById('placement-applications-body');
    const count = document.getElementById('placement-applications-count');
    if (count) {
      count.textContent = `${applications.length} ${applications.length === 1 ? 'Application' : 'Applications'}`;
    }
    if (!tbody) return;

    if (!applications.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="muted">No applications submitted yet.</td></tr>';
      return;
    }

    tbody.innerHTML = applications
      .map(
        (app) => `
          <tr>
            <td>${escapeHtml(app.student_name)}</td>
            <td>${escapeHtml(app.branch)}</td>
            <td>${escapeHtml(app.cgpa)}</td>
            <td>${escapeHtml(app.job_title)}</td>
            <td>${escapeHtml(app.company)}</td>
            <td>${renderStatusBadge(app.status)}</td>
            <td>${escapeHtml(formatDate(app.applied_at))}</td>
          </tr>
        `
      )
      .join('');
  }

  function renderPlacementOffers(offers) {
    const tbody = document.getElementById('placement-offers-body');
    const count = document.getElementById('placement-offers-count');
    if (count) {
      count.textContent = `${offers.length} ${offers.length === 1 ? 'Offer' : 'Offers'}`;
    }
    if (!tbody) return;

    if (!offers.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">No offer letters issued yet.</td></tr>';
      return;
    }

    tbody.innerHTML = offers
      .map(
        (offer) => `
          <tr>
            <td>${escapeHtml(offer.student_name)}</td>
            <td>${escapeHtml(offer.branch)}</td>
            <td>${escapeHtml(offer.job_title)}</td>
            <td>${escapeHtml(offer.company)}</td>
            <td>${escapeHtml(offer.filename)}</td>
            <td>${escapeHtml(formatDate(offer.issued_at))}</td>
          </tr>
        `
      )
      .join('');
  }

  function renderDeletionLog(logs) {
    const tbody = document.getElementById('placement-deletion-log-body');
    const count = document.getElementById('placement-deletion-count');
    if (count) {
      count.textContent = `${logs.length} ${logs.length === 1 ? 'Record' : 'Records'}`;
    }
    if (!tbody) return;

    if (!logs.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="muted">No companies deleted yet.</td></tr>';
      return;
    }

    tbody.innerHTML = logs
      .map(
        (log) => `
          <tr>
            <td>${escapeHtml(log.company_name)}</td>
            <td>${escapeHtml(log.deleted_by)}</td>
            <td>${escapeHtml(formatDate(log.deleted_at))}</td>
            <td>${escapeHtml(log.reason || '-')}</td>
          </tr>
        `
      )
      .join('');
  }

  async function downloadOffer(offerId, fallbackFilename) {
    const token = getToken();
    const response = await fetch(`/api/offers/${offerId}/download`, {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) {
      let message = 'Unable to download offer letter';
      try {
        const errData = await response.json();
        if (errData && errData.error) message = errData.error;
      } catch (_) {
        // Use fallback error message
      }
      throw new Error(message);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fallbackFilename || `offer-${offerId}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }

  async function initDashboardPage() {
    if (!getToken()) {
      window.location.href = '/index.html';
      return;
    }

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        clearSession();
        window.location.href = '/index.html';
      });
    }

    let user = getStoredUser();
    try {
      const me = await apiRequest('/api/auth/me');
      user = me.user;
      setSession(getToken(), user);
    } catch (err) {
      clearSession();
      window.location.href = '/index.html';
      return;
    }

    const roleLabels = {
      student: 'Student',
      company: 'Company',
      placement_cell: 'Placement Cell'
    };

    const userNameEl = document.getElementById('user-name');
    const userRoleEl = document.getElementById('user-role');
    const headingEl = document.getElementById('dashboard-heading');
    const subtitleEl = document.getElementById('dashboard-subtitle');

    if (userNameEl) {
      userNameEl.textContent = user.company_name ? `${user.name} (${user.company_name})` : user.name;
    }
    if (userRoleEl) {
      userRoleEl.textContent = roleLabels[user.role] || user.role;
    }

    renderRoleNavigation(user.role);

    if (headingEl && subtitleEl) {
      if (user.role === 'student') {
        headingEl.textContent = 'Student Dashboard';
        subtitleEl.textContent = 'Review your profile, check job eligibility, track applications, and download offer letters.';
      } else if (user.role === 'company') {
        headingEl.textContent = 'Company Dashboard';
        subtitleEl.textContent = 'Post job openings, manage applicants, issue offer letters, and search students.';
      } else if (user.role === 'placement_cell') {
        headingEl.textContent = 'Placement Cell Dashboard';
        subtitleEl.textContent = 'Approve companies, oversee jobs and applications, and monitor placement metrics.';
      }
    }

    if (user.role === 'student') {
      const section = document.getElementById('student-section');
      if (section) section.classList.remove('hidden');

      async function refreshStudentWorkspace() {
        const [profileData, jobsData, appsData, offersData] = await Promise.all([
          apiRequest('/api/students/profile'),
          apiRequest('/api/jobs'),
          apiRequest('/api/applications'),
          apiRequest('/api/offers')
        ]);
        renderProfile(profileData.profile);
        renderStudentJobs(jobsData.jobs || []);
        renderStudentApplications(appsData.applications || []);
        renderOffers(offersData.offers || []);
      }

      async function checkJobEligibility(jobId) {
        clearAlert();
        if (!jobId) {
          showAlert('Please select a job first.');
          return;
        }
        try {
          const result = await apiRequest(`/api/jobs/${jobId}/eligibility`);
          renderEligibility(result);
        } catch (err) {
          showAlert(err.message);
        }
      }

      try {
        await refreshStudentWorkspace();
      } catch (err) {
        showAlert(err.message);
      }

      const checkBtn = document.getElementById('check-eligibility-btn');
      const select = document.getElementById('eligibility-job-select');
      if (checkBtn && select) {
        checkBtn.addEventListener('click', () => {
          checkJobEligibility(select.value);
        });
      }

      const jobsList = document.getElementById('student-jobs-list');
      if (jobsList) {
        jobsList.addEventListener('click', async (event) => {
          const checkJobBtn = event.target.closest('.check-job-btn');
          if (checkJobBtn && select) {
            const jobId = checkJobBtn.getAttribute('data-job-id');
            select.value = jobId;
            await checkJobEligibility(jobId);
            return;
          }

          const applyBtn = event.target.closest('.apply-job-btn');
          if (applyBtn) {
            clearAlert();
            const jobId = applyBtn.getAttribute('data-job-id');
            try {
              const res = await apiRequest(`/api/jobs/${jobId}/apply`, { method: 'POST' });
              showAlert(res.message || 'Application submitted successfully.', 'success');
              await refreshStudentWorkspace();
            } catch (err) {
              showAlert(err.message);
            }
          }
        });
      }

      const offersList = document.getElementById('offers-list');
      if (offersList) {
        offersList.addEventListener('click', async (event) => {
          const btn = event.target.closest('.download-offer-btn');
          if (!btn) return;
          clearAlert();
          const offerId = btn.getAttribute('data-offer-id');
          const filename = btn.getAttribute('data-filename');
          try {
            await downloadOffer(offerId, filename);
            showAlert(`Downloaded ${filename}`, 'success');
          } catch (err) {
            showAlert(err.message);
          }
        });
      }
    } else if (user.role === 'company') {
      const section = document.getElementById('company-section');
      if (section) section.classList.remove('hidden');

      let selectedJobId = null;

      async function loadCompanyJobs() {
        const data = await apiRequest('/api/jobs');
        const jobs = data.jobs || [];
        renderCompanyJobs(jobs);
        if (!selectedJobId && jobs.length) {
          selectedJobId = jobs[0].id;
        }
        if (selectedJobId) {
          await loadApplicants(selectedJobId);
        }
      }

      async function loadApplicants(jobId) {
        selectedJobId = Number(jobId);
        const data = await apiRequest(`/api/jobs/${jobId}/applications`);
        renderCompanyApplicants(data.job, data.applications || []);
      }

      async function loadCompanyStudents(branch = '') {
        const query = branch ? `?branch=${encodeURIComponent(branch)}` : '';
        const data = await apiRequest(`/api/students${query}`);
        renderStudentsTable(data.students || [], 'company-students-body', false);
      }

      try {
        await Promise.all([loadCompanyJobs(), loadCompanyStudents()]);
      } catch (err) {
        showAlert(err.message);
      }

      const createJobForm = document.getElementById('create-job-form');
      if (createJobForm) {
        createJobForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          clearAlert();

          const payload = {
            title: createJobForm.title.value.trim(),
            description: createJobForm.description.value.trim(),
            min_cgpa: createJobForm.min_cgpa.value,
            allowed_branch: createJobForm.allowed_branch.value.trim(),
            max_backlogs: createJobForm.max_backlogs.value,
            last_date: createJobForm.last_date.value
          };

          try {
            const res = await apiRequest('/api/jobs', {
              method: 'POST',
              body: JSON.stringify(payload)
            });
            showAlert(res.message || 'Job posted successfully.', 'success');
            createJobForm.reset();
            createJobForm.max_backlogs.value = '0';
            selectedJobId = res.job.id;
            await loadCompanyJobs();
          } catch (err) {
            showAlert(err.message);
          }
        });
      }

      const companyJobsList = document.getElementById('company-jobs-list');
      if (companyJobsList) {
        companyJobsList.addEventListener('click', async (event) => {
          const btn = event.target.closest('.view-applicants-btn');
          if (!btn) return;
          clearAlert();
          const jobId = btn.getAttribute('data-job-id');
          try {
            await loadApplicants(jobId);
          } catch (err) {
            showAlert(err.message);
          }
        });
      }

      const applicantsBody = document.getElementById('company-applicants-body');
      if (applicantsBody) {
        applicantsBody.addEventListener('click', async (event) => {
          const statusBtn = event.target.closest('.app-status-btn');
          if (statusBtn) {
            clearAlert();
            const appId = statusBtn.getAttribute('data-app-id');
            const status = statusBtn.getAttribute('data-status');
            try {
              const res = await apiRequest(`/api/applications/${appId}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status })
              });
              showAlert(res.message, 'success');
              if (selectedJobId) await loadApplicants(selectedJobId);
            } catch (err) {
              showAlert(err.message);
            }
            return;
          }

          const offerBtn = event.target.closest('.issue-offer-btn');
          if (offerBtn) {
            clearAlert();
            const appId = offerBtn.getAttribute('data-app-id');
            try {
              const res = await apiRequest(`/api/applications/${appId}/offer`, {
                method: 'POST'
              });
              showAlert(res.message || 'Offer letter issued.', 'success');
              if (selectedJobId) await loadApplicants(selectedJobId);
            } catch (err) {
              showAlert(err.message);
            }
          }
        });
      }

      const searchForm = document.getElementById('company-student-search-form');
      const searchInput = document.getElementById('company-branch-input');
      const clearBtn = document.getElementById('company-clear-search-btn');

      if (searchForm && searchInput) {
        searchForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          clearAlert();
          try {
            await loadCompanyStudents(searchInput.value.trim());
          } catch (err) {
            showAlert(err.message);
          }
        });
      }

      if (clearBtn && searchInput) {
        clearBtn.addEventListener('click', async () => {
          clearAlert();
          searchInput.value = '';
          try {
            await loadCompanyStudents('');
          } catch (err) {
            showAlert(err.message);
          }
        });
      }
    } else if (user.role === 'placement_cell') {
      const section = document.getElementById('placement-section');
      if (section) section.classList.remove('hidden');

      async function loadPlacementStudents(branch = '') {
        const query = branch ? `?branch=${encodeURIComponent(branch)}` : '';
        const data = await apiRequest(`/api/students${query}`);
        const students = data.students || [];
        const countEl = document.getElementById('placement-students-count');
        if (countEl) {
          countEl.textContent = `${students.length} ${students.length === 1 ? 'Student' : 'Students'}`;
        }
        renderStudentsTable(students, 'placement-students-body', true);
      }

      async function refreshPlacementDashboard() {
        const [summaryData, companiesData, jobsData, appsData, offersData, logData] = await Promise.all([
          apiRequest('/api/placement/summary'),
          apiRequest('/api/companies'),
          apiRequest('/api/jobs'),
          apiRequest('/api/applications'),
          apiRequest('/api/offers'),
          apiRequest('/api/deletion-log')
        ]);
        renderPlacementSummary(summaryData.counts || {});
        renderPlacementCompanies(companiesData.companies || []);
        renderPlacementJobs(jobsData.jobs || []);
        renderPlacementApplications(appsData.applications || []);
        renderPlacementOffers(offersData.offers || []);
        renderDeletionLog(logData.logs || []);
      }

      try {
        await Promise.all([refreshPlacementDashboard(), loadPlacementStudents()]);
      } catch (err) {
        showAlert(err.message);
      }

      const deleteModal = document.getElementById('delete-company-modal');
      const deleteCompanyNameEl = document.getElementById('delete-modal-company-name');
      const deletePromptEl = document.getElementById('delete-confirm-prompt');
      const deleteReasonInput = document.getElementById('delete-reason-input');
      const deleteConfirmInput = document.getElementById('delete-confirm-name-input');
      const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
      const cancelDeleteBtn = document.getElementById('cancel-delete-btn');

      let pendingDeleteCompany = null;

      function openDeleteModal(companyId, companyName) {
        if (!deleteModal) return;
        pendingDeleteCompany = { id: companyId, name: companyName };
        if (deleteCompanyNameEl) deleteCompanyNameEl.textContent = companyName;
        if (deletePromptEl) deletePromptEl.textContent = companyName;
        if (deleteReasonInput) deleteReasonInput.value = '';
        if (deleteConfirmInput) deleteConfirmInput.value = '';
        if (confirmDeleteBtn) confirmDeleteBtn.disabled = true;
        deleteModal.classList.remove('hidden');
        if (deleteConfirmInput) deleteConfirmInput.focus();
      }

      function closeDeleteModal() {
        pendingDeleteCompany = null;
        if (deleteModal) deleteModal.classList.add('hidden');
      }

      if (deleteConfirmInput && confirmDeleteBtn) {
        deleteConfirmInput.addEventListener('input', () => {
          const matches =
            pendingDeleteCompany && deleteConfirmInput.value.trim() === pendingDeleteCompany.name;
          confirmDeleteBtn.disabled = !matches;
        });
      }

      if (cancelDeleteBtn) {
        cancelDeleteBtn.addEventListener('click', closeDeleteModal);
      }

      if (confirmDeleteBtn) {
        confirmDeleteBtn.addEventListener('click', async () => {
          if (!pendingDeleteCompany) return;
          clearAlert();
          const { id } = pendingDeleteCompany;
          const reason = deleteReasonInput ? deleteReasonInput.value.trim() : '';
          try {
            const res = await apiRequest(`/api/companies/${id}`, {
              method: 'DELETE',
              body: JSON.stringify({ reason })
            });
            closeDeleteModal();
            showAlert(res.message || 'Company deleted.', 'success');
            await refreshPlacementDashboard();
          } catch (err) {
            closeDeleteModal();
            showAlert(err.message);
          }
        });
      }

      const companiesBody = document.getElementById('placement-companies-body');
      if (companiesBody) {
        companiesBody.addEventListener('click', async (event) => {
          const deleteBtn = event.target.closest('.delete-company-btn');
          if (deleteBtn) {
            clearAlert();
            const companyId = deleteBtn.getAttribute('data-company-id');
            const companyName = deleteBtn.getAttribute('data-company-name');
            openDeleteModal(companyId, companyName);
            return;
          }

          const btn = event.target.closest('.company-status-btn');
          if (!btn) return;
          clearAlert();
          const companyId = btn.getAttribute('data-company-id');
          const status = btn.getAttribute('data-status');
          try {
            const res = await apiRequest(`/api/companies/${companyId}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status })
            });
            showAlert(res.message, 'success');
            await refreshPlacementDashboard();
          } catch (err) {
            showAlert(err.message);
          }
        });
      }

      const jobsBody = document.getElementById('placement-jobs-body');
      if (jobsBody) {
        jobsBody.addEventListener('click', async (event) => {
          const btn = event.target.closest('.job-status-btn');
          if (!btn) return;
          clearAlert();
          const jobId = btn.getAttribute('data-job-id');
          const status = btn.getAttribute('data-status');
          try {
            const res = await apiRequest(`/api/jobs/${jobId}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ status })
            });
            showAlert(res.message, 'success');
            await refreshPlacementDashboard();
          } catch (err) {
            showAlert(err.message);
          }
        });
      }

      const searchForm = document.getElementById('placement-student-search-form');
      const searchInput = document.getElementById('placement-branch-input');
      const clearBtn = document.getElementById('placement-clear-search-btn');

      if (searchForm && searchInput) {
        searchForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          clearAlert();
          try {
            await loadPlacementStudents(searchInput.value.trim());
          } catch (err) {
            showAlert(err.message);
          }
        });
      }

      if (clearBtn && searchInput) {
        clearBtn.addEventListener('click', async () => {
          clearAlert();
          searchInput.value = '';
          try {
            await loadPlacementStudents('');
          } catch (err) {
            showAlert(err.message);
          }
        });
      }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const page = document.body.getAttribute('data-page');
    if (page === 'login') {
      initLoginPage();
    } else if (page === 'register') {
      initRegisterPage();
    } else if (page === 'company-register') {
      initCompanyRegisterPage();
    } else if (page === 'dashboard') {
      initDashboardPage();
    }
  });
})();
