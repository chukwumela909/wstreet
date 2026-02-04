# WorldStreet Auth Service - Integration Guide for Microservices

## Complete Guide for Junior Developers

**Version:** 1.0.0  
**Last Updated:** February 2026  
**Target Audience:** Junior Developers, Backend Engineers

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Architecture Overview](#2-architecture-overview)
3. [Understanding JWT Authentication](#3-understanding-jwt-authentication)
4. [E-Commerce Case Study](#4-e-commerce-case-study)
5. [Setting Up Your Microservice](#5-setting-up-your-microservice)
6. [Integrating with Auth Service](#6-integrating-with-auth-service)
7. [Implementing Protected Routes](#7-implementing-protected-routes)
8. [Role-Based Access Control (RBAC)](#8-role-based-access-control-rbac)
9. [Handling Common Scenarios](#9-handling-common-scenarios)
10. [Error Handling](#10-error-handling)
11. [Security Best Practices](#11-security-best-practices)
12. [Testing Your Integration](#12-testing-your-integration)
13. [Troubleshooting](#13-troubleshooting)
14. [Complete Code Examples](#14-complete-code-examples)

---

## 1. Introduction

### What is this Guide?

This guide explains how to integrate the WorldStreet Auth Service with other microservices in your application. We'll use an **e-commerce platform** as our case study to make concepts concrete and practical.

### What You'll Learn

- How JWT authentication works between services
- How to verify tokens in your microservice
- How to protect routes based on user roles
- How to handle authentication errors gracefully
- Real-world patterns used in production systems

### Prerequisites

Before starting, you should understand:
- Basic Node.js and Express
- What APIs and HTTP requests are
- Basic understanding of JSON
- What environment variables are

---

## 2. Architecture Overview

### 2.1 What is a Microservice Architecture?

Instead of building one giant application (monolith), we break it into smaller, independent services that communicate over the network.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         E-COMMERCE PLATFORM                              │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │              │  │              │  │              │  │              │ │
│  │    AUTH      │  │   PRODUCT    │  │    ORDER     │  │   PAYMENT    │ │
│  │   SERVICE    │  │   SERVICE    │  │   SERVICE    │  │   SERVICE    │ │
│  │              │  │              │  │              │  │              │ │
│  │  - Login     │  │  - Catalog   │  │  - Cart      │  │  - Checkout  │ │
│  │  - Register  │  │  - Inventory │  │  - Orders    │  │  - Refunds   │ │
│  │  - Tokens    │  │  - Search    │  │  - History   │  │  - Invoices  │ │
│  │              │  │              │  │              │  │              │ │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘ │
│         │                 │                 │                 │          │
│         └────────────┬────┴────────┬────────┴────────┬────────┘          │
│                      │             │                 │                   │
│                      ▼             ▼                 ▼                   │
│              ┌─────────────────────────────────────────────┐             │
│              │              API GATEWAY                     │             │
│              │    (Routes requests to correct service)      │             │
│              └─────────────────────────────────────────────┘             │
│                                    │                                     │
│                                    ▼                                     │
│              ┌─────────────────────────────────────────────┐             │
│              │           FRONTEND APPLICATION               │             │
│              │         (Web App / Mobile App)               │             │
│              └─────────────────────────────────────────────┘             │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### 2.2 The Auth Service's Role

The Auth Service is the **single source of truth** for:
- Who is the user? (Identity)
- Are they who they claim to be? (Authentication)
- What are they allowed to do? (Basic roles)

**Important:** The Auth Service does NOT:
- Store product information
- Process payments
- Handle orders
- Make business logic decisions

### 2.3 How Services Communicate

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     AUTHENTICATION FLOW                                  │
└─────────────────────────────────────────────────────────────────────────┘

Step 1: User Logs In
═══════════════════

  ┌────────┐         ┌──────────────┐
  │  User  │ ──────► │ Auth Service │
  └────────┘         └──────────────┘
       │   POST /auth/login           │
       │   {email, password}          │
       │                              ▼
       │                    ┌──────────────────┐
       │                    │ Verify Password  │
       │                    │ Create Session   │
       │                    │ Generate Tokens  │
       │                    └──────────────────┘
       │                              │
       ◄──────────────────────────────┘
       │  Response:
       │  - accessToken (JWT)
       │  - refreshToken (HTTP-only cookie)


Step 2: User Makes Request to Another Service
═════════════════════════════════════════════

  ┌────────┐                              ┌─────────────────┐
  │  User  │ ────────────────────────────►│ Product Service │
  └────────┘                              └─────────────────┘
       │                                          │
       │  GET /products                           │
       │  Headers:                                │
       │    Authorization: Bearer <accessToken>   │
       │                                          ▼
       │                               ┌──────────────────────┐
       │                               │ Verify JWT Locally   │
       │                               │ (Using Public Key)   │
       │                               │ No call to Auth!     │
       │                               └──────────────────────┘
       │                                          │
       ◄──────────────────────────────────────────┘
       │  Response: Product List


KEY INSIGHT: Services verify tokens LOCALLY using the public key.
            They do NOT call the Auth Service for every request!
```

---

## 3. Understanding JWT Authentication

### 3.1 What is a JWT?

JWT (JSON Web Token) is like a **digital ID card** that contains information about the user.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                            JWT STRUCTURE                                 │
└─────────────────────────────────────────────────────────────────────────┘

A JWT looks like this:
eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2NWY...

It has THREE parts separated by dots (.):

┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│    HEADER    │ . │   PAYLOAD    │ . │  SIGNATURE   │
│   (Base64)   │   │   (Base64)   │   │   (Binary)   │
└──────────────┘   └──────────────┘   └──────────────┘
       │                  │                  │
       ▼                  ▼                  ▼
  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐
  │ {           │  │ {            │  │ Cryptographic    │
  │   "alg":    │  │   "sub":     │  │ signature that   │
  │   "RS256",  │  │   "user123", │  │ proves the token │
  │   "typ":    │  │   "role":    │  │ hasn't been      │
  │   "JWT"     │  │   "USER",    │  │ tampered with    │
  │ }           │  │   "exp":     │  │                  │
  │             │  │   1699999999 │  │ Only Auth can    │
  │             │  │ }            │  │ create valid     │
  └─────────────┘  └──────────────┘  │ signatures!      │
                                     └──────────────────┘
```

### 3.2 WorldStreet JWT Payload

Our access tokens contain this information:

```json
{
  "sub": "65f8a1b2c3d4e5f6a7b8c9d0",  // User ID
  "role": "USER",                      // Role: USER, INSTRUCTOR, ADMIN
  "kyc": "approved",                   // KYC status: none, pending, approved, rejected
  "sid": "65f8a1b2c3d4e5f6a7b8c9d1",  // Session ID
  "iss": "auth.worldstreet",           // Issuer (who created this token)
  "aud": "worldstreet",                // Audience (who can use this token)
  "iat": 1710000000,                   // Issued At (when created)
  "exp": 1710000900                    // Expires At (when it becomes invalid)
}
```

### 3.3 RS256 Asymmetric Signing

We use RS256 (RSA with SHA-256) which uses **two keys**:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        RS256 KEY PAIR                                    │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────┐    ┌─────────────────────────────────┐
│        PRIVATE KEY              │    │        PUBLIC KEY               │
│        (SECRET!)                │    │        (SHARED)                 │
├─────────────────────────────────┤    ├─────────────────────────────────┤
│                                 │    │                                 │
│  • Only Auth Service has this   │    │  • All services can have this   │
│  • Used to SIGN tokens          │    │  • Used to VERIFY tokens        │
│  • NEVER share this key!        │    │  • Safe to share publicly       │
│  • Stored in AUTH_PRIVATE_KEY   │    │  • Available at /auth/.well-    │
│                                 │    │    known/jwks.json              │
│                                 │    │                                 │
└─────────────────────────────────┘    └─────────────────────────────────┘
         │                                        ▲
         │                                        │
         │    ┌───────────────────────────┐       │
         └───►│   JWT Token Generation    │───────┘
              │                           │
              │  Private Key + Payload    │
              │         ║                 │
              │         ▼                 │
              │    Signed JWT             │
              └───────────────────────────┘

WHY THIS MATTERS:
═════════════════
• Other services can verify tokens WITHOUT the private key
• Even if a hacker gets the public key, they can't create fake tokens
• Tokens can be verified offline (no network call needed)
```

### 3.4 Token Lifecycle

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        TOKEN LIFECYCLE                                   │
└─────────────────────────────────────────────────────────────────────────┘

                    ACCESS TOKEN                 REFRESH TOKEN
                    ════════════                 ═════════════
   
   Lifespan:        15 minutes                   7 days
   
   Storage:         Frontend memory              HTTP-only cookie
                    (JavaScript variable)        (Browser handles it)
   
   Purpose:         Authorize API requests       Get new access tokens
   
   Contains:        User info (sub, role, etc)   Opaque random string
   
   Verification:    JWT signature check          Database lookup


TIMELINE:
═════════

  Login                              15 min                    7 days
    │                                  │                         │
    ▼                                  ▼                         ▼
    ├──────────────────────────────────┼─────────────────────────┤
    │         Access Token Valid       │   Access Token Expired   │
    │                                  │                         │
    │  ✓ Can make API requests         │  ✗ API requests fail    │
    │                                  │                         │
    │                                  │  → Use refresh token    │
    │                                  │    to get new access    │
    │                                  │    token                │
    │                                  │                         │
    └──────────────────────────────────┴─────────────────────────┘
    │◄────────── Refresh Token Valid ──────────────────────────►│
```

---

## 4. E-Commerce Case Study

### 4.1 Our E-Commerce Platform

Let's build an e-commerce platform called **"ShopStreet"** with these services:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      SHOPSTREET MICROSERVICES                            │
└─────────────────────────────────────────────────────────────────────────┘

┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐
│ AUTH SERVICE   │  │ PRODUCT SERVICE│  │ ORDER SERVICE  │  │ PAYMENT SERVICE│
│ Port: 3000     │  │ Port: 3001     │  │ Port: 3002     │  │ Port: 3003     │
├────────────────┤  ├────────────────┤  ├────────────────┤  ├────────────────┤
│                │  │                │  │                │  │                │
│ • Registration │  │ • List Products│  │ • Create Order │  │ • Process Pay  │
│ • Login        │  │ • Get Product  │  │ • Get Orders   │  │ • Refund       │
│ • Logout       │  │ • Search       │  │ • Cancel Order │  │ • Get Invoice  │
│ • Token Refresh│  │ • Categories   │  │ • Order Status │  │ • Pay History  │
│ • Verify Email │  │                │  │                │  │                │
│                │  │ ADMIN ONLY:    │  │                │  │ ADMIN ONLY:    │
│                │  │ • Add Product  │  │                │  │ • Manage Pays  │
│                │  │ • Update       │  │                │  │ • Reports      │
│                │  │ • Delete       │  │                │  │                │
│                │  │                │  │                │  │                │
└────────────────┘  └────────────────┘  └────────────────┘  └────────────────┘
        │                   │                   │                   │
        │                   │                   │                   │
        ▼                   ▼                   ▼                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                            MONGODB CLUSTER                               │
├─────────────────────────────────────────────────────────────────────────┤
│  auth_db    │    products_db    │    orders_db     │    payments_db     │
└─────────────────────────────────────────────────────────────────────────┘
```

### 4.2 User Roles in ShopStreet

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           USER ROLES                                     │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────┐
│      USER       │  Regular customer
├─────────────────┤
│ Can:            │
│ • Browse products
│ • Add to cart   │
│ • Place orders  │
│ • View own orders
│ • Update profile│
│                 │
│ Cannot:         │
│ • Add products  │
│ • View all orders
│ • Process refunds
└─────────────────┘

┌─────────────────┐
│   INSTRUCTOR    │  Seller/Vendor (in our context, could be a seller)
├─────────────────┤
│ Can:            │
│ • All USER perms│
│ • Add products  │
│ • Update own    │
│   products      │
│ • View sales    │
│                 │
│ Cannot:         │
│ • Delete others'│
│   products      │
│ • Admin panels  │
└─────────────────┘

┌─────────────────┐
│     ADMIN       │  Platform administrator
├─────────────────┤
│ Can:            │
│ • Everything    │
│ • Manage users  │
│ • Delete any    │
│   product       │
│ • Process refunds
│ • View reports  │
│ • System config │
└─────────────────┘
```

### 4.3 Common User Flows

#### Flow 1: Customer Browsing and Purchasing

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    CUSTOMER PURCHASE FLOW                                │
└─────────────────────────────────────────────────────────────────────────┘

Step 1: Register & Login
════════════════════════

  Customer                     Auth Service
     │                              │
     │  POST /auth/register         │
     │  {email, password}           │
     │─────────────────────────────►│
     │                              │ Create user
     │                              │ Send verification email
     │◄─────────────────────────────│
     │  201 Created                 │
     │                              │
     │  (User clicks email link)    │
     │                              │
     │  GET /auth/verify-email      │
     │  ?token=abc123               │
     │─────────────────────────────►│
     │                              │ Mark email verified
     │◄─────────────────────────────│
     │  200 OK                      │
     │                              │
     │  POST /auth/login            │
     │  {email, password}           │
     │─────────────────────────────►│
     │                              │ Verify credentials
     │                              │ Create session
     │                              │ Generate tokens
     │◄─────────────────────────────│
     │  200 OK                      │
     │  {accessToken, expiresIn}    │
     │  + refreshToken cookie       │


Step 2: Browse Products (No Auth Required for Public Products)
═════════════════════════════════════════════════════════════

  Customer                     Product Service
     │                              │
     │  GET /products               │
     │  (No auth header needed)     │
     │─────────────────────────────►│
     │                              │ Return public products
     │◄─────────────────────────────│
     │  200 OK                      │
     │  [{products...}]             │


Step 3: Add to Cart (Requires Auth)
═══════════════════════════════════

  Customer                     Order Service
     │                              │
     │  POST /cart/items            │
     │  Authorization: Bearer xxx   │
     │  {productId, quantity}       │
     │─────────────────────────────►│
     │                              │ 1. Extract token from header
     │                              │ 2. Verify JWT signature
     │                              │ 3. Check token not expired
     │                              │ 4. Extract user ID from 'sub'
     │                              │ 5. Add item to user's cart
     │◄─────────────────────────────│
     │  200 OK                      │
     │  {cart}                      │


Step 4: Checkout
═══════════════

  Customer              Order Service           Payment Service
     │                        │                        │
     │  POST /orders          │                        │
     │  Authorization: Bearer │                        │
     │  {shippingAddress}     │                        │
     │───────────────────────►│                        │
     │                        │ Verify JWT             │
     │                        │ Get cart items         │
     │                        │ Create order           │
     │                        │                        │
     │                        │  POST /payments        │
     │                        │  X-Service-Auth: xxx   │
     │                        │  {orderId, amount}     │
     │                        │───────────────────────►│
     │                        │                        │ Process payment
     │                        │◄───────────────────────│
     │                        │  {paymentId, status}   │
     │                        │                        │
     │◄───────────────────────│                        │
     │  201 Created           │                        │
     │  {order}               │                        │
```

---

## 5. Setting Up Your Microservice

### 5.1 Project Structure for a Microservice

Let's create the Product Service as an example:

```
product-service/
├── src/
│   ├── app.ts                    # Express app setup
│   ├── server.ts                 # Server startup
│   ├── config/
│   │   └── index.ts              # Configuration
│   ├── middlewares/
│   │   ├── authenticate.ts       # JWT verification (copy from auth-service)
│   │   └── errorHandler.ts       # Error handling
│   ├── modules/
│   │   └── products/
│   │       ├── product.model.ts
│   │       ├── product.service.ts
│   │       ├── product.controller.ts
│   │       └── product.routes.ts
│   └── utils/
│       ├── jwt.ts                # JWT verification utilities
│       └── logger.ts             # Logging
├── package.json
├── tsconfig.json
└── .env
```

### 5.2 Required Dependencies

```bash
# Initialize new project
npm init -y

# Install dependencies
npm install express mongoose jsonwebtoken jwks-rsa axios dotenv helmet cors pino

# Install dev dependencies
npm install -D typescript @types/node @types/express @types/jsonwebtoken ts-node nodemon
```

### 5.3 Environment Configuration

Create `.env` file for Product Service:

```env
# Server
NODE_ENV=development
PORT=3001

# MongoDB (separate database for products)
MONGODB_URI=mongodb://localhost:27017/shopstreet_products

# Auth Service Configuration
AUTH_SERVICE_URL=http://localhost:3000
AUTH_JWKS_URL=http://localhost:3000/auth/.well-known/jwks.json

# JWT Configuration (must match Auth Service)
JWT_ISSUER=auth.worldstreet
JWT_AUDIENCE=worldstreet
```

---

## 6. Integrating with Auth Service

### 6.1 Fetching the Public Key (JWKS)

The Auth Service exposes its public key at `/.well-known/jwks.json`. Your service needs to fetch this to verify tokens.

**Create `src/utils/jwt.ts`:**

```typescript
import jwt, { JwtPayload } from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';

// Configuration
const AUTH_JWKS_URL = process.env.AUTH_JWKS_URL || 'http://localhost:3000/auth/.well-known/jwks.json';
const JWT_ISSUER = process.env.JWT_ISSUER || 'auth.worldstreet';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'worldstreet';

// Create JWKS client with caching
// This fetches the public key from Auth Service and caches it
const client = jwksClient({
  jwksUri: AUTH_JWKS_URL,
  cache: true,              // Cache the key
  cacheMaxAge: 600000,      // Cache for 10 minutes
  rateLimit: true,          // Rate limit requests to Auth Service
  jwksRequestsPerMinute: 10 // Max 10 requests per minute
});

/**
 * Get the signing key from the JWKS endpoint
 * This is called when we need to verify a token
 */
function getKey(header: jwt.JwtHeader, callback: jwt.SigningKeyCallback) {
  // The 'kid' (key ID) in the token header tells us which key to use
  client.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err);
      return;
    }
    // Get the public key to verify the signature
    const signingKey = key?.getPublicKey();
    callback(null, signingKey);
  });
}

/**
 * Payload structure of our access tokens
 * This is what's inside the JWT after verification
 */
export interface AccessTokenPayload extends JwtPayload {
  sub: string;    // User ID
  role: string;   // USER, INSTRUCTOR, ADMIN
  kyc: string;    // KYC status
  sid: string;    // Session ID
}

/**
 * Verify a JWT access token
 * 
 * @param token - The JWT string from Authorization header
 * @returns Promise with the decoded payload
 * @throws Error if token is invalid or expired
 * 
 * @example
 * try {
 *   const payload = await verifyToken(token);
 *   console.log('User ID:', payload.sub);
 *   console.log('Role:', payload.role);
 * } catch (error) {
 *   console.log('Invalid token');
 * }
 */
export function verifyToken(token: string): Promise<AccessTokenPayload> {
  return new Promise((resolve, reject) => {
    jwt.verify(
      token,
      getKey,  // Function to get public key
      {
        algorithms: ['RS256'],  // Only accept RS256
        issuer: JWT_ISSUER,     // Must match Auth Service
        audience: JWT_AUDIENCE  // Must match Auth Service
      },
      (err, decoded) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(decoded as AccessTokenPayload);
      }
    );
  });
}

/**
 * Decode a token WITHOUT verifying it
 * Useful for debugging, but NEVER trust unverified tokens!
 */
export function decodeToken(token: string): JwtPayload | null {
  try {
    return jwt.decode(token) as JwtPayload;
  } catch {
    return null;
  }
}
```

### 6.2 Understanding JWKS (JSON Web Key Set)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     HOW JWKS WORKS                                       │
└─────────────────────────────────────────────────────────────────────────┘

1. Auth Service starts up
   └──► Loads private key
   └──► Generates JWKS from public key
   └──► Exposes at /.well-known/jwks.json

2. Product Service receives a request with a JWT
   └──► Extracts 'kid' (key ID) from JWT header
   └──► Fetches JWKS from Auth Service (or uses cache)
   └──► Finds the key matching the 'kid'
   └──► Uses that public key to verify the signature

JWKS Response Example:
{
  "keys": [
    {
      "kty": "RSA",           // Key Type: RSA
      "n": "0vx7agoebG...",   // Modulus (part of public key)
      "e": "AQAB",            // Exponent (part of public key)
      "kid": "abc123",        // Key ID (matches JWT header)
      "use": "sig",           // Usage: signing
      "alg": "RS256"          // Algorithm
    }
  ]
}

WHY USE JWKS?
═════════════
• Keys can be rotated without changing config
• Services automatically get new keys
• Industry standard (OpenID Connect)
• Secure key distribution
```

---

## 7. Implementing Protected Routes

### 7.1 Authentication Middleware

**Create `src/middlewares/authenticate.ts`:**

```typescript
import { Request, Response, NextFunction } from 'express';
import { verifyToken, AccessTokenPayload } from '../utils/jwt';

/**
 * Extend Express Request to include user information
 * This lets us use req.user in our route handlers
 */
declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

/**
 * Authentication Middleware
 * 
 * This middleware:
 * 1. Extracts the JWT from the Authorization header
 * 2. Verifies the token using the public key
 * 3. Attaches the user info to req.user
 * 4. Allows the request to proceed (or rejects it)
 * 
 * Usage in routes:
 *   router.get('/protected', authenticate, myHandler);
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Step 1: Get the Authorization header
    const authHeader = req.headers.authorization;

    // Step 2: Check if header exists and has correct format
    if (!authHeader) {
      res.status(401).json({
        success: false,
        message: 'Authorization header is required',
        code: 'NO_AUTH_HEADER'
      });
      return;
    }

    // Step 3: Check Bearer format
    // Format should be: "Bearer eyJhbGciOiJSUzI1NiIs..."
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        message: 'Authorization header must start with "Bearer "',
        code: 'INVALID_AUTH_FORMAT'
      });
      return;
    }

    // Step 4: Extract the token (remove "Bearer " prefix)
    const token = authHeader.substring(7);  // "Bearer ".length === 7

    if (!token) {
      res.status(401).json({
        success: false,
        message: 'Access token is required',
        code: 'NO_TOKEN'
      });
      return;
    }

    // Step 5: Verify the token
    // This checks:
    //   - Signature is valid (using public key)
    //   - Token hasn't expired
    //   - Issuer matches (auth.worldstreet)
    //   - Audience matches (worldstreet)
    const payload = await verifyToken(token);

    // Step 6: Attach user info to request
    // Now our route handlers can access req.user
    req.user = payload;

    // Step 7: Continue to the route handler
    next();

  } catch (error) {
    // Handle specific JWT errors
    if (error instanceof Error) {
      // Token has expired
      if (error.name === 'TokenExpiredError') {
        res.status(401).json({
          success: false,
          message: 'Access token has expired',
          code: 'TOKEN_EXPIRED'
        });
        return;
      }

      // Token signature is invalid (tampered or wrong key)
      if (error.name === 'JsonWebTokenError') {
        res.status(401).json({
          success: false,
          message: 'Invalid access token',
          code: 'TOKEN_INVALID'
        });
        return;
      }

      // Token is not yet valid (iat in future)
      if (error.name === 'NotBeforeError') {
        res.status(401).json({
          success: false,
          message: 'Token not yet valid',
          code: 'TOKEN_NOT_ACTIVE'
        });
        return;
      }
    }

    // Generic auth error
    res.status(401).json({
      success: false,
      message: 'Authentication failed',
      code: 'AUTH_FAILED'
    });
  }
}

/**
 * Optional Authentication Middleware
 * 
 * Similar to authenticate, but doesn't fail if no token provided.
 * Useful for routes that work for both guests and logged-in users.
 * 
 * Example: Product listing might show different prices for members
 */
export async function optionalAuthenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    // No auth header? That's fine, just continue
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = authHeader.substring(7);

    if (token) {
      // Try to verify, but don't fail if it doesn't work
      try {
        const payload = await verifyToken(token);
        req.user = payload;
      } catch {
        // Token is invalid, but we don't care for optional auth
        // Just continue without user info
      }
    }

    next();
  } catch {
    // Something went wrong, but continue anyway
    next();
  }
}
```

### 7.2 Using the Middleware in Routes

**Create `src/modules/products/product.routes.ts`:**

```typescript
import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../middlewares/authenticate';
import { requireRole } from '../../middlewares/authorize';
import * as productController from './product.controller';

const router = Router();

// ═══════════════════════════════════════════════════════════════════════
// PUBLIC ROUTES (No authentication required)
// ═══════════════════════════════════════════════════════════════════════

/**
 * GET /products
 * List all products (public)
 * 
 * Anyone can browse products without logging in
 */
router.get('/', productController.listProducts);

/**
 * GET /products/:id
 * Get a single product by ID (public)
 */
router.get('/:id', productController.getProduct);

/**
 * GET /products/search
 * Search products (public)
 */
router.get('/search', productController.searchProducts);


// ═══════════════════════════════════════════════════════════════════════
// PROTECTED ROUTES (Authentication required)
// ═══════════════════════════════════════════════════════════════════════

/**
 * POST /products/:id/reviews
 * Add a review (must be logged in)
 * 
 * The 'authenticate' middleware:
 * 1. Verifies the JWT token
 * 2. Attaches user info to req.user
 * 3. If token invalid, returns 401 error
 */
router.post('/:id/reviews', authenticate, productController.addReview);

/**
 * GET /products/wishlist
 * Get user's wishlist (must be logged in)
 */
router.get('/wishlist', authenticate, productController.getWishlist);


// ═══════════════════════════════════════════════════════════════════════
// SELLER ROUTES (INSTRUCTOR role required)
// ═══════════════════════════════════════════════════════════════════════

/**
 * POST /products
 * Create a new product (sellers only)
 * 
 * Chain of middlewares:
 * 1. authenticate - Verify token & attach user
 * 2. requireRole('INSTRUCTOR', 'ADMIN') - Check role
 * 3. productController.createProduct - Handle request
 */
router.post(
  '/',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  productController.createProduct
);

/**
 * PUT /products/:id
 * Update a product (sellers only)
 */
router.put(
  '/:id',
  authenticate,
  requireRole('INSTRUCTOR', 'ADMIN'),
  productController.updateProduct
);


// ═══════════════════════════════════════════════════════════════════════
// ADMIN ROUTES (ADMIN role required)
// ═══════════════════════════════════════════════════════════════════════

/**
 * DELETE /products/:id
 * Delete any product (admins only)
 */
router.delete(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  productController.deleteProduct
);

/**
 * GET /products/admin/all
 * List all products including hidden (admins only)
 */
router.get(
  '/admin/all',
  authenticate,
  requireRole('ADMIN'),
  productController.adminListProducts
);


export default router;
```

---

## 8. Role-Based Access Control (RBAC)

### 8.1 Role Authorization Middleware

**Create `src/middlewares/authorize.ts`:**

```typescript
import { Request, Response, NextFunction } from 'express';

/**
 * Role-based Authorization Middleware Factory
 * 
 * This creates a middleware that checks if the user has one of the allowed roles.
 * MUST be used AFTER the authenticate middleware!
 * 
 * @param allowedRoles - Roles that can access this route
 * @returns Express middleware function
 * 
 * @example
 * // Only admins
 * router.delete('/users/:id', authenticate, requireRole('ADMIN'), deleteUser);
 * 
 * // Admins or instructors
 * router.post('/products', authenticate, requireRole('ADMIN', 'INSTRUCTOR'), createProduct);
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Step 1: Check if user is authenticated
    // This should always exist if authenticate middleware ran first
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'NOT_AUTHENTICATED'
      });
      return;
    }

    // Step 2: Get the user's role from the token
    const userRole = req.user.role;

    // Step 3: Check if user's role is in the allowed list
    if (!allowedRoles.includes(userRole)) {
      res.status(403).json({
        success: false,
        message: 'You do not have permission to access this resource',
        code: 'FORBIDDEN',
        required: allowedRoles,  // Helpful for debugging
        current: userRole        // What role the user actually has
      });
      return;
    }

    // Step 4: User has required role, continue
    next();
  };
}

/**
 * KYC Status Authorization Middleware Factory
 * 
 * Some operations (like payments) might require verified KYC.
 * 
 * @param requiredStatus - The KYC status required ('approved', etc)
 * @returns Express middleware function
 * 
 * @example
 * router.post('/withdraw', authenticate, requireKyc('approved'), withdraw);
 */
export function requireKyc(requiredStatus: string = 'approved') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'NOT_AUTHENTICATED'
      });
      return;
    }

    const userKycStatus = req.user.kyc;

    if (userKycStatus !== requiredStatus) {
      res.status(403).json({
        success: false,
        message: `KYC verification required. Status must be "${requiredStatus}"`,
        code: 'KYC_REQUIRED',
        currentStatus: userKycStatus
      });
      return;
    }

    next();
  };
}

/**
 * Resource Ownership Middleware Factory
 * 
 * Sometimes you want users to only access their own resources.
 * This checks if the user ID in the token matches a parameter.
 * 
 * @param paramName - The route parameter containing the user ID
 * @returns Express middleware function
 * 
 * @example
 * // User can only get their own orders
 * router.get('/users/:userId/orders', authenticate, requireOwnership('userId'), getOrders);
 */
export function requireOwnership(paramName: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'NOT_AUTHENTICATED'
      });
      return;
    }

    const resourceUserId = req.params[paramName];
    const tokenUserId = req.user.sub;

    // Admins can access anyone's resources
    if (req.user.role === 'ADMIN') {
      next();
      return;
    }

    // Check if user owns this resource
    if (resourceUserId !== tokenUserId) {
      res.status(403).json({
        success: false,
        message: 'You can only access your own resources',
        code: 'NOT_OWNER'
      });
      return;
    }

    next();
  };
}
```

### 8.2 Visual Representation of Authorization Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    AUTHORIZATION FLOW                                    │
└─────────────────────────────────────────────────────────────────────────┘

Request: POST /products (Create a new product)
Required: INSTRUCTOR or ADMIN role

  ┌─────────────┐
  │   Request   │
  │   arrives   │
  └──────┬──────┘
         │
         ▼
  ┌─────────────────────────────────────────┐
  │         authenticate middleware          │
  │                                          │
  │  1. Extract token from header            │
  │  2. Verify signature with public key     │
  │  3. Check expiration                     │
  │  4. Attach user to req.user              │
  │                                          │
  │  Token: eyJhbGciOiJSUzI1NiIs...          │
  │  Decoded: { sub: "123", role: "USER" }   │
  └──────────────────┬──────────────────────┘
                     │
                     ▼
         ┌───────────────────────┐
         │  Token Valid?         │
         └───────────┬───────────┘
                     │
          ┌──────────┴──────────┐
          │                     │
         YES                    NO
          │                     │
          ▼                     ▼
  ┌───────────────┐     ┌───────────────┐
  │   Continue    │     │   Return 401  │
  │   to next     │     │   Unauthorized│
  │   middleware  │     └───────────────┘
  └───────┬───────┘
          │
          ▼
  ┌─────────────────────────────────────────┐
  │    requireRole('INSTRUCTOR', 'ADMIN')    │
  │                                          │
  │  Check: Is req.user.role in allowed?     │
  │                                          │
  │  User role: "USER"                       │
  │  Allowed: ["INSTRUCTOR", "ADMIN"]        │
  │  Match: NO                               │
  └──────────────────┬──────────────────────┘
                     │
                     ▼
         ┌───────────────────────┐
         │  Role Allowed?        │
         └───────────┬───────────┘
                     │
          ┌──────────┴──────────┐
          │                     │
         YES                    NO
          │                     │
          ▼                     ▼
  ┌───────────────┐     ┌───────────────┐
  │   Continue    │     │   Return 403  │
  │   to route    │     │   Forbidden   │
  │   handler     │     └───────────────┘
  └───────────────┘

  In this example:
  - User has "USER" role
  - Route requires "INSTRUCTOR" or "ADMIN"
  - Result: 403 Forbidden
```

---

## 9. Handling Common Scenarios

### 9.1 Token Expiration and Refresh

```typescript
/**
 * Frontend Token Management Example (JavaScript/TypeScript)
 * 
 * This shows how a frontend app should handle token expiration.
 */

class AuthClient {
  private accessToken: string | null = null;
  private expiresAt: number = 0;

  /**
   * Make an authenticated API request
   * Automatically refreshes token if expired
   */
  async request(url: string, options: RequestInit = {}): Promise<Response> {
    // Check if token is expired (or about to expire in 30 seconds)
    if (this.isTokenExpired()) {
      await this.refreshToken();
    }

    // Add authorization header
    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);

    const response = await fetch(url, { ...options, headers });

    // If we get 401, token might have been revoked
    if (response.status === 401) {
      const error = await response.json();
      
      if (error.code === 'TOKEN_EXPIRED') {
        // Try to refresh and retry once
        await this.refreshToken();
        headers.set('Authorization', `Bearer ${this.accessToken}`);
        return fetch(url, { ...options, headers });
      }

      // Token is invalid, user needs to login again
      this.logout();
      throw new Error('Session expired. Please login again.');
    }

    return response;
  }

  /**
   * Check if current token is expired
   */
  private isTokenExpired(): boolean {
    // Add 30 second buffer to refresh before actual expiry
    return Date.now() >= (this.expiresAt - 30000);
  }

  /**
   * Get new access token using refresh token cookie
   */
  private async refreshToken(): Promise<void> {
    const response = await fetch('/auth/refresh', {
      method: 'POST',
      credentials: 'include'  // Important: include cookies
    });

    if (!response.ok) {
      // Refresh token is also invalid
      this.logout();
      throw new Error('Session expired. Please login again.');
    }

    const data = await response.json();
    this.accessToken = data.data.accessToken;
    this.expiresAt = Date.now() + (data.data.expiresIn * 1000);
  }

  /**
   * Handle login response
   */
  handleLogin(response: { accessToken: string; expiresIn: number }): void {
    this.accessToken = response.accessToken;
    this.expiresAt = Date.now() + (response.expiresIn * 1000);
  }

  /**
   * Logout and clear tokens
   */
  async logout(): Promise<void> {
    await fetch('/auth/logout', {
      method: 'POST',
      credentials: 'include'
    });
    this.accessToken = null;
    this.expiresAt = 0;
    // Redirect to login page
    window.location.href = '/login';
  }
}
```

### 9.2 Handling User Info in Route Handlers

```typescript
/**
 * Product Controller Example
 * 
 * Shows how to use req.user in your route handlers
 */

import { Request, Response } from 'express';
import { Product } from './product.model';

/**
 * Create a new product
 * Route: POST /products
 * Requires: INSTRUCTOR or ADMIN role
 */
export async function createProduct(req: Request, res: Response) {
  // req.user is available because authenticate middleware ran first
  const userId = req.user!.sub;      // User's ID from token
  const userRole = req.user!.role;   // User's role from token

  const { name, description, price, category } = req.body;

  // Create product with seller info
  const product = await Product.create({
    name,
    description,
    price,
    category,
    sellerId: userId,      // Associate product with seller
    createdBy: userId,     // Audit trail
    status: 'pending'      // New products need approval
  });

  // Log the action for audit
  console.log(`Product ${product._id} created by ${userId} (${userRole})`);

  res.status(201).json({
    success: true,
    data: product
  });
}

/**
 * Get user's own products
 * Route: GET /products/mine
 * Requires: Authentication
 */
export async function getMyProducts(req: Request, res: Response) {
  const userId = req.user!.sub;

  // Only return products owned by this user
  const products = await Product.find({ sellerId: userId });

  res.json({
    success: true,
    data: products,
    count: products.length
  });
}

/**
 * Update a product
 * Route: PUT /products/:id
 * Requires: INSTRUCTOR or ADMIN role
 */
export async function updateProduct(req: Request, res: Response) {
  const userId = req.user!.sub;
  const userRole = req.user!.role;
  const productId = req.params.id;

  const product = await Product.findById(productId);

  if (!product) {
    return res.status(404).json({
      success: false,
      message: 'Product not found'
    });
  }

  // Check ownership (unless admin)
  if (userRole !== 'ADMIN' && product.sellerId.toString() !== userId) {
    return res.status(403).json({
      success: false,
      message: 'You can only update your own products'
    });
  }

  // Update the product
  Object.assign(product, req.body);
  product.updatedBy = userId;  // Audit trail
  await product.save();

  res.json({
    success: true,
    data: product
  });
}
```

### 9.3 Service-to-Service Communication

Sometimes services need to call each other. Here's how to handle auth between services:

```typescript
/**
 * Service-to-Service Authentication
 * 
 * When Order Service needs to call Payment Service
 */

import axios from 'axios';

// Option 1: Use a shared service secret (simpler)
const SERVICE_SECRET = process.env.SERVICE_SECRET!;

class PaymentServiceClient {
  private baseUrl = process.env.PAYMENT_SERVICE_URL || 'http://localhost:3003';

  /**
   * Process a payment
   * Called from Order Service when creating an order
   */
  async processPayment(orderId: string, amount: number, userId: string) {
    try {
      const response = await axios.post(
        `${this.baseUrl}/payments`,
        {
          orderId,
          amount,
          userId
        },
        {
          headers: {
            // Service-to-service authentication
            'X-Service-Auth': SERVICE_SECRET,
            // Pass along the original user for audit
            'X-Original-User': userId
          },
          timeout: 30000  // 30 second timeout
        }
      );

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        throw new Error(`Payment failed: ${error.response?.data?.message}`);
      }
      throw error;
    }
  }
}

// Option 2: Forward the user's token (preserves user context)
class ProductServiceClient {
  private baseUrl = process.env.PRODUCT_SERVICE_URL || 'http://localhost:3001';

  /**
   * Get product details
   * Called from Order Service when creating an order
   * 
   * We forward the user's token so Product Service knows who's asking
   */
  async getProduct(productId: string, userToken: string) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/products/${productId}`,
        {
          headers: {
            // Forward the user's token
            'Authorization': `Bearer ${userToken}`
          }
        }
      );

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) {
          throw new Error('User session expired');
        }
        throw new Error(`Product fetch failed: ${error.response?.data?.message}`);
      }
      throw error;
    }
  }
}

// Usage in Order Service controller
export async function createOrder(req: Request, res: Response) {
  const userId = req.user!.sub;
  const userToken = req.headers.authorization!.substring(7);

  const { productId, quantity, shippingAddress } = req.body;

  // Call Product Service to get product info
  const productClient = new ProductServiceClient();
  const product = await productClient.getProduct(productId, userToken);

  // Calculate total
  const totalAmount = product.price * quantity;

  // Create order in our database
  const order = await Order.create({
    userId,
    productId,
    quantity,
    totalAmount,
    shippingAddress,
    status: 'pending_payment'
  });

  // Call Payment Service to process payment
  const paymentClient = new PaymentServiceClient();
  const payment = await paymentClient.processPayment(
    order._id.toString(),
    totalAmount,
    userId
  );

  // Update order with payment info
  order.paymentId = payment.id;
  order.status = 'paid';
  await order.save();

  res.status(201).json({
    success: true,
    data: order
  });
}
```

---

## 10. Error Handling

### 10.1 Standardized Error Responses

All services should return errors in the same format:

```typescript
/**
 * Error Response Interface
 * 
 * Every error response should follow this structure
 */
interface ErrorResponse {
  success: false;
  message: string;        // Human-readable message
  code: string;           // Machine-readable code for frontend
  errors?: Array<{        // Optional validation errors
    field: string;
    message: string;
  }>;
}

/**
 * Common Error Codes
 */
const ERROR_CODES = {
  // Authentication errors (401)
  NO_AUTH_HEADER: 'Authorization header is missing',
  INVALID_AUTH_FORMAT: 'Authorization header format is invalid',
  TOKEN_EXPIRED: 'Access token has expired',
  TOKEN_INVALID: 'Access token is invalid',
  
  // Authorization errors (403)
  FORBIDDEN: 'You do not have permission to access this resource',
  KYC_REQUIRED: 'KYC verification is required',
  NOT_OWNER: 'You can only access your own resources',
  
  // Not found errors (404)
  NOT_FOUND: 'The requested resource was not found',
  
  // Validation errors (400)
  VALIDATION_ERROR: 'Request validation failed',
  
  // Server errors (500)
  INTERNAL_ERROR: 'An internal error occurred'
};
```

### 10.2 Error Handling Middleware

```typescript
/**
 * Global Error Handler
 * 
 * Place this at the END of your middleware chain
 */

import { Request, Response, NextFunction } from 'express';

interface AppError extends Error {
  statusCode?: number;
  code?: string;
  errors?: Array<{ field: string; message: string }>;
}

export function errorHandler(
  error: AppError,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Default values
  let statusCode = error.statusCode || 500;
  let message = error.message || 'Internal server error';
  let code = error.code || 'INTERNAL_ERROR';

  // Log the error (always log 500s, optionally log others)
  if (statusCode >= 500) {
    console.error('Server Error:', {
      message: error.message,
      stack: error.stack,
      path: req.path,
      method: req.method,
      userId: req.user?.sub
    });
  }

  // Don't expose internal error details in production
  if (statusCode >= 500 && process.env.NODE_ENV === 'production') {
    message = 'An internal error occurred. Please try again later.';
  }

  // Send error response
  res.status(statusCode).json({
    success: false,
    message,
    code,
    ...(error.errors && { errors: error.errors }),
    ...(process.env.NODE_ENV !== 'production' && { stack: error.stack })
  });
}

/**
 * Create an error with status code
 */
export function createError(
  message: string,
  statusCode: number,
  code: string
): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

// Usage in controllers:
// throw createError('Product not found', 404, 'NOT_FOUND');
```

---

## 11. Security Best Practices

### 11.1 Security Checklist

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    SECURITY CHECKLIST                                    │
└─────────────────────────────────────────────────────────────────────────┘

Token Handling:
═══════════════
  ✓ Never log tokens (use redaction in logger)
  ✓ Never store access tokens in localStorage
  ✓ Always validate token signature
  ✓ Always check token expiration
  ✓ Always verify issuer and audience claims
  ✓ Handle token refresh automatically

API Security:
═════════════
  ✓ Use HTTPS in production
  ✓ Implement rate limiting
  ✓ Set appropriate CORS policies
  ✓ Validate all input
  ✓ Sanitize output to prevent XSS
  ✓ Use parameterized queries (prevent SQL injection)

Headers:
════════
  ✓ Use Helmet middleware for security headers
  ✓ Set Content-Security-Policy
  ✓ Set X-Content-Type-Options: nosniff
  ✓ Set X-Frame-Options: DENY

Data Protection:
════════════════
  ✓ Never expose internal IDs unnecessarily
  ✓ Never return sensitive fields (passwordHash, etc)
  ✓ Implement field-level access control
  ✓ Log access to sensitive data
```

### 11.2 Secure Configuration

```typescript
/**
 * Helmet Configuration for Security Headers
 */

import helmet from 'helmet';
import cors from 'cors';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", process.env.API_URL!],
    }
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
}));

/**
 * CORS Configuration
 * 
 * Only allow specific origins to call your API
 */
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? ['https://shopstreet.com', 'https://admin.shopstreet.com']
    : ['http://localhost:3000', 'http://localhost:3001'],
  credentials: true,  // Allow cookies
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-Id'],
  maxAge: 86400  // Cache preflight for 24 hours
}));

