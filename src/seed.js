const { initDb } = require('./db');
const { hashPassword } = require('./auth');

function seedDatabase(db) {
  const email = (process.env.PLACEMENT_EMAIL || 'placement@talenthub.test').trim().toLowerCase();
  const password = process.env.PLACEMENT_PASSWORD || 'Placement@123';

  const existing = db
    .prepare('SELECT id, name, email, role, status FROM users WHERE LOWER(email) = ?')
    .get(email);

  if (existing) {
    return { created: false, user: existing };
  }

  const result = db
    .prepare('INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)')
    .run('Placement Cell', email, hashPassword(password), 'placement_cell', 'active');

  return {
    created: true,
    user: {
      id: Number(result.lastInsertRowid),
      name: 'Placement Cell',
      email,
      role: 'placement_cell',
      status: 'active'
    }
  };
}

if (require.main === module) {
  const db = initDb();
  try {
    const result = seedDatabase(db);
    if (result.created) {
      console.log(`Placement cell account created for ${result.user.email}.`);
    } else {
      console.log(`Placement cell account already exists for ${result.user.email}.`);
    }
  } finally {
    db.close();
  }
}

module.exports = { seedDatabase };
