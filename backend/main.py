from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import socketio
import uvicorn
import os
from dotenv import load_dotenv
from fastapi.middleware.cors import CORSMiddleware

# ---------------------------
# Load environment variables
# ---------------------------
load_dotenv()

# ---------------------------
# Validate Gemini API Key
# ---------------------------
GEMINI_KEY = os.getenv("GOOGLE_API_KEY")
if not GEMINI_KEY:
    print("⚠️  GOOGLE_API_KEY not found in .env file. Please add it before running.")
else:
    print("✅ GOOGLE_API_KEY loaded successfully.")

# ---------------------------
# Routers (FIXED IMPORTS)
# ---------------------------
from routers import auth, assistant, explainer, virtual_mentor

# ---------------------------
# Setup FastAPI + Socket.IO
# ---------------------------
sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
fastapi_app = FastAPI(title="AI Learning SuperApp (Gemini Powered)")

# ---------------------------
# Enable CORS for frontend
# ---------------------------
fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://edulearn-ai-learning-platform-1.onrender.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------
# Include Routers (ONLY ONCE)
# ---------------------------
fastapi_app.include_router(virtual_mentor.router)
fastapi_app.include_router(auth.router)
fastapi_app.include_router(assistant.router)
fastapi_app.include_router(explainer.router)

# ---------------------------
# Root endpoint
# ---------------------------
@fastapi_app.get("/")
async def root():
    return {
        "message": "Backend running with FastAPI + Google Gemini 🚀",
        "gemini_enabled": bool(GEMINI_KEY),
        "frontend_allowed": [
            "http://localhost:3000",
            "http://127.0.0.1:3000"
        ],
    }

# ---------------------------
# Wrap FastAPI with Socket.IO
# ---------------------------
app = socketio.ASGIApp(sio, fastapi_app)

# ---------------------------
# Socket.IO Event Handlers
# ---------------------------
@sio.event
async def connect(sid, environ):
    print(f"🔌 Client connected: {sid}")
    await sio.emit(
        "server_message",
        {"msg": "Welcome to AI SuperApp (Gemini powered) 🎉"},
        to=sid
    )

@sio.event
async def chat_message(sid, data):
    text = data.get("text", "")
    print(f"📩 Message from {sid}: {text}")
    await sio.emit("chat_message", {"text": f"Echo: {text}"})

@sio.event
async def disconnect(sid):
    print(f"❌ Client disconnected: {sid}")

# ---------------------------
# Run server
# ---------------------------
if __name__ == "__main__":
    print("🚀 Starting FastAPI backend on http://127.0.0.1:8000")
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)