/**
 * Rate Limiting
 * 
 * Prevent abuse and brute force attacks
 */
import rateLimit from 'express-rate-limit';

// General API rate limit
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 100,                   // 100 requests per window
  message: {
    success: false,
    message: 'Too many requests. Please try again later.',
    code: 'RATE_LIMIT_EXCEEDED'
  }
});

app.use('/api/', apiLimiter);
```

### 11.3 Input Validation

```typescript
/**
 * Always validate input using a library like Zod
 */

import { z } from 'zod';

// Product creation schema
const createProductSchema = z.object({
  name: z.string()
    .min(3, 'Name must be at least 3 characters')
    .max(200, 'Name must not exceed 200 characters')
    .trim(),
  
  description: z.string()
    .min(10, 'Description must be at least 10 characters')
    .max(10000, 'Description must not exceed 10000 characters'),
  
  price: z.number()
    .positive('Price must be positive')
    .max(1000000, 'Price must not exceed 1,000,000'),
  
  category: z.enum(['electronics', 'clothing', 'books', 'home', 'other']),
  
  tags: z.array(z.string()).max(10, 'Maximum 10 tags allowed').optional()
});

// Usage in controller
export async function createProduct(req: Request, res: Response, next: NextFunction) {
  try {
    // This throws if validation fails
    const validatedData = createProductSchema.parse(req.body);
    
    // validatedData is now typed and safe to use
    const product = await Product.create({
      ...validatedData,
      sellerId: req.user!.sub
    });

    res.status(201).json({ success: true, data: product });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        errors: error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message
        }))
      });
      return;
    }
    next(error);
  }
}
```

---

## 12. Testing Your Integration

### 12.1 Manual Testing with cURL

```bash
# ═══════════════════════════════════════════════════════════════════════
# TESTING AUTH SERVICE
# ═══════════════════════════════════════════════════════════════════════

