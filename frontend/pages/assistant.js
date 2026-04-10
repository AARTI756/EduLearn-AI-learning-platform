import { useState, useCallback, useRef, useEffect } from "react";
import axios from "axios";
import ReactFlow, { Background, Controls } from "reactflow";
import "reactflow/dist/style.css";
import ReactMarkdown from "react-markdown";
import Navbar from "../components/Navbar";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/**
 * Assistant (frontend)
 * - Summary (quick/detailed)
 * - Flowchart generation & display (ReactFlow) with simple automatic layout
 * - Quiz generation & submit
 *
 * Uses same endpoints:
 * POST /assistant/summarize/quick
 * POST /assistant/summarize/detailed
 * POST /assistant/flowchart
 * POST /assistant/quiz
 * POST /assistant/quiz/submit
 */

export default function Assistant() {
  const [file, setFile] = useState(null);
  const [summary, setSummary] = useState([]);
  const [quiz, setQuiz] = useState([]);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizResults, setQuizResults] = useState(null);
  const [flowchartData, setFlowchartData] = useState(null); // { nodes: [], edges: [] }
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState("");
  const [section, setSection] = useState("summary");
  const [messages, setMessages] = useState([]);
  const [userInput, setUserInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [chatList, setChatList] = useState([]);
  const chatEndRef = useRef(null);

  useEffect(() => {
    axios.get(`${API}/assistant/chat/sessions`).then((res) => setChatList(res.data.sessions));
  }, []);

  useEffect(() => {
    if (!sessionId) return;

    axios
      .get(`${API}/assistant/chat/history/${sessionId}`)
      .then((res) => {
        setMessages(res.data.messages || []);
      })
      .catch((err) => {
        console.error("Failed to load chat history:", err);
      });
  }, [sessionId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Clean markdown / formatting symbols
  const cleanText = (text) => {
    if (!text || typeof text !== "string") return "";
    return text
      .replace(/[#*_`>~\-]+/g, "")
      .replace(/\s{2,}/g, " ")
      .replace(/\n\s*\n/g, "\n")
      .trim();
  };

  const handleFileChange = (e) => {
    const uploadedFile = e.target.files[0];
    setFile(uploadedFile);
    setSummary([]);
    setQuiz([]);
    setQuizResults(null);
    setFlowchartData(null);
    setSection("summary");

    if (!uploadedFile) {
      setPreview("");
      const saved = localStorage.getItem("chatHistory");
      if (saved) {
        try {
          setMessages(JSON.parse(saved));
        } catch (e) {
          console.error("Failed to parse default chat history:", e);
          setMessages([]);
        }
      }
      return;
    }

    const name = uploadedFile.name.toLowerCase();

    if (
      name.endsWith(".png") ||
      name.endsWith(".jpg") ||
      name.endsWith(".jpeg")
    ) {
      const reader = new FileReader();
      reader.onload = (ev) => setPreview(ev.target.result);
      reader.readAsDataURL(uploadedFile);
    } else {
      setPreview(`📄 ${uploadedFile.name}`);
    }
  };

  const uploadFile = async (endpoint) => {
    if (!file) {
      alert("Please choose a file first.");
      return null;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      let url = `${API}/assistant/${endpoint}`;

      if (sessionId) {
        url += `?session_id=${sessionId}`;
      }

      const res = await axios.post(url, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 180000,
      });

      return res.data;
    } catch (err) {
      console.error("Upload error:", err);
      alert("Error: " + (err.response?.data?.detail || err.message));
      return null;
    }
  };

  // ---------------- Summary ----------------
  const handleSummarize = async (type) => {
    setLoading(true);
    setSection("summary");
    setSummary([]);

    const data = await uploadFile(`summarize/${type}`);

    if (data?.summary) {
      const cleaned = cleanText(data.summary);
      const lines = cleaned
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);

      const structured = [];
      let current = { heading: "Overview", points: [] };

      for (const line of lines) {
        if (
          /[:：]$/.test(line) ||
          (/^[A-Z][A-Za-z0-9\s]{1,60}$/.test(line) &&
            line.split(" ").length <= 6)
        ) {
          if (current.points.length > 0) structured.push(current);
          current = { heading: line.replace(/[:：]$/, ""), points: [] };
        } else {
          const pts = line.split(/(?<=[.!?])\s+/).filter((s) => s.length > 4);
          current.points.push(...pts);
        }
      }

      if (current.points.length > 0) structured.push(current);

      if (structured.length === 0 && cleaned.length > 0) {
        const sents = cleaned.match(/[^.!?]+[.!?]/g) || [cleaned];
        structured.push({
          heading: "Overview",
          points: sents.map((s) => s.trim()),
        });
      }

      setSummary(structured);
    }

    setLoading(false);
  };

  const sendMessage = async (text) => {
    if (!text.trim()) return;

    const context = summary.map((s) => s.points.join(" ")).join(" ");

    const finalMessage = context ? `${text}\n\nContext:\n${context}` : text;

    setUserInput("");
    setChatLoading(true);

    setMessages((prev) => [...prev, { role: "user", content: text }]);

    try {
      const res = await axios.post(`${API}/assistant/chat`, {
        message: finalMessage,
        session_id: sessionId,
        user_id: 1, // 🔥 IMPORTANT
        });

      if (!sessionId) {
        setSessionId(res.data.session_id);

        axios
          .get(`${API}/assistant/chat/sessions`)
          .then((res) => setChatList(res.data.sessions));
      }

      const reply = res.data.reply || "No response";

      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (err) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "⚠️ Error getting response" },
      ]);
    }

    setChatLoading(false);
  };

  const handleClearChat = () => {
    setMessages([]);
    localStorage.removeItem("chatHistory");
    if (file?.name) {
      localStorage.removeItem(`chat-${file.name}`);
    }
  };

  // ---------------- Flowchart ----------------
  const layoutFlowchart = useCallback((raw) => {
    if (!raw || !Array.isArray(raw.nodes)) return { nodes: [], edges: [] };

    const nodes = raw.nodes.map((n, i) => {
      const id = (n.id || n._id || `${i}`) + "";
      const label = (n.label || n.text || n.title || `Node ${i + 1}`) + "";
      return { id, label };
    });

    const edges = Array.isArray(raw.edges)
      ? raw.edges.map((e, j) => ({
          id: e.id || `e-${j}`,
          source: (e.source || e.from || nodes[j]?.id) + "",
          target: (e.target || e.to || nodes[(j + 1) % nodes.length]?.id) + "",
        }))
      : [];

    const adj = {};
    const indeg = {};

    nodes.forEach((n) => {
      adj[n.id] = [];
      indeg[n.id] = 0;
    });

    edges.forEach((e) => {
      if (adj[e.source] && typeof e.target === "string") {
        adj[e.source].push(e.target);
        indeg[e.target] = (indeg[e.target] || 0) + 1;
      }
    });

    const layers = [];
    const q = [];

    Object.keys(indeg).forEach((nid) => {
      if (!indeg[nid] || indeg[nid] === 0) q.push(nid);
    });

    const visited = new Set();

    while (q.length) {
      const layer = [...q];
      layers.push(layer);
      const next = [];

      for (const nid of layer) {
        visited.add(nid);
        for (const nbr of adj[nid] || []) {
          indeg[nbr] = (indeg[nbr] || 1) - 1;
          if (indeg[nbr] === 0) next.push(nbr);
        }
      }

      q.length = 0;
      q.push(...next);
    }

    const leftovers = nodes.map((n) => n.id).filter((id) => !visited.has(id));
    if (leftovers.length) layers.push(leftovers);

    const positionedNodes = [];
    const colWidth = 260;
    const rowHeight = 120;

    layers.forEach((layer, rowIdx) => {
      const startX = 40;

      layer.forEach((nid, idx) => {
        const nodeMeta = nodes.find((x) => x.id === nid);
        const x = startX + idx * colWidth;
        const y = 40 + rowIdx * rowHeight;

        positionedNodes.push({
          id: nid,
          data: { label: nodeMeta?.label || nid },
          position: { x, y },
          style: {
            border: "1px solid #a5b4fc",
            borderRadius: 8,
            padding: 8,
            background: "#eef2ff",
            fontSize: 14,
            width: 220,
          },
        });
      });
    });

    const positionedEdges = edges.map((e, i) => ({
      id: e.id || `e-${i}`,
      source: e.source,
      target: e.target,
      animated: true,
      style: { stroke: "#6366f1" },
      markerEnd: { type: "arrowclosed", color: "#6366f1" },
    }));

    return { nodes: positionedNodes, edges: positionedEdges };
  }, []);

  const handleFlowchart = async () => {
    setLoading(true);
    setSection("flowchart");
    setFlowchartData(null);

    const data = await uploadFile("flowchart");

    if (!data) {
      setFlowchartData({ nodes: [], edges: [] });
      setLoading(false);
      return;
    }

    const flow = data.flowchart || data.flow || data;

    if (flow && Array.isArray(flow.nodes) && flow.nodes.length > 0) {
      const layouted = layoutFlowchart(flow);
      setFlowchartData(layouted);
    } else if (
      flow &&
      flow.nodes &&
      Array.isArray(flow.nodes) &&
      flow.nodes.length > 0
    ) {
      const layouted = layoutFlowchart(flow);
      setFlowchartData(layouted);
    } else {
      setFlowchartData({ nodes: [], edges: [] });
      alert("No flowchart nodes generated. Try a different file or try again.");
    }

    setLoading(false);
  };

  // ---------------- Quiz ----------------
  const handleQuizGenerate = async () => {
    setLoading(true);
    setSection("quiz");
    setQuiz([]);
    setQuizAnswers({});
    setQuizResults(null);

    const data = await uploadFile("quiz");
    if (data?.quiz) setQuiz(data.quiz);
    else alert("No quiz generated. Try a different document.");

    setLoading(false);
  };

  const handleSelectOption = (index, option) => {
    setQuizAnswers((prev) => {
      const updated = { ...prev, [index]: option };
      console.log("Updated Answers:", updated);
      return updated;
    });
  };

  const handleQuizSubmit = async () => {
    if (!quiz || quiz.length === 0) {
      alert("No quiz to submit.");
      return;
    }

    const payload = { quiz, answers: {} };

    quiz.forEach((q, i) => {
      payload.answers[String(i)] = quizAnswers[i] || "";
    });

    try {
      const res = await axios.post(`${API}/assistant/quiz/submit`, payload, {
        headers: { "Content-Type": "application/json" },
      });
      setQuizResults(res.data);
    } catch (err) {
      console.error("Quiz submit error:", err);
      alert("Error submitting quiz: " + (err.response?.data?.detail || err.message));
    }
  };

  // ---------------- Render ----------------
  return (
    <>
      <Navbar />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          background: "linear-gradient(180deg, #f9fbff 0%, #eef4ff 100%)",
          minHeight: "100vh",
          fontFamily: "'Poppins', sans-serif",
          color: "#1e293b",
          padding: "20px 30px",
          boxSizing: "border-box",
          transition: "all 0.3s ease",
        }}
      >
        <div
          style={{
            marginBottom: "30px",
            paddingBottom: "10px",
            borderBottom: "2px solid #e2e8f0",
          }}
        >
          <h2
            style={{
              fontSize: "30px",
              fontWeight: 700,
              color: "#0f172a",
              letterSpacing: "-0.5px",
              marginBottom: "6px",
            }}
          >
            🚀 AI Learning Assistant
          </h2>
          <p
            style={{
              color: "#475569",
              fontSize: "15px",
              marginBottom: "5px",
              lineHeight: "1.5",
            }}
          >
            Upload or paste your document to get detailed summaries, flowcharts,
            and interactive quizzes instantly.
          </p>
          <div style={{ fontSize: "13px", color: "#2563eb", fontWeight: 500 }}>
            Dashboard &gt;{" "}
            <span style={{ color: "#1d4ed8" }}>AI Learning Assistant</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "20px",
            alignItems: "flex-start",
          }}
        >
          <div
            style={{
              width: "220px",
              borderRight: "1px solid #ddd",
              background: "white",
              borderRadius: "16px",
              boxShadow: "0 8px 25px rgba(37,99,235,0.08)",
              padding: "20px",
              maxHeight: "calc(100vh - 160px)",
              overflowY: "auto",
            }}
          >
            <h4 style={{ marginTop: 0, marginBottom: "15px", color: "#1e40af" }}>
              🧠 Chat History
            </h4>

           {chatList.map((chat) => (
  <div
    key={chat.id}
    onClick={() => setSessionId(chat.id)}
    style={{
      padding: "12px 14px",
      marginBottom: "10px",
      cursor: "pointer",
      borderRadius: "10px",
      background: "#f8fafc",
      border: "1px solid #e2e8f0",
      transition: "all 0.25s ease",
      fontSize: "14px",
      fontWeight: 500,
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.background = "#2563eb";
      e.currentTarget.style.color = "white";
      e.currentTarget.style.transform = "translateX(5px)";
      e.currentTarget.style.boxShadow = "0 6px 12px rgba(37,99,235,0.25)";
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.background = "#f8fafc";
      e.currentTarget.style.color = "#1e293b";
      e.currentTarget.style.transform = "translateX(0)";
      e.currentTarget.style.boxShadow = "none";
    }}
  >
    💬 {chat.title}
  </div>
))}
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "20px",
              alignItems: "flex-start",
              flex: 1,
            }}
          >
            <div
              style={{
                flex: 1,
                background: "white",
                borderRadius: "16px",
                boxShadow: "0 8px 25px rgba(37,99,235,0.08)",
                padding: "30px",
                display: "flex",
                flexDirection: "column",
                transition: "all 0.3s ease",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  border: "2px dashed #93c5fd",
                  borderRadius: "14px",
                  padding: "14px 18px",
                  marginBottom: "22px",
                  background: "#f1f5ff",
                  transition: "0.3s",
                }}
              >
                <input
                  type="file"
                  onChange={handleFileChange}
                  style={{
                    flex: 1,
                    fontSize: "14px",
                    border: "none",
                    background: "transparent",
                    color: "#334155",
                    outline: "none",
                  }}
                />
                <button
                  style={{
                    background: "linear-gradient(90deg, #2563eb, #3b82f6)",
                    color: "white",
                    border: "none",
                    padding: "10px 24px",
                    borderRadius: "30px",
                    fontWeight: 600,
                    cursor: "pointer",
                    boxShadow: "0 8px 15px rgba(37,99,235,0.25)",
                    transition: "transform 0.25s ease, box-shadow 0.25s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "scale(1.05)";
                    e.currentTarget.style.boxShadow =
                      "0 10px 20px rgba(37,99,235,0.35)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "scale(1)";
                    e.currentTarget.style.boxShadow =
                      "0 8px 15px rgba(37,99,235,0.25)";
                  }}
                >
                  Upload Document
                </button>
              </div>

              {preview && (
                <div style={{ fontSize: "13px", marginBottom: "10px" }}>
                  <strong>📄 Uploaded:</strong> {preview}
                </div>
              )}

              <p style={{ fontSize: "12px", color: "#64748b", marginBottom: "25px" }}>
                Supported formats: PDF, DOCX, PPTX, Images
              </p>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, 1fr)",
                  gap: "20px",
                  marginTop: "10px",
                }}
              >
                {[
                  {
                    label: "Quick Summary",
                    icon: "⚡",
                    onClick: () => handleSummarize("quick"),
                  },
                  {
                    label: "Detailed Summary",
                    icon: "📘",
                    onClick: () => handleSummarize("detailed"),
                  },
                  { label: "Flowchart", icon: "🧩", onClick: handleFlowchart },
                  { label: "Quiz", icon: "❓", onClick: handleQuizGenerate },
                ].map((btn, i) => (
                  <div
                    key={i}
                    onClick={btn.onClick}
                    style={{
                      height: "130px",
                      background: "linear-gradient(135deg, #2563eb, #3b82f6)",
                      borderRadius: "16px",
                      color: "white",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: "600",
                      cursor: "pointer",
                      boxShadow: "0 10px 20px rgba(37,99,235,0.25)",
                      transition: "all 0.3s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = "translateY(-6px)";
                      e.currentTarget.style.boxShadow =
                        "0 14px 25px rgba(37,99,235,0.35)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow =
                        "0 10px 20px rgba(37,99,235,0.25)";
                    }}
                  >
                    <div style={{ fontSize: "34px", marginBottom: "8px" }}>
                      {btn.icon}
                    </div>
                    {btn.label}
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                flex: 1,
                background: "white",
                borderRadius: "16px",
                boxShadow: "0 8px 25px rgba(37,99,235,0.08)",
                padding: "30px 35px",
                overflowY: "auto",
                maxHeight: "calc(100vh - 160px)",
                transition: "all 0.3s ease",
              }}
            >
              <h3
                style={{
                  color: "#1e40af",
                  fontWeight: "600",
                  fontSize: "20px",
                  marginBottom: "20px",
                  borderBottom: "1px solid #e2e8f0",
                  paddingBottom: "6px",
                }}
              >
                {section === "summary"
                  ? "📘 Summary"
                  : section === "flowchart"
                  ? "🧩 Flowchart"
                  : section === "quiz"
                  ? "📝 Quiz"
                  : "Output"}
              </h3>

              {loading && (
                <p style={{ color: "#475569", fontStyle: "italic", marginTop: "10px" }}>
                  ⏳ Processing... Please wait.
                </p>
              )}

              <div style={{
                marginBottom: "20px",
                background: "#f8fafc",
                padding: "15px",
                borderRadius: "12px"
                }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "10px",
                  }}
                >
                  <h3 style={{ marginBottom: 0, color: "#2563eb" }}>
                    💬 AI Assistant Chat
                  </h3>

                  <div style={{ display: "flex", gap: "10px" }}>
                    <button
                      onClick={() => {
                        setSessionId(null);
                        setMessages([]);
                      }}
                      style={{
                        background: "#10b981",
                        color: "white",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "8px",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: 600,
                      }}
                    >
                      ➕ New Chat
                    </button>

                    <button
                      onClick={handleClearChat}
                      style={{
                        background: "#ef4444",
                        color: "white",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "8px",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: 600,
                      }}
                    >
                      🧹 Clear Chat
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    maxHeight: "350px",
                    overflowY: "auto",
                    background: "#f8fafc",
                    padding: "10px",
                    borderRadius: "10px",
                    marginBottom: "10px",
                  }}
                >
                  {messages.map((msg, i) => (
                    <div
                      key={i}
                      style={{
                        textAlign: msg.role === "user" ? "right" : "left",
                        marginBottom: "8px",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-block",
                          padding: "8px 12px",
                          borderRadius: "12px",
                          background: msg.role === "user" ? "#2563eb" : "#e2e8f0",
                          color: msg.role === "user" ? "white" : "#1e293b",
                          maxWidth: "75%",
                        }}
                      >
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </span>
                    </div>
                  ))}

                  {chatLoading && (
                    <div style={{ fontStyle: "italic", color: "#64748b" }}>
                      🤖 Thinking...
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
                  <input
                    type="text"
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    placeholder="Ask something about your document..."
                    style={{
                      flex: 1,
                      padding: "10px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5f5",
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendMessage(userInput);
                    }}
                  />
                  <button
                    onClick={() => sendMessage(userInput)}
                    style={{
                      background: "#2563eb",
                      color: "white",
                      border: "none",
                      padding: "10px 16px",
                      borderRadius: "8px",
                      cursor: "pointer",
                    }}
                  >
                    Send
                  </button>
                </div>
              </div>

              <div style={{ marginTop: "10px", display: "flex", gap: "10px" }}>
                <button style={{
                 padding: "6px 12px",
                 borderRadius: "6px",
                 border: "1px solid #cbd5f5",
                 background: "#f1f5ff",
                 cursor: "pointer"}}
                 onClick={() => sendMessage("Explain this in simple terms")}>
                  Simplify
                </button>
                <button style={{
                 padding: "6px 12px",
                 borderRadius: "6px",
                 border: "1px solid #cbd5f5",
                 background: "#f1f5ff",
                 cursor: "pointer"}}
                  onClick={() => sendMessage("Give examples")}>
                  Examples
                </button>
              </div>

              {section === "summary" && summary.length > 0 && (
                <div>
                  {summary.map((sec, i) => (
                    <div key={i} style={{ marginBottom: "22px" }}>
                      <h4
                        style={{
                          color: "#2563eb",
                          marginBottom: "10px",
                          fontSize: "16px",
                          fontWeight: 600,
                        }}
                      >
                        🔹 {sec.heading}
                      </h4>
                      <ul style={{ marginLeft: "25px", lineHeight: "1.6" }}>
                        {sec.points.map((pt, j) => (
                          <li key={j} style={{ marginBottom: "6px" }}>
                            {pt}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}

                  <button
                    onClick={() =>
                      sendMessage(
                        `Explain this:\n${summary
                          .map((s) => s.points.join(" "))
                          .join(" ")}`
                      )
                    }
                    style={{
                      marginTop: "15px",
                      padding: "10px 16px",
                      background: "#2563eb",
                      color: "white",
                      border: "none",
                      borderRadius: "8px",
                      cursor: "pointer",
                    }}
                  >
                    Explain Summary
                  </button>
                </div>
              )}

              {section === "flowchart" && (
                <div>
                  {flowchartData && flowchartData.nodes?.length > 0 ? (
                    <div
                      style={{
                        height: "550px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "10px",
                        background: "#f8fafc",
                      }}
                    >
                      <ReactFlow
                        nodes={flowchartData.nodes}
                        edges={flowchartData.edges}
                        fitView
                      >
                        <Background />
                        <Controls />
                      </ReactFlow>
                    </div>
                  ) : (
                    <div
                      style={{
                        height: "200px",
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        border: "2px dashed #93c5fd",
                        borderRadius: "12px",
                        color: "#64748b",
                        fontSize: "14px",
                        background: "#f9fafb",
                      }}
                    >
                      No flowchart generated yet.
                    </div>
                  )}
                </div>
              )}

              {section === "quiz" && (
                <div>
                  {quiz.map((q, i) => (
                    <div
                      key={i}
                      style={{
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "12px",
                        padding: "16px 20px",
                        marginBottom: "15px",
                      }}
                    >
                      <div style={{ fontWeight: "600", marginBottom: "10px" }}>
                        {i + 1}. {q.question}
                      </div>
                      {["A", "B", "C", "D"].map((opt) => (
                        <label
                          key={opt}
                          style={{
                            display: "block",
                            marginBottom: "5px",
                            fontSize: "14px",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="radio"
                            name={`q-${i}`}
                            value={opt}
                            checked={quizAnswers[i] === opt}
                            onChange={() => handleSelectOption(i, opt)}
                            style={{ marginRight: "8px" }}
                          />
                          <strong>{opt}.</strong> {q.options?.[opt] || ""}
                        </label>
                      ))}
                    </div>
                  ))}

                  {quiz.length > 0 && (
                    <button
                      onClick={handleQuizSubmit}
                      style={{
                        background: "linear-gradient(90deg, #2563eb, #3b82f6)",
                        color: "white",
                        border: "none",
                        padding: "10px 26px",
                        borderRadius: "30px",
                        fontWeight: "600",
                        cursor: "pointer",
                        marginTop: "10px",
                        boxShadow: "0 6px 14px rgba(37,99,235,0.25)",
                        transition: "transform 0.25s ease, box-shadow 0.25s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = "scale(1.05)";
                        e.currentTarget.style.boxShadow =
                          "0 8px 20px rgba(37,99,235,0.35)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = "scale(1)";
                        e.currentTarget.style.boxShadow =
                          "0 6px 14px rgba(37,99,235,0.25)";
                      }}
                    >
                      ✅ Submit Quiz
                    </button>
                  )}

                  {quizResults && (
                    <div
                      style={{
                        marginTop: "25px",
                        background: "#f0fdf4",
                        border: "1px solid #10b981",
                        borderRadius: "14px",
                        padding: "20px",
                        color: "#065f46",
                        fontWeight: "500",
                      }}
                    >
                      <h4
                        style={{
                          marginBottom: "12px",
                          color: "#047857",
                          fontSize: "18px",
                        }}
                      >
                        🧠 Quiz Results
                      </h4>
                      <p style={{ marginBottom: "12px" }}>
                        <strong>Score:</strong> {quizResults.score} /{" "}
                        {quizResults.total}
                      </p>

                      {quizResults.results && quizResults.results.length > 0 && (
                        <div>
                          {quizResults.results.map((r, i) => (
                            <div
                              key={i}
                              style={{
                                background:
                                  r.selected === r.correct ? "#dcfce7" : "#fee2e2",
                                border: `1px solid ${
                                  r.selected === r.correct ? "#22c55e" : "#ef4444"
                                }`,
                                borderRadius: "10px",
                                padding: "12px 15px",
                                marginBottom: "10px",
                              }}
                            >
                              <div style={{ fontWeight: 600, color: "#1e293b" }}>
                                {i + 1}. {r.question}
                              </div>
                              <div>
                                ✅ Correct Answer:{" "}
                                <span
                                  style={{ color: "#15803d", fontWeight: 600 }}
                                >
                                  {r.correct}
                                </span>
                              </div>
                              <div>
                                🧍 Your Answer:{" "}
                                <span
                                  style={{
                                    color:
                                      r.selected === r.correct
                                        ? "#15803d"
                                        : "#b91c1c",
                                    fontWeight: 600,
                                  }}
                                >
                                  {r.selected || "Not answered"}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}