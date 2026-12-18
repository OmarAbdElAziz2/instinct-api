'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const ISSUER = 'instinct-api';
const ACCESS_TTL = process.env.ACCESS_TOKEN_TTL || '15m';
const REFRESH_TTL = process.env.REFRESH_TOKEN_TTL || '30d';
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS || 10);
const MIN_PASSWORD = 8;

function secret(kind) {
  const value =
    kind === 'refresh'
      ? process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET
      : process.env.JWT_SECRET;
  if (!value) throw new Error(`${kind === 'refresh' ? 'JWT_REFRESH_SECRET' : 'JWT_SECRET'} is not set`);
  return value;
}

function signToken(user, app, kind) {
  const payload = {
    sub: String(user._id),
    email: user.email,
    role: user.role,
    tv: user.tokenVersion || 0,
  };
  if (kind === 'refresh') payload.typ = 'refresh';
  return jwt.sign(payload, secret(kind), {
    expiresIn: kind === 'refresh' ? REFRESH_TTL : ACCESS_TTL,
    issuer: ISSUER,
    audience: app,
  });
}

function verifyToken(token, app, kind) {
  return jwt.verify(token, secret(kind), { issuer: ISSUER, audience: app });
}

function publicUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name || '',
    role: user.role,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt || null,
  };
}

function issueTokens(user, app) {
  return {
    accessToken: signToken(user, app, 'access'),
    refreshToken: signToken(user, app, 'refresh'),
    tokenType: 'Bearer',
    expiresIn: ACCESS_TTL,
  };
}

function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function bearer(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (!token || !/^Bearer$/i.test(scheme)) return null;
  return token.trim();
}

function requireAuth(app, models) {
  return async function authenticate(req, res, next) {
    const token = bearer(req);
    if (!token) return res.status(401).json({ error: 'missing_token', message: 'Authorization: Bearer <token> is required' });
    let payload;
    try {
      payload = verifyToken(token, app, 'access');
    } catch (err) {
      const expired = err.name === 'TokenExpiredError';
      return res.status(401).json({
        error: expired ? 'token_expired' : 'invalid_token',
        message: expired ? 'Access token expired, use /auth/refresh' : 'Access token is not valid',
      });
    }
    const user = await models.User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'invalid_token', message: 'User no longer exists' });
    if ((user.tokenVersion || 0) !== (payload.tv || 0)) {
      return res.status(401).json({ error: 'token_revoked', message: 'Session was revoked, sign in again' });
    }
    req.user = user;
    req.token = payload;
    return next();
  };
}

function requireRole(...roles) {
  return function authorize(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'forbidden', message: `Requires role: ${roles.join(' or ')}` });
    }
    return next();
  };
}

function authRouter(app, models) {
  const router = express.Router();
  const { User } = models;

  router.post('/register', async (req, res, next) => {
    try {
      const email = normalizeEmail(req.body && req.body.email);
      const password = String((req.body && req.body.password) || '');
      const name = String((req.body && req.body.name) || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return res.status(422).json({ error: 'invalid_email', message: 'A valid email is required' });
      }
      if (password.length < MIN_PASSWORD) {
        return res.status(422).json({ error: 'weak_password', message: `Password must be at least ${MIN_PASSWORD} characters` });
      }
      const existing = await User.findOne({ email });
      if (existing) return res.status(409).json({ error: 'email_taken', message: 'That email is already registered' });
      const user = await User.create({
        email,
        name,
        passwordHash: await hashPassword(password),
        role: 'member',
        lastLoginAt: new Date(),
      });
      return res.status(201).json({ user: publicUser(user), ...issueTokens(user, app) });
    } catch (err) {
      if (err && err.code === 11000) return res.status(409).json({ error: 'email_taken', message: 'That email is already registered' });
      return next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const email = normalizeEmail(req.body && req.body.email);
      const password = String((req.body && req.body.password) || '');
      const user = await User.findOne({ email }).select('+passwordHash');
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        return res.status(401).json({ error: 'invalid_credentials', message: 'Email or password is incorrect' });
      }
      user.lastLoginAt = new Date();
      await user.save();
      return res.json({ user: publicUser(user), ...issueTokens(user, app) });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', requireAuth(app, models), (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  router.post('/refresh', async (req, res) => {
    const token = String((req.body && req.body.refreshToken) || bearer(req) || '');
    if (!token) return res.status(400).json({ error: 'missing_refresh_token', message: 'refreshToken is required' });
    let payload;
    try {
      payload = verifyToken(token, app, 'refresh');
    } catch (err) {
      return res.status(401).json({ error: 'invalid_refresh_token', message: 'Refresh token is not valid' });
    }
    if (payload.typ !== 'refresh') {
      return res.status(401).json({ error: 'invalid_refresh_token', message: 'Send a refresh token, not an access token' });
    }
    const user = await models.User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'invalid_refresh_token', message: 'User no longer exists' });
    if ((user.tokenVersion || 0) !== (payload.tv || 0)) {
      return res.status(401).json({ error: 'token_revoked', message: 'Session was revoked, sign in again' });
    }
    return res.json({ user: publicUser(user), ...issueTokens(user, app) });
  });

  router.patch('/password', requireAuth(app, models), async (req, res, next) => {
    try {
      const current = String((req.body && req.body.currentPassword) || '');
      const next_ = String((req.body && req.body.newPassword) || '');
      if (next_.length < MIN_PASSWORD) {
        return res.status(422).json({ error: 'weak_password', message: `Password must be at least ${MIN_PASSWORD} characters` });
      }
      const user = await models.User.findById(req.user._id).select('+passwordHash');
      if (!(await verifyPassword(current, user.passwordHash))) {
        return res.status(401).json({ error: 'invalid_credentials', message: 'Current password is incorrect' });
      }
      user.passwordHash = await hashPassword(next_);
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();
      return res.json({ user: publicUser(user), ...issueTokens(user, app) });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/logout', requireAuth(app, models), async (req, res, next) => {
    try {
      await models.User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = {
  authRouter,
  requireAuth,
  requireRole,
  publicUser,
  hashPassword,
  verifyPassword,
  normalizeEmail,
};