# 1. Register a new user
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePass123!"
  }'

# Expected response:
# {
#   "success": true,
#   "message": "Registration successful. Please check your email to verify your account.",
#   "data": {
#     "userId": "65f8a1b2c3d4e5f6a7b8c9d0",
#     "email": "test@example.com",
#     "emailVerified": false
#   }
# }


# 2. Login (after verifying email)
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{
    "email": "test@example.com",
    "password": "SecurePass123!"
  }'

# Expected response:
# {
#   "success": true,
#   "message": "Login successful",
#   "data": {
#     "accessToken": "eyJhbGciOiJSUzI1NiIs...",
#     "expiresIn": 900,
#     "user": {
#       "id": "65f8a1b2c3d4e5f6a7b8c9d0",
#       "email": "test@example.com",
#       "role": "USER",
#       "kycStatus": "none",
#       "emailVerified": true
#     }
#   }
# }


# 3. Save the access token
ACCESS_TOKEN="eyJhbGciOiJSUzI1NiIs..."


# ═══════════════════════════════════════════════════════════════════════
# TESTING PRODUCT SERVICE
# ═══════════════════════════════════════════════════════════════════════

# 4. Get products (public - no auth needed)
curl -X GET http://localhost:3001/products

# 5. Add a review (requires auth)
curl -X POST http://localhost:3001/products/123/reviews \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "rating": 5,
    "comment": "Great product!"
  }'

