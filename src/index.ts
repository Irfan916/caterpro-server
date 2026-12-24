import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB } from './config/db';
import publicRoutes, { healthHandler } from './routes/public';
import aiRoutes from './routes/ai';
import profileRoutes from './routes/profile';
import customerRoutes from './routes/customer';
import paymentRoutes from './routes/payments';
import managerRoutes from './routes/manager';
import adminRoutes from './routes/admin';
import seedRoutes from './routes/seed';

dotenv.config();

const requiredEnv = ['MONGODB_URI', 'JWKS_URL', 'AUTH_ISSUER'];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length > 0) {
  console.error(`Missing environment variables: ${missingEnv.join(', ')}`);
  // Only hard-exit when run as the server entrypoint; importing the app
  // (tests) should not kill the host process.
  if (require.main === module) process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''));
if (process.env.NODE_ENV !== 'production' && !allowedOrigins.includes('http://localhost:3000')) {
  allowedOrigins.push('http://localhost:3000');
}

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());

app.get('/', healthHandler);
app.get('/health', healthHandler);

app.use('/api', publicRoutes);
app.use('/api', aiRoutes);
app.use('/api', profileRoutes);
app.use('/api', customerRoutes);
app.use('/api', paymentRoutes);
app.use('/api', managerRoutes);
app.use('/api', adminRoutes);
app.use('/api', seedRoutes);

// 404 for unknown routes
app.use((req: Request, res: Response) => {
  res.status(404).json({ message: 'Route not found' });
});

// Error handler (e.g. malformed JSON bodies)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled error:', err);
  const status = err?.type === 'entity.parse.failed' ? 400 : err?.status ?? 500;
  res.status(status).json({
    message: status === 400 ? 'Invalid request body' : 'Server error',
  });
});

const start = async () => {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`CaterPro server listening on port ${PORT}`);
  });
};

if (require.main === module) {
  start().catch((error) => {
    console.error('Failed to start server:', error);
    process.exit(1);
  });
}

export default app;
