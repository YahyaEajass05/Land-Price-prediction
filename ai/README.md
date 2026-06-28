# AI Prediction Server

FastAPI serves the trained land-price model from `ai/models/best_model.pkl`.

## Start From Project Root

```powershell
cd "D:\Paid Projects\Land Price Prediction"
.\.venv\Scripts\Activate.ps1
python -m uvicorn ai.api:app --host 127.0.0.1 --port 8000
```

## Start From This Folder

```powershell
cd "D:\Paid Projects\Land Price Prediction\ai"
..\.venv\Scripts\Activate.ps1
python run_server.py
```

## Health Check

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

The Express backend expects this service at `http://127.0.0.1:8000` unless `AI_SERVICE_URL` is changed.
