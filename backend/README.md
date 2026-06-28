# Land Price Prediction Backend

Node.js/Express API for user authentication, profiles, dashboard data, prediction history, admin management, and AI model monitoring.

## Stack

- Node.js 22+
- Express 5
- MongoDB with Mongoose
- JWT authentication
- Zod request validation
- Python FastAPI AI service for model inference

## Install

```powershell
cd backend
npm install
```

## Environment

The backend loads runtime configuration from `.env`.

Important values:

- `PORT=5000`
- `MONGODB_URI=mongodb://127.0.0.1:27017/land_price_prediction`
- `REDIS_URL=redis://127.0.0.1:6379` for shared rate limiting; omit it to use the local in-memory limiter
- `RATE_LIMIT_WINDOW_MS=900000`
- `RATE_LIMIT_MAX=300`
- `JWT_SECRET=replace-with-a-long-random-secret`
- `AI_SERVICE_URL=http://127.0.0.1:8000`

## Run

Start the AI model service from the project root:

```powershell
.venv\Scripts\uvicorn.exe ai.api:app --host 127.0.0.1 --port 8000
```

Start the Express backend:

```powershell
cd backend
npm run dev
```

## Public Endpoints

- `GET /`
- `GET /api/health`
- `GET /api/model-info`
- `POST /api/auth/register`
- `POST /api/auth/login`

The first registered user is automatically assigned the `admin` role.

## Authenticated User Endpoints

Use `Authorization: Bearer <token>`.

- `GET /api/auth/me`
- `PATCH /api/auth/profile`
- `PATCH /api/auth/password`
- `GET /api/dashboard`
- `POST /api/predict`
- `GET /api/predictions/history`
- `GET /api/predictions/:id`

## Admin Endpoints

Admin token required.

- `GET /api/admin/users`
- `PATCH /api/admin/users/:id`
- `DELETE /api/admin/users/:id`
- `GET /api/admin/predictions`
- `DELETE /api/admin/predictions/:id`
- `GET /api/admin/model-monitoring`

## Prediction Request Example

```json
{
  "District": "Kurunegala",
  "village": "Polgahawela",
  "Perches": 25,
  "Road_Access": "Yes",
  "Electricity": "Available",
  "Water": "Available",
  "Distance_To_Town_km": 4.5,
  "Land_Type": "Residential",
  "trees": "Coconut, Mango",
  "school_distance_km": 2.5,
  "supermart_distance_km": 4.0,
  "deed": "Clear Deed",
  "record_origin": "Original",
  "land_size_category": "Medium",
  "town_access_category": "Moderate",
  "school_access_category": "Near",
  "supermart_access_category": "Moderate",
  "infrastructure_score": 3,
  "listing_quality_score": 65
}
```

## Checks

```powershell
npm run check
```
