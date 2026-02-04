import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  isOperational?: boolean;
}

export function errorHandler(
  error: AppError,
  req: Request,
  res: Response,
  next: NextFunction
) {
  const statusCode = error.statusCode || 500;
  const isOperational = error.isOperational !== false;

  // Log error
  if (statusCode >= 500) {
    logger.error(
      {
        error,
        path: req.path,
        method: req.method,
        statusCode,
      },
      'Server error'
    );
  } else {
    logger.warn(
      {
        message: error.message,
        path: req.path,
        method: req.method,
        statusCode,
      },
      'Client error'
    );
  }

  // Don't leak error details in production
  const message = 
    statusCode >= 500 && process.env['NODE_ENV'] === 'production'
      ? 'Internal server error'
      : error.message;

  res.status(statusCode).json({
    success: false,
    message,
    ...(error.code && { code: error.code }),
    ...(process.env['NODE_ENV'] !== 'production' && {
      stack: error.stack,
    }),
  });
}

// Not found handler
export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
  });
}

// Create operational error
export function createError(
  message: string,
  statusCode: number = 400,
  code?: string
): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.isOperational = true;
  return error;
}