# Expected: 201 Created (if authenticated)
# Expected: 401 Unauthorized (if no token)


# 6. Try to create a product (requires INSTRUCTOR role)
curl -X POST http://localhost:3001/products \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "name": "Test Product",
    "price": 99.99,
    "description": "A test product"
  }'

# Expected: 403 Forbidden (because user has USER role, not INSTRUCTOR)


# 7. Test expired token
# Wait 15 minutes, or use an old token
curl -X GET http://localhost:3001/products/wishlist \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Expected:
# {
#   "success": false,
#   "message": "Access token has expired",
#   "code": "TOKEN_EXPIRED"
# }


# 8. Refresh the token
curl -X POST http://localhost:3000/auth/refresh \
  -b cookies.txt \
  -c cookies.txt

# Expected:
# {
#   "success": true,
#   "data": {
#     "accessToken": "eyJhbGciOiJSUzI1NiIs...(new token)",
#     "expiresIn": 900
#   }
# }
```

### 12.2 Automated Testing with Jest

```typescript
/**
 * Integration Tests for Product Service
 */

import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app';

// Mock token for testing
// In real tests, you'd get this from the Auth Service or mock the JWT verification
function generateMockToken(payload: object): string {
  // For testing, you can use a simple secret
  // In real tests, mock the JWKS endpoint
  return jwt.sign(payload, 'test-secret', { algorithm: 'HS256' });
}

