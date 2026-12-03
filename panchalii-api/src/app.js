const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { xss } = require('express-xss-sanitizer');
const mongoSanitize = require('express-mongo-sanitize');
const compression = require('compression');
const morgan = require('morgan');
const passport = require('passport');
const httpStatus = require('http-status');

const config = require('./config/config');
const { jwtStrategy } = require('./config/passport');
const routes = require('./routes/v1');
const { errorConverter, errorHandler } = require('./middlewares/error');
const ApiError = require('./utils/ApiError');

const app = express();

app.disable('x-powered-by');

// Behind nginx/a load balancer, set TRUST_PROXY=1 so rate limits see the real client IP.
// Leave it unset when clients connect directly, or they could spoof X-Forwarded-For.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(hops) ? process.env.TRUST_PROXY : hops);
}

// HTTP logging
if (config.env !== 'test') {
  app.use(morgan(config.env === 'development' ? 'dev' : 'combined'));
}

// Security headers
app.use(helmet());

// Public static assets (product images in development); served before CORS so image loads work cross-origin
app.use('/static', express.static(require('path').join(__dirname, '../public'), {
  maxAge: '7d',
  setHeaders: (res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    // Flutter web fetches images via XHR, which needs CORS even for public files
    res.setHeader('Access-Control-Allow-Origin', '*');
  },
}));

// CORS
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || config.allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
  exposedHeaders: ['Content-Disposition'], // lets the admin keep the file name of CSV downloads
}));

// Body parsing; keep the exact bytes for Razorpay webhook HMAC verification
app.use(express.json({
  limit: '2mb',
  verify: (req, res, buf) => {
    if (req.originalUrl.includes('/webhook/razorpay')) req.rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Security sanitization
app.use(xss());
app.use(mongoSanitize());

// Compression
app.use(compression());

// Passport JWT
passport.use(jwtStrategy);
app.use(passport.initialize());

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', env: config.env }));

// API v1 routes
app.use('/v1', routes);

// 404
app.use((req, res, next) => next(new ApiError(httpStatus.NOT_FOUND, 'Route not found')));

// Error handling
app.use(errorConverter);
app.use(errorHandler);

module.exports = app;
