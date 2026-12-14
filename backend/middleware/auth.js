const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function requireAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return res.status(401).json({ message: 'Sign in to continue.' });

  let claims;
  try {
    claims = jwt.verify(token, req.app.locals.jwtSecret);
  } catch (_error) {
    return res.status(401).json({ message: 'Your session is invalid or expired. Sign in again.' });
  }
  let user;
  try {
    user = req.app.locals.useMemoryStore
      ? req.app.locals.memoryUsers.find((item) => String(item._id) === claims.id)
      : await User.findById(claims.id);
  } catch (error) {
    console.error('Unable to verify authenticated account:', error);
    return res.status(500).json({ message: 'Unable to verify account access.' });
  }
  if (!user) return res.status(401).json({ message: 'Account no longer exists.' });
  req.user = {
    id: String(user._id),
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };
  return next();
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

module.exports = { requireAuth, allowRoles };
