from typing import Any

from fastapi import APIRouter, UploadFile, File, HTTPException, Body
import os
import re
import json
from dotenv import load_dotenv
from google import genai
from transformers import pipeline
import PyPDF2
import docx
from pptx import Presentation
from PIL import Image
import pytesseract
from db.database import get_db

from fastapi.middleware.cors import CORSMiddleware
import time

def call_gemini_with_fallback(prompt: str, text: str):
    models = [
         "gemini-2.5-flash",
         "gemini-1.5-flash"   # correct format
    ]

    for i, model_name in enumerate(models):
        for attempt in range(1):
            try:
                print(f"🤖 Trying {model_name} (attempt {attempt+1})")

                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt + "\n\n" + text[:12000]
                )

                if response and getattr(response, "text", None):
                    return response.text

            except Exception as e:
                print(f"⚠️ Failed {model_name}:", e)
                time.sleep(2)

    return None
# Allow React frontend
origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://edulearn-ai-learning-platform-1.onrender.com",
]

def offline_flowchart(text: str):
    # split into meaningful chunks
    sentences = re.split(r'[.\n]', text)
    sentences = [s.strip() for s in sentences if len(s.strip()) > 20]

    nodes = [{"id": "1", "label": "Start"}]
    edges = []

    prev_id = "1"

    for i, sentence in enumerate(sentences[:8], start=2):
        nodes.append({
            "id": str(i),
            "label": sentence[:60]
        })
        edges.append({
            "source": prev_id,
            "target": str(i)
        })
        prev_id = str(i)

    end_id = str(len(nodes) + 1)
    nodes.append({"id": end_id, "label": "End"})
    edges.append({"source": prev_id, "target": end_id})

    return {"nodes": nodes, "edges": edges}


def setup_cors(app):
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


# ----------------------------
# Load environment variables
# ----------------------------
load_dotenv()
router = APIRouter(prefix="/assistant", tags=["assistant"])

# ----------------------------
# Configure Gemini API
# ----------------------------
GEMINI_API_KEY = os.getenv("GOOGLE_API_KEY")
if not GEMINI_API_KEY:
    raise RuntimeError("❌ GOOGLE_API_KEY not found in .env file.")
client = genai.Client(api_key=GEMINI_API_KEY)

# ----------------------------
# In-memory chat history
# ----------------------------
chat_history = []

# ----------------------------
# Chat session helper
# ----------------------------
def create_session(db, user_id, title="New Chat"):
    cursor = db.cursor()
    cursor.execute(
        "INSERT INTO chat_sessions (user_id, title) VALUES (%s, %s)",
        (user_id, title)
    )
    db.commit()
    session_id = cursor.lastrowid
    cursor.close()
    return session_id

# ----------------------------
# Fallback models (HuggingFace)
# ----------------------------
quick_summarizer = pipeline("summarization", model="sshleifer/distilbart-cnn-12-6")
detailed_summarizer = pipeline("summarization", model="facebook/bart-large-cnn")

# ----------------------------
# File extractors
# ----------------------------
def extract_text_from_pdf(file):
    reader = PyPDF2.PdfReader(file)
    return " ".join([page.extract_text() or "" for page in reader.pages])

def extract_text_from_docx(file):
    document = docx.Document(file)
    return " ".join([p.text for p in document.paragraphs])

def extract_text_from_pptx(file):
    prs = Presentation(file)
    text = []
    for slide in prs.slides:
        for shape in slide.shapes:
            if hasattr(shape, "text"):
                text.append(shape.text)
    return " ".join(text)

def extract_text_from_image(file):
    return pytesseract.image_to_string(Image.open(file))

def extract_text(upload_file: UploadFile):
    fname = upload_file.filename.lower()
    fobj = upload_file.file
    if fname.endswith(".pdf"):
        return extract_text_from_pdf(fobj)
    if fname.endswith((".docx", ".doc")):
        return extract_text_from_docx(fobj)
    if fname.endswith((".pptx", ".ppt")):
        return extract_text_from_pptx(fobj)
    if fname.endswith((".png", ".jpg", ".jpeg", ".tif", ".tiff")):
        return extract_text_from_image(fobj)
    raise HTTPException(status_code=400, detail="Unsupported file type")

# ----------------------------
# Helpers
# ----------------------------
def clean_text(text: str) -> str:
    text = re.sub(r"-\s+", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()

# ----------------------------
# Summarization (Gemini + HF fallback)
# ----------------------------
def summarize_with_gemini(text: str, mode="quick"):
    try:
        if mode == "quick":
            prompt = (
                "Analyze the document and list ONLY the main topics or key sections "
                "as concise bullet points with one-line student-friendly explanations.\n\n"
            )
        else:
            prompt = (
                "Provide a detailed, topic-wise student-friendly summary of this document. "
                "Use headings and bullet points, be clear and structured.\n\n"
            )
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt + text[:12000]
        )
        if response and getattr(response, "text", None):
            return response.text.strip()
        return None
    except Exception as e:
        print("⚠️ Gemini summarization failed:", e)
        return None

