const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'talenthub-portal-secret';
const TOKEN_EXPIRY = '24h';

function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

function comparePassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

function generateToken(user) {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );
}

function createAuthenticateToken(database) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (database) {
        const userRecord = database
          .prepare('SELECT id, name, email, role, status FROM users WHERE id = ?')
          .get(payload.id);
        if (!userRecord) {
          return res.status(401).json({ error: 'Account not found' });
        }
        if (userRecord.status !== 'active') {
          return res.status(403).json({ error: 'Account is not active' });
        }
        req.user = userRecord;
      } else {
        req.user = payload;
      }
      return next();
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

const authenticateToken = createAuthenticateToken();

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied for your role' });
    }
    return next();
  };
}

module.exports = {
  hashPassword,
  comparePassword,
  generateToken,
  createAuthenticateToken,
  authenticateToken,
  requireRole
};