describe('Product Service Integration', () => {
  
  describe('Public Endpoints', () => {
    it('should list products without authentication', async () => {
      const response = await request(app)
        .get('/products')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });

    it('should get a single product without authentication', async () => {
      const response = await request(app)
        .get('/products/123')
        .expect(200);

      expect(response.body.success).toBe(true);
    });
  });

  describe('Protected Endpoints', () => {
    it('should reject requests without auth header', async () => {
      const response = await request(app)
        .post('/products/123/reviews')
        .send({ rating: 5, comment: 'Great!' })
        .expect(401);

      expect(response.body.code).toBe('NO_AUTH_HEADER');
    });

    it('should reject requests with invalid token', async () => {
      const response = await request(app)
        .post('/products/123/reviews')
        .set('Authorization', 'Bearer invalid-token')
        .send({ rating: 5, comment: 'Great!' })
        .expect(401);

      expect(response.body.code).toBe('TOKEN_INVALID');
    });

    it('should allow requests with valid token', async () => {
      const token = generateMockToken({
        sub: 'user123',
        role: 'USER',
        kyc: 'none',
        sid: 'session123'
      });

      const response = await request(app)
        .post('/products/123/reviews')
        .set('Authorization', `Bearer ${token}`)
        .send({ rating: 5, comment: 'Great!' })
        .expect(201);

      expect(response.body.success).toBe(true);
    });
  });

  describe('Role-Based Access', () => {
    it('should reject product creation for USER role', async () => {
      const token = generateMockToken({
        sub: 'user123',
        role: 'USER',
        kyc: 'none',
        sid: 'session123'
      });

      const response = await request(app)
        .post('/products')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Test', price: 99.99 })
        .expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
    });

    it('should allow product creation for INSTRUCTOR role', async () => {
      const token = generateMockToken({
        sub: 'instructor123',
        role: 'INSTRUCTOR',
        kyc: 'approved',
        sid: 'session123'
      });

      const response = await request(app)
        .post('/products')
        .set('Authorization', `Bearer ${token}`)
        .send({ 
          name: 'Test Product', 
          price: 99.99,
          description: 'A test product description'
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.sellerId).toBe('instructor123');
    });
  });
});
```

---

## 13. Troubleshooting

### 13.1 Common Issues and Solutions

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     TROUBLESHOOTING GUIDE                                │
└─────────────────────────────────────────────────────────────────────────┘

ISSUE: "TOKEN_INVALID" error when token should be valid
════════════════════════════════════════════════════════

Possible causes:
1. JWKS URL is wrong or unreachable
   → Check: curl http://localhost:3000/auth/.well-known/jwks.json
   → Verify AUTH_JWKS_URL in your .env

2. Token was signed with different key
   → Auth Service might have rotated keys
   → Clear JWKS cache and retry

3. Algorithm mismatch
   → Verify you're using RS256
   → Check the 'alg' in token header

4. Issuer/Audience mismatch
   → Check JWT_ISSUER and JWT_AUDIENCE match Auth Service


ISSUE: "TOKEN_EXPIRED" error immediately after login
═════════════════════════════════════════════════════

Possible causes:
1. System clocks are out of sync
   → Sync with NTP server
   → Check: date (on server)

2. Token was already old when received
   → Check network latency
   → Consider adding clock skew tolerance

3. expiresIn is being misinterpreted
   → expiresIn is in SECONDS, not milliseconds


ISSUE: 403 Forbidden when user should have access
══════════════════════════════════════════════════

Possible causes:
1. Role in token is different than expected
   → Decode token: jwt.decode(token)
   → Check the 'role' claim

2. Token was issued before role was changed
   → User needs to logout and login again
   → Or wait for token to expire and refresh

3. Middleware order is wrong
   → authenticate MUST come before requireRole


ISSUE: "CORS error" in browser
═══════════════════════════════

Possible causes:
1. Service isn't returning CORS headers
   → Add cors() middleware
   → Check origin is allowed

2. Preflight (OPTIONS) not handled
   → Ensure OPTIONS requests are handled
   → Check cors() is early in middleware chain

3. Credentials mode mismatch
   → If sending cookies, use credentials: 'include'
   → Server must have Access-Control-Allow-Credentials: true


ISSUE: Refresh token not being sent
════════════════════════════════════

Possible causes:
1. Cookie domain mismatch
   → Check COOKIE_DOMAIN matches
   → For localhost, use 'localhost' or no domain

2. Secure flag on non-HTTPS
   → Set COOKIE_SECURE=false for local dev

3. SameSite preventing cross-site
   → Check cookie SameSite setting
   → Might need 'none' for cross-origin (requires Secure)

4. Path mismatch
   → Cookie path is '/auth'
   → Request must be to /auth endpoints
```

### 13.2 Debugging Tips

```typescript
/**
 * Debug Middleware for Development
 * 
 * Add this BEFORE your routes to see what's happening
 */

if (process.env.NODE_ENV === 'development') {
  app.use((req, res, next) => {
    console.log('═'.repeat(60));
    console.log(`📥 ${req.method} ${req.path}`);
    console.log('Headers:', {
      authorization: req.headers.authorization?.substring(0, 50) + '...',
      contentType: req.headers['content-type'],
      cookie: req.headers.cookie ? '(present)' : '(none)'
    });
    if (Object.keys(req.body).length > 0) {
      console.log('Body:', JSON.stringify(req.body, null, 2));
    }
    
    // Log response
    const originalSend = res.send;
    res.send = function(body) {
      console.log(`📤 Response: ${res.statusCode}`);
      if (res.statusCode >= 400) {
        console.log('Error:', body);
      }
      console.log('═'.repeat(60));
      return originalSend.call(this, body);
    };
    
    next();
  });
}

/**
 * Token Inspection Endpoint (Development Only!)
 * 
 * Never expose this in production!
 */
if (process.env.NODE_ENV === 'development') {
  app.get('/debug/token', authenticate, (req, res) => {
    res.json({
      message: 'This is your decoded token',
      user: req.user,
      warning: 'Never expose this in production!'
    });
  });
}
```

---

## 14. Complete Code Examples

### 14.1 Complete Product Service Setup

Below is a complete, working Product Service that integrates with the Auth Service:

```typescript
// ═══════════════════════════════════════════════════════════════════════
// FILE: src/config/index.ts
// ═══════════════════════════════════════════════════════════════════════

import dotenv from 'dotenv';
dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3001', 10),
  
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/shopstreet_products'
  },
  
  auth: {
    jwksUrl: process.env.AUTH_JWKS_URL || 'http://localhost:3000/auth/.well-known/jwks.json',
    issuer: process.env.JWT_ISSUER || 'auth.worldstreet',
    audience: process.env.JWT_AUDIENCE || 'worldstreet'
  }
};


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/utils/jwt.ts
// ═══════════════════════════════════════════════════════════════════════

import jwt, { JwtPayload } from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { config } from '../config';

const client = jwksClient({
  jwksUri: config.auth.jwksUrl,
  cache: true,
  cacheMaxAge: 600000,
  rateLimit: true,
  jwksRequestsPerMinute: 10
});

function getKey(header: jwt.JwtHeader, callback: jwt.SigningKeyCallback) {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err);
      return;
    }
    callback(null, key?.getPublicKey());
  });
}

export interface AccessTokenPayload extends JwtPayload {
  sub: string;
  role: string;
  kyc: string;
  sid: string;
}

export function verifyToken(token: string): Promise<AccessTokenPayload> {
  return new Promise((resolve, reject) => {
    jwt.verify(
      token,
      getKey,
      {
        algorithms: ['RS256'],
        issuer: config.auth.issuer,
        audience: config.auth.audience
      },
      (err, decoded) => {
        if (err) reject(err);
        else resolve(decoded as AccessTokenPayload);
      }
    );
  });
}


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/middlewares/authenticate.ts
// ═══════════════════════════════════════════════════════════════════════

import { Request, Response, NextFunction } from 'express';
import { verifyToken, AccessTokenPayload } from '../utils/jwt';

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
      res.status(401).json({
        success: false,
        message: 'Authorization header is required',
        code: 'NO_AUTH_HEADER'
      });
      return;
    }

    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        message: 'Invalid authorization header format',
        code: 'INVALID_AUTH_FORMAT'
      });
      return;
    }

    const token = authHeader.substring(7);
    const payload = await verifyToken(token);
    req.user = payload;
    next();
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'TokenExpiredError') {
        res.status(401).json({
          success: false,
          message: 'Access token has expired',
          code: 'TOKEN_EXPIRED'
        });
        return;
      }
      if (error.name === 'JsonWebTokenError') {
        res.status(401).json({
          success: false,
          message: 'Invalid access token',
          code: 'TOKEN_INVALID'
        });
        return;
      }
    }
    res.status(401).json({
      success: false,
      message: 'Authentication failed',
      code: 'AUTH_FAILED'
    });
  }
}


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/middlewares/authorize.ts
// ═══════════════════════════════════════════════════════════════════════

import { Request, Response, NextFunction } from 'express';

export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'NOT_AUTHENTICATED'
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: 'Insufficient permissions',
        code: 'FORBIDDEN'
      });
      return;
    }

    next();
  };
}


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/modules/products/product.model.ts
// ═══════════════════════════════════════════════════════════════════════

import mongoose, { Schema, Document } from 'mongoose';

export interface IProduct extends Document {
  name: string;
  description: string;
  price: number;
  category: string;
  sellerId: string;
  status: 'active' | 'inactive' | 'pending';
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>({
  name: { type: String, required: true, maxlength: 200 },
  description: { type: String, required: true, maxlength: 10000 },
  price: { type: Number, required: true, min: 0 },
  category: { type: String, required: true },
  sellerId: { type: String, required: true, index: true },
  status: { type: String, enum: ['active', 'inactive', 'pending'], default: 'pending' }
}, { timestamps: true });

export const Product = mongoose.model<IProduct>('Product', productSchema);


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/modules/products/product.controller.ts
// ═══════════════════════════════════════════════════════════════════════

import { Request, Response } from 'express';
import { Product } from './product.model';

export async function listProducts(req: Request, res: Response) {
  const products = await Product.find({ status: 'active' }).limit(50);
  res.json({ success: true, data: products });
}

export async function getProduct(req: Request, res: Response) {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }
  res.json({ success: true, data: product });
}

export async function createProduct(req: Request, res: Response) {
  const { name, description, price, category } = req.body;
  
  const product = await Product.create({
    name,
    description,
    price,
    category,
    sellerId: req.user!.sub,
    status: 'pending'
  });

  res.status(201).json({ success: true, data: product });
}

export async function updateProduct(req: Request, res: Response) {
  const product = await Product.findById(req.params.id);
  
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  // Check ownership (unless admin)
  if (req.user!.role !== 'ADMIN' && product.sellerId !== req.user!.sub) {
    return res.status(403).json({ success: false, message: 'Not your product' });
  }

  Object.assign(product, req.body);
  await product.save();

  res.json({ success: true, data: product });
}

export async function deleteProduct(req: Request, res: Response) {
  const result = await Product.findByIdAndDelete(req.params.id);
  
  if (!result) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  res.json({ success: true, message: 'Product deleted' });
}


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/routes.ts
// ═══════════════════════════════════════════════════════════════════════

import { Router } from 'express';
import { authenticate } from './middlewares/authenticate';
import { requireRole } from './middlewares/authorize';
import * as products from './modules/products/product.controller';

const router = Router();

// Public routes
router.get('/products', products.listProducts);
router.get('/products/:id', products.getProduct);

// Protected routes (any authenticated user)
router.post('/products/:id/reviews', authenticate, (req, res) => {
  res.json({ success: true, message: 'Review added' });
});

// Seller routes (INSTRUCTOR or ADMIN)
router.post('/products', authenticate, requireRole('INSTRUCTOR', 'ADMIN'), products.createProduct);
router.put('/products/:id', authenticate, requireRole('INSTRUCTOR', 'ADMIN'), products.updateProduct);

// Admin routes
router.delete('/products/:id', authenticate, requireRole('ADMIN'), products.deleteProduct);

// Health check
router.get('/health', (req, res) => {
  res.json({ success: true, service: 'product-service' });
});

export default router;


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/app.ts
// ═══════════════════════════════════════════════════════════════════════

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import routes from './routes';

export const app = express();

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10kb' }));
app.use('/', routes);

// Error handler
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ success: false, message: 'Internal server error' });
});


// ═══════════════════════════════════════════════════════════════════════
// FILE: src/server.ts
// ═══════════════════════════════════════════════════════════════════════

import mongoose from 'mongoose';
import { app } from './app';
import { config } from './config';

async function start() {
  await mongoose.connect(config.mongodb.uri);
  console.log('Connected to MongoDB');

  app.listen(config.port, () => {
    console.log(`Product Service running on port ${config.port}`);
  });
}

start().catch(console.error);
```

---

## Summary

This guide covered everything you need to integrate a microservice with the WorldStreet Auth Service:

1. **Architecture** - How services communicate and where Auth fits
2. **JWT Tokens** - What they are and how they work
3. **JWKS** - How public keys are distributed
4. **Authentication** - Verifying tokens in your service
5. **Authorization** - Role-based access control
6. **Error Handling** - Consistent error responses
7. **Security** - Best practices to follow
8. **Testing** - How to test your integration
9. **Troubleshooting** - Common issues and solutions

**Key Takeaways:**

- ✅ Services verify tokens **locally** using public keys
- ✅ Never call Auth Service for every request
- ✅ Always validate tokens before trusting claims
- ✅ Use middleware to keep auth logic separate
- ✅ Return consistent error responses
- ✅ Log everything for debugging

If you have questions, check the troubleshooting section first, then reach out to the platform team.

---

*Document maintained by WorldStreet Platform Team*
