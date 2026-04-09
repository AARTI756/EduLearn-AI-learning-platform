# 🎓 EduLearn AI — Smart AI Learning Platform

EduLearn AI is an intelligent learning platform designed to help students understand concepts faster using AI-powered tools like summarization, quiz generation, code explanation, and a virtual mentor.

---

## 🚀 Features

* 🧠 **AI Summarizer** — Convert long content into short, clear notes
* ❓ **Quiz Generator** — Automatically generate questions from content
* 💻 **Code Explainer** — Understand code in simple language
* 📊 **Flowchart Generator** — Visualize concepts easily
* 🎙️ **Voice Input Support** — Speak instead of typing
* 🤖 **Virtual AI Mentor** — Ask doubts and get instant help
* 🔐 **Authentication System** — Login & Signup with secure password hashing

---

## 🏗️ Tech Stack

### 💻 Frontend

* **Framework:** Next.js (React)
* **Styling:** CSS / Inline Styling
* **Libraries:**

  * axios (API calls)
  * reactflow (flowcharts)
  * react-speech-recognition (voice input)
  * framer-motion (animations)

---

### ⚙️ Backend

* **Framework:** FastAPI
* **Server:** Uvicorn
* **Database:** MySQL
* **Authentication:** JWT + Passlib (bcrypt)
* **AI Integration:** Google Gemini API
* **Other Libraries:**

  * transformers, torch
  * pytesseract, Pillow (OCR)
  * PyPDF2, python-docx, python-pptx
  * pandas, numpy

---

## 📁 Project Structure

```
AI-Learning-Webapp/
│
├── backend/
│   ├── main.py
│   ├── routers/
│   ├── utils/
│   ├── models/
│   └── requirements.txt
│
├── frontend/
│   ├── pages/
│   ├── components/
│   └── package.json
│
└── README.md
```

---

## ⚙️ Environment Setup

### 🔑 Backend `.env` file

Create a `.env` file inside the `backend` folder:

```
GOOGLE_API_KEY=your_gemini_api_key_here
```

---

## ▶️ How to Run the Project

### 🧠 Backend (FastAPI)

1. Open terminal and navigate to backend:

```bash
cd backend
```

2. Create virtual environment:

```bash
python -m venv venv
```

3. Activate virtual environment:

**Windows:**

```bash
venv\Scripts\activate
```

4. Install dependencies:

```bash
pip install -r requirements.txt
```

5. Run backend server:

```bash
uvicorn main:app --reload
```

6. Backend will run at:
   👉 http://127.0.0.1:8000

---

### 💻 Frontend (Next.js)

1. Open another terminal:

```bash
cd frontend
```

2. Install dependencies:

```bash
npm install
```

3. Create `.env.local` file:

```
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

4. Run frontend:

```bash
npm run dev
```

5. Frontend will run at:
   👉 http://localhost:3000

---

## 🔐 Authentication Notes

* Passwords are hashed using **bcrypt**
* Max password length handled safely (bcrypt limit fix applied)
* JWT-based authentication system

---

## ⚠️ Important Fixes (Handled)

* ✅ Fixed CORS issues between frontend & backend
* ✅ Fixed bcrypt compatibility error
* ✅ Fixed password length crash (72-byte limit)
* ✅ Fixed incorrect API calls in frontend

---

## 📦 Backend Requirements

```
fastapi
uvicorn
python-socketio[asgi]
mysql-connector-python
python-multipart
transformers
python-dotenv
python-jose[cryptography]
passlib[bcrypt]
sqlalchemy
pydantic
bcrypt==4.0.1
```

---

## 🧪 Run Flow Summary

1. Start backend:

```bash
uvicorn main:app --reload
```

2. Start frontend:

```bash
npm run dev
```

3. Open browser:
   👉 http://localhost:3000

4. Signup/Login and start using:

* AI tools
* Virtual mentor
* File uploads

---

## 📌 Future Improvements

* 🌐 Deploy on cloud (Render / AWS)
* 📱 Mobile responsive UI improvements
* 📊 User analytics dashboard
* 🔔 Notifications system

---

## ⭐ GitHub

If you like this project, consider giving it a ⭐ on GitHub!

---