def summarize_with_huggingface(text: str, mode="quick"):
    text = clean_text(text)
    max_chunk = 600 if mode == "quick" else 800
    words = text.split()
    chunks, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) >= max_chunk:
            chunks.append(" ".join(cur))
            cur = []
    if cur:
        chunks.append(" ".join(cur))
    summarizer = quick_summarizer if mode == "quick" else detailed_summarizer
    summaries = []
    for c in chunks[:3]:
        try:
            out = summarizer(
                c,
                max_length=150 if mode == "quick" else 200,
                min_length=30 if mode == "quick" else 60,
                do_sample=False,
            )
            summaries.append(out[0]["summary_text"])
        except Exception as e:
            print("⚠️ HF summarizer failed:", e)
            summaries.append(c[:300])
    return "\n\n".join(summaries)

# ----------------------------
# Chat helper
# ----------------------------
def chat_with_gemini(message: str):
    try:
        prompt = (
            "You are a helpful AI learning assistant. "
            "Answer the student's question clearly, simply, and accurately.\n\n"
            f"Question: {message}"
        )
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt
        )
        if response and getattr(response, "text", None):
            return response.text.strip()
        return "No response"
    except Exception as e:
        print("⚠️ Chat failed:", e)
        return "⚠️ Error getting response"

# ----------------------------
# Flowchart generator (replaces Flashcards)
# ----------------------------
def generate_flowchart(text: str):
    """
    Generate a JSON-structured flowchart with nodes and edges.
    Handles Gemini failures + fallback models safely.
    """

    try:
        prompt = (
            "Create a step-by-step conceptual flowchart based on the document below. "
            "Output ONLY valid JSON with this structure:\n"
            "{"
            "  \"nodes\": [{\"id\": \"1\", \"label\": \"Start\"}], "
            "  \"edges\": [{\"source\": \"1\", \"target\": \"2\"}]"
            "}\n"
            "Do not include any commentary or text outside JSON."
        )

        # ✅ CALL WITH FALLBACK (FIXED)
        raw_text = call_gemini_with_fallback(prompt, text)

        if not raw_text:
            print("⚠️ All AI models failed → using offline flowchart")
            return offline_flowchart(text)



        txt = raw_text.strip()

        # Fix formatting issues
        txt = txt.replace("'", '"')
        txt = re.sub(r"```(?:json)?|```", "", txt).strip()

        # Extract JSON safely
        try:
            json_part = txt[txt.index("{"): txt.rindex("}") + 1]
        except Exception:
            return {"nodes": [], "edges": []}

        data = json.loads(json_part)

        if isinstance(data, dict) and "nodes" in data:
            return data

        return {"nodes": [], "edges": []}

    except Exception as e:
        print("⚠️ Flowchart generation failed:", e)
        return {"nodes": [], "edges": []}
# ----------------------------
# Quiz generator + graders
# ----------------------------
def generate_quiz(text: str):
    try:
        prompt = (
            "Create a 10-question multiple-choice quiz from the text below. "
            "Output as strict JSON array: "
            "[{\"question\":\"...\",\"options\":{\"A\":\"..\",\"B\":\"..\",\"C\":\"..\",\"D\":\"..\"},\"answer\":\"B\"},...]\n\n"
        )
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt + text[:12000]
        )
        if response and getattr(response, "text", None):
            txt = response.text.strip()
            json_text = txt[txt.index("["): txt.rindex("]") + 1]
            parsed = json.loads(json_text)
            quiz = []
            for item in parsed[:10]:
                q = item.get("question", "").strip()
                opts = item.get("options", {})
                ans = item.get("answer", "").strip().upper()
                normalized = {k: opts.get(k, "").strip() for k in ["A", "B", "C", "D"]}
                if q:
                    quiz.append({"question": q, "options": normalized, "answer": ans})
            return quiz
    except Exception as e:
        print("⚠️ Quiz generation failed:", e)
    return []

def grade_quiz(submitted):
    results, score, total = [], 0, 0
    try:
        if isinstance(submitted, dict) and "quiz" in submitted and "answers" in submitted:
            quiz = submitted["quiz"]
            answers = submitted["answers"]
            for i, item in enumerate(quiz):
                total += 1
                correct = item.get("answer", "").upper().strip()
                sel = answers.get(str(i), "").upper()
                ok = sel == correct
                if ok:
                    score += 1
                results.append({"index": i, "selected": sel, "correct": correct, "ok": ok})
    except Exception as e:
        print("⚠️ Error grading quiz:", e)
        raise
    return {"score": score, "total": total, "results": results}

