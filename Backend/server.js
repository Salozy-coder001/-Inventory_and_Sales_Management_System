require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const { initSchema, dbDialect } = require('./src/config/db');
const { seedDatabase } = require('./src/seed');

const authRoutes = require('./src/routes/authRoutes');
const branchRoutes = require('./src/routes/branchRoutes');
const categoryRoutes = require('./src/routes/categoryRoutes');
const productRoutes = require('./src/routes/productRoutes');
const salesRoutes = require('./src/routes/salesRoutes');
const analyticsRoutes = require('./src/routes/analyticsRoutes');
const notificationRoutes = require('./src/routes/notificationRoutes');

const app = express();
const PORT = process.env.PORT || 5000;
app.set('trust proxy', 1);

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : true;

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(morgan('dev'));
const uploadsRoot = process.env.VERCEL
  ? '/tmp/uploads'
  : path.join(__dirname, 'uploads');
app.use('/uploads', express.static(uploadsRoot));

app.use(
  '/api/',
  rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

let readyPromise = null;
function ensureReady() {
  if (!readyPromise) {
    readyPromise = initSchema()
      .then(() => seedDatabase(false))
      .catch((err) => {
        readyPromise = null;
        throw err;
      });
  }
  return readyPromise;
}

app.use('/api', async (req, res, next) => {
  try {
    await ensureReady();
    next();
  } catch (err) {
    next(err);
  }
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'StockIQ Smart Inventory & Analytics API',
    database: dbDialect,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/notifications', notificationRoutes);

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: err.message || 'Invalid file upload' });
  }
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  ensureReady()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`StockIQ Backend running on http://localhost:${PORT} (${dbDialect})`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize StockIQ database:', err);
      process.exit(1);
    });
}

module.exports = app;