# ----------------------------
# Endpoints
# ----------------------------
@router.post("/summarize/quick")
async def summarize_quick(
    file: UploadFile = File(...),
    session_id: int = None
):
    db = get_db()
    try:
        user_id = 1
        if not session_id:
            clean_name = file.filename.rsplit(".", 1)[0]
            session_id = create_session(db,user_id, clean_name)

        text = extract_text(file)

        print("📄 Extracted text length:", len(text))

        if not text.strip():
            raise HTTPException(status_code=400, detail="No text extracted")

        summary = summarize_with_gemini(text, "quick") or summarize_with_huggingface(text, "quick")
        return {"summary": summary or "No summary available."}
    finally:
        db.close()

@router.post("/summarize/detailed")
async def summarize_detailed(
    file: UploadFile = File(...),
    session_id: int = None
):
    db = get_db()
    try:
        if not session_id:
            clean_name = file.filename.rsplit(".", 1)[0]
            session_id = create_session(db, 1, clean_name)

        text = extract_text(file)
        if not text.strip():
            raise HTTPException(status_code=400, detail="No text extracted")
        summary = summarize_with_gemini(text, "detailed") or summarize_with_huggingface(text, "detailed")
        return {"summary": summary or "No summary available."}
    finally:
        db.close()

@router.post("/flowchart")
async def create_flowchart(
    file: UploadFile = File(...),
    session_id: int = None
):
    db = get_db()
    try:
        if not session_id:
            clean_name = file.filename.rsplit(".", 1)[0]
            session_id = create_session(db, 1, clean_name)

        text = extract_text(file)
        if not text.strip():
            raise HTTPException(status_code=400, detail="No text extracted from file")
        flowchart = generate_flowchart(text)
        return {"flowchart": flowchart}
    finally:
        db.close()

@router.post("/quiz")
async def create_quiz(
    file: UploadFile = File(...),
    session_id: int = None
):
    db = get_db()
    try:
        if not session_id:
            clean_name = file.filename.rsplit(".", 1)[0]
            session_id = create_session(db, 1, clean_name)

        text = extract_text(file)
        if not text.strip():
            raise HTTPException(status_code=400, detail="No text extracted from file")
        quiz = generate_quiz(text)
        return {"quiz": quiz}
    finally:
        db.close()

@router.post("/quiz/submit")
async def submit_quiz(payload: dict = Body(...)):
    try:
        result = grade_quiz(payload)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/chat")
async def chat(payload: dict = Body(...)):
    db = None
    cursor = None
    try:
        message = payload.get("message", "").strip()
        if not message:
            raise HTTPException(status_code=400, detail="Message is required")

        db = get_db()

        # ✅ FIXED INDENTATION (THIS WAS YOUR BUG)
        session_id = payload.get("session_id")

        if not session_id:
            user_id = payload.get("user_id", 1)
            session_id = create_session(db, user_id, "New Chat")

        # ✅ Always create cursor AFTER db
        cursor = db.cursor()

        # ✅ Save user message
        cursor.execute("""
            INSERT INTO chat_messages (session_id, role, content)
            VALUES (%s, %s, %s)
        """, (session_id, "user", message))

        # ✅ Generate reply
        reply = chat_with_gemini(message)

        # ✅ Save assistant reply
        cursor.execute("""
            INSERT INTO chat_messages (session_id, role, content)
            VALUES (%s, %s, %s)
        """, (session_id, "assistant", reply))

        db.commit()

        return {
            "reply": reply,
            "session_id": session_id
        }

    except HTTPException:
        raise
    except Exception as e:
        if db:
            db.rollback()
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        if cursor:
            cursor.close()
        if db:
            db.close()

@router.get("/chat/sessions")
async def get_sessions():
    db = get_db()
    cursor = db.cursor(dictionary=True)

    cursor.execute("""
        SELECT id, title, created_at
        FROM chat_sessions
        ORDER BY created_at DESC
    """)

    sessions = cursor.fetchall()

    cursor.close()
    db.close()

    return {"sessions": sessions}

@router.get("/chat/history/{session_id}")
async def get_chat_history(session_id: int):
    db = get_db()
    cursor = db.cursor(dictionary=True)

    cursor.execute("""
        SELECT role, content 
        FROM chat_messages 
        WHERE session_id = %s 
        ORDER BY created_at ASC
    """, (session_id,))

    messages = cursor.fetchall()

    cursor.close()
    db.close()

    return {"messages": messages